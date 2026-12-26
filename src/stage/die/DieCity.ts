import * as THREE from 'three';
import { GLSL } from 'virtual:design';
import type { Stage } from '../Stage';
import { buildFloorplan } from './floorplan';

const SUN = new THREE.Vector3(-0.62, 0.42, -0.48).normalize();

/** The die as a lit model: one instanced draw, plus a light map baked on the visitor's GPU at load. */
export class DieCity {
  group = new THREE.Group();
  mat: THREE.ShaderMaterial;
  ground: THREE.ShaderMaterial;
  pathMat: THREE.ShaderMaterial;
  path: THREE.CatmullRomCurve3;
  pathPoints: THREE.Vector3[];
  pathLength = 0;
  private light!: THREE.WebGLRenderTarget;
  private blocks: THREE.InstancedBufferGeometry;
  shared: Record<string, THREE.IUniform>;

  constructor(detail: number, textSdf: THREE.Texture | null) {
    const fp = buildFloorplan(detail);
    const g = new THREE.InstancedBufferGeometry();
    // unit box without its underside
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const idx = Array.from(box.index!.array).filter((_, i) => !(i >= 18 && i < 24));
    g.setAttribute('position', box.getAttribute('position'));
    g.setAttribute('normal', box.getAttribute('normal'));
    g.setIndex(idx);
    g.setAttribute('iRect', new THREE.InstancedBufferAttribute(fp.rect, 4));
    g.setAttribute('iAttr', new THREE.InstancedBufferAttribute(fp.attr, 4));
    g.instanceCount = fp.count;
    this.blocks = g;

    this.shared = {
      uLight: { value: null }, uText: { value: textSdf }, uTextMix: { value: 0 }, uAmb: { value: 1 }, uSunK: { value: 1 }, uFog: { value: 0 }, uFogCol: { value: new THREE.Color(0.02, 0.02, 0.02) },
      uSun: { value: SUN }, uCam: { value: new THREE.Vector3() }, uTextK: { value: 3 }, uSpec: { value: 1 }, uWhite: { value: 0 },
    };
    const common = /* glsl */ `
      uniform sampler2D uLight, uText; uniform float uTextMix, uAmb, uSunK, uFog, uTextK, uSpec; uniform vec3 uFogCol, uSun, uCam; uniform float uWhite;
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float line(float x, float w){ float f = fwidth(x) + 1e-5; float d = abs(fract(x) - .5); float k = smoothstep(.5 * w + f * .5, .5 * w - f * .5, d); return mix(k, w, smoothstep(.35, .9, f)); }
      float letters(vec2 xz){ vec2 uv = xz / 100. + .5; float s = texture2D(uText, vec2(uv.x, 1. - uv.y)).r; float f = fwidth(s) * .75 + 1e-4; return smoothstep(.5 - f, .5 + f, s); }
      vec3 finish(vec3 c, vec3 w){ float d = distance(w, uCam); c = mix(uFogCol, c, exp(-pow(d * uFog, 1.6))); return mix(c * exp2(uWhite * 7.), ${GLSL.white} / .69, smoothstep(.55, 1., uWhite)); }
    `;
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.shared,
      vertexShader: /* glsl */ `
        attribute vec4 iRect, iAttr; varying vec3 vN, vW; varying vec2 vL; varying vec4 vA; varying vec2 vS; varying float vH;
        void main(){ vec3 p = position; p.x = p.x * iRect.z + iRect.x; p.z = p.z * iRect.w + iRect.y; p.y *= iAttr.x; vN = normal; vW = p; vL = position.xz * iRect.zw; vS = iRect.zw; vA = iAttr; vH = position.y; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vW; varying vec2 vL; varying vec4 vA; varying vec2 vS; varying float vH; ${common}
        void main(){
          float tone = vA.y; float type = floor(vA.z + .5); float seed = vA.w; vec3 n = normalize(vN); float alb; float gloss = 0.;
          vec2 l = vL + vS * .5; float edge = min(min(l.x, vS.x - l.x), min(l.y, vS.y - l.y));
          if (n.y > .5) {
            float pat = 1.;
            if (type < .5) { float row = floor(l.y / .026); float sx = l.x / (.03 + .07 * hash(vec2(row, seed * 91.))) + hash(vec2(row, seed)) * 9.; pat = .5 + .62 * line(l.y / .026, .56) * (.35 + .95 * hash(vec2(floor(sx), row + seed * 77.))); }
            else if (type < 1.5) { pat = .66 + .3 * line(l.x / .03, .5) * line(l.y / .024, .62) + .2 * line(l.y / .15, .2); gloss = .5; }
            else if (type < 2.5) { pat = .62 + .42 * line(l.x / .038, .55) - .22 * line(l.y / .16, .14); gloss = .25; }
            else if (type < 3.5) { pat = .8 + .3 * smoothstep(.03, .04, edge); gloss = .3; }
            else if (type < 4.5) { float a = vS.x > vS.y ? l.y : l.x; pat = .45 + .85 * line(a / .034, .55); gloss = .35; }
            else { pat = .96 + .08 * line((l.x + l.y) / .05, .5); gloss = .6; }
            float fw = fwidth(edge); pat *= mix(1.3, 1., smoothstep(.006, .012 + fw, edge));
            alb = pow(tone, 1.7) * pat;
          } else { alb = pow(tone, 1.7) * (.55 + .5 * line(vW.y / .042, .6)); }
          vec2 q = vW.xz + n.xz * .05; vec2 L = texture2D(uLight, q / 100. + .5).rg; float ao = L.r, sh = L.g;
          vec3 v = normalize(uCam - vW); float e;
          if (n.y > .5) {
            vec3 r = reflect(-v, n); float sky = smoothstep(-.25, .75, r.x * -.5 + r.z * -.62 + .15) ;
            e = uAmb * ao * (.36 + .9 * gloss * sky * uSpec) + uSunK * sh * uSun.y * 2.2;
          } else {
            float k = max(dot(n, uSun), 0.); float up = smoothstep(0., .32, vW.y);
            e = uAmb * mix(ao * .5, .5, up) * .34 + uSunK * k * mix(sh, 1., smoothstep(.1, .9, vH) * .55) * 1.25;
          }
          float t = letters(vW.xz) * uTextMix;
          e = mix(e, e * .12, uTextMix) + t * uTextK * (n.y > .5 ? mix(.55, 1., ao) : .16);
          gl_FragColor = vec4(finish(vec3(mix(alb, .5 + alb * .5, t) * e), vW), 1.);
        }`,
    });
    this.ground = new THREE.ShaderMaterial({
      uniforms: this.shared,
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; ${common}
        void main(){
          vec2 p = vW.xz; float in_ = step(max(abs(p.x), abs(p.y)), 50.);
          float a = line(p.x / .05, .42), b = line(p.y / .05, .42); float k = step(.5, hash(floor(p / 1.7)));
          float alb = .018 + .05 * mix(a, b, k); vec2 L = texture2D(uLight, p / 100. + .5).rg;
          float e = uAmb * L.r * .5 + uSunK * L.g * uSun.y * 2.; float t = letters(p) * uTextMix; e = mix(e, e * .12, uTextMix) + t * uTextK * L.r * .7;
          gl_FragColor = vec4(finish(vec3(alb * e) * in_, vW), 1.);
        }`,
    });
    const blocks = new THREE.Mesh(g, this.mat);
    blocks.frustumCulled = false;
    const plane = new THREE.PlaneGeometry(100, 100);
    plane.rotateX(-Math.PI / 2);
    this.group.add(blocks, new THREE.Mesh(plane, this.ground));

    // execution path: a flat ribbon laid in the streets
    const pts = fp.path.map(([x, z]) => new THREE.Vector3(x, 0.05, z));
    this.pathPoints = pts;
    const W = 1;
    const pos: number[] = [];
    const side: number[] = [];
    const len: number[] = [];
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = pts[i + 1].clone().sub(pts[i]);
      const L = d.length();
      d.normalize();
      const v = [[pts[i], acc, 1, -1], [pts[i], acc, -1, -1], [pts[i + 1], acc + L, 1, 1], [pts[i + 1], acc + L, -1, 1]] as [THREE.Vector3, number, number, number][];
      for (const k of [0, 2, 1, 1, 2, 3]) { const [q, l, s, e] = v[k]; pos.push(q.x, q.y, q.z); len.push(l); side.push(-d.z * s * W + d.x * e, d.x * s * W + d.z * e); }
      acc += L;
    }
    this.pathLength = acc;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pg.setAttribute('side', new THREE.Float32BufferAttribute(side, 2));
    pg.setAttribute('len', new THREE.Float32BufferAttribute(len, 1));
    this.pathMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uHead: { value: 0 }, uTail: { value: 0 }, uGain: { value: 1 }, uPx: { value: 0.001 } },
      // half-width in world units tracks distance, so the line stays a hairline at any altitude
      vertexShader: `attribute float len; attribute vec2 side; varying float vL; uniform float uPx; void main(){ vL = len; vec4 c = projectionMatrix * viewMatrix * vec4(position, 1.); float w = clamp(c.w * uPx, .012, .14); gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(side.x, 0., side.y) * w, 1.); }`,
      fragmentShader: `varying float vL; uniform float uHead, uGain; void main(){ if (vL > uHead) discard; float k = smoothstep(uHead - 4., uHead, vL); vec3 c = mix(${GLSL.peacock}, ${GLSL.electric}, k); gl_FragColor = vec4(c * uGain, 1.); }`,
    });
    const ribbon = new THREE.Mesh(pg, this.pathMat);
    ribbon.frustumCulled = false;
    this.group.add(ribbon);
    this.path = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.02);
  }

  /** Point on the path after `d` units. */
  at(d: number, out = new THREE.Vector3()) {
    const p = this.pathPoints;
    for (let i = 0; i < p.length - 1; i++) {
      const L = p[i].distanceTo(p[i + 1]);
      if (d <= L || i === p.length - 2) return out.copy(p[i]).lerp(p[i + 1], Math.min(1, Math.max(0, d / L)));
      d -= L;
    }
    return out;
  }

  /** Height field, then ambient occlusion and long sun shadows from it. Two draws, once. */
  bake(stage: Stage, size: number) {
    const r = stage.renderer;
    const hrt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    const cam = new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 40);
    cam.position.set(0, 20, 0);
    cam.up.set(0, 0, 1);
    cam.lookAt(0, 0, 0);
    // x must grow with u and z with v, so mirror the projection explicitly
    cam.updateMatrixWorld();
    const hm = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `attribute vec4 iRect, iAttr; varying float vH; void main(){ vec2 p = position.xz * iRect.zw + iRect.xy; vH = position.y * iAttr.x; gl_Position = vec4(p / 50., 1. - vH / 5. - .5, 1.); }`,
      fragmentShader: `varying float vH; void main(){ gl_FragColor = vec4(vH, 0., 0., 1.); }`,
    });
    const s = new THREE.Scene();
    const m = new THREE.Mesh(this.blocks, hm);
    m.frustumCulled = false;
    s.add(m);
    r.setRenderTarget(hrt);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(s, cam);

    this.light?.dispose();
    this.light = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.light.texture.anisotropy = 4;
    const lm = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tH: { value: hrt.texture }, uSun: { value: SUN } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D tH; uniform vec3 uSun;
        float H(vec2 p){ return texture2D(tH, p).r; }
        void main(){
          float h = H(vUv) + .004; float ao = 0.;
          for (int i = 0; i < 12; i++) { float a = 6.28318 * (float(i) + .37) / 12.; vec2 d = vec2(cos(a), sin(a)); float m = 0.; float s = .03;
            for (int k = 0; k < 9; k++) { m = max(m, (H(vUv + d * s / 100.) - h) / s); s *= 1.56; } ao += 1. - m / sqrt(1. + m * m); }
          ao /= 12.;
          vec2 sd = uSun.xz / uSun.y; float sh = 1.; float t = .02;
          for (int i = 0; i < 48; i++) { float y = h + t; float o = H(vUv + sd * t / 100.) - y; sh = min(sh, 1. - smoothstep(0., .03 + t * .04, o)); t += .018 + t * .07; if (t > 3.) break; }
          gl_FragColor = vec4(ao, sh, 0., 1.);
        }`,
    });
    // about 150 lookups per texel: hand it to the GPU in tiles, so that no single draw blocks the machine
    const n = Math.max(1, size >> 10);
    const L = this.light;
    L.scissorTest = true;
    L.texture.generateMipmaps = false;
    for (let i = 0; i < n * n; i++) {
      L.scissor.set((i % n) * (size / n), Math.floor(i / n) * (size / n), size / n, size / n);
      if (i === n * n - 1) L.texture.generateMipmaps = true;
      stage.blit(lm, L);
      r.getContext().flush();
    }
    L.scissorTest = false;
    r.setRenderTarget(null);
    this.shared.uLight.value = this.light.texture;
    hrt.dispose();
    hm.dispose();
    lm.dispose();
  }

  /** Photograph of the model from `height`, straight down. Becomes the surface of the real die on the card, so the roofs must lean exactly as they do on screen. */
  photograph(stage: Stage, size: number, height: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: true, samples: stage.tier.msaa });
    const cam = new THREE.PerspectiveCamera((Math.atan(50 / height) * 360) / Math.PI, 1, height - 24, height + 6);
    cam.position.set(0, height, 0);
    cam.rotation.set(-Math.PI / 2, 0, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    const s = new THREE.Scene();
    const parent = this.group.parent;
    s.add(this.group);
    const eye = this.shared.uCam.value.clone();
    this.shared.uCam.value.set(0, height, 0);
    const mats = [this.mat, this.ground, this.pathMat];
    const st = mats.map((m) => m.stencilWrite);
    mats.forEach((m) => { m.stencilWrite = false; });
    stage.renderer.setRenderTarget(t);
    stage.renderer.setClearColor(0x000000, 1);
    stage.renderer.clear(true, true, true);
    stage.renderer.render(s, cam);
    stage.renderer.setRenderTarget(null);
    mats.forEach((m, i) => { m.stencilWrite = st[i]; });
    this.shared.uCam.value.copy(eye);
    if (parent) parent.add(this.group);
    // print it: clip to paper white first, otherwise the blown-out roofs swallow the streets between them when the picture is reduced
    const out = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    out.texture.anisotropy = 8;
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: t.texture } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = vec4(sqrt(clamp(texture2D(t, vUv).rgb, 0., 1.)), 1.); }' });
    stage.blit(m, out);
    stage.renderer.setRenderTarget(null);
    m.dispose();
    t.dispose();
    return out;
  }
}
