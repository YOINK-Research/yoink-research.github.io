import * as THREE from 'three';
import { clamp, damp } from './util';

export type TierName = 'high' | 'mid' | 'low';
export interface Tier { name: TierName; dpr: number; msaa: number; bloom: boolean; bake: number; detail: number; areaLights: number }

const TIERS: Record<TierName, Tier> = {
  high: { name: 'high', dpr: 2, msaa: 4, bloom: true, bake: 4096, detail: 1, areaLights: 3 },
  mid: { name: 'mid', dpr: 1.5, msaa: 4, bloom: true, bake: 2048, detail: 0.8, areaLights: 2 },
  low: { name: 'low', dpr: 1, msaa: 0, bloom: false, bake: 1024, detail: 0.5, areaLights: 1 },
};

export interface Frame {
  /** local progress of the act, 0..1 */
  p: number;
  /** seconds since start, frozen while the world is frozen */
  time: number;
  dt: number;
  /** progress per second: blur belongs to speed, not to position */
  vel: number;
  /** smoothed pointer, -1..1 */
  mx: number;
  my: number;
  w: number;
  h: number;
  aspect: number;
  portrait: boolean;
}

export interface Look {
  exposure: number;
  /** directional blur in uv units */
  blurX: number;
  blurY: number;
  /** radial blur strength from the centre */
  zoom: number;
  grain: number;
  vignette: number;
  bloom: number;
  /** 1 = everything replaced by black, used for hard cuts */
  black: number;
  contrast: number;
  /** 0 = flat graphic colour, 1 = photographic tone curve */
  tone: number;
  /** a black flag in front of the lamp: light falls off along (x, y) from a to b, so that captions always sit on black */
  flag: { x: number; y: number; a: number; b: number; k: number };
}

const look0: Omit<Look, 'flag'> = { exposure: 1, blurX: 0, blurY: 0, zoom: 0, grain: 0.028, vignette: 0.35, bloom: 0.05, black: 0, contrast: 1.06, tone: 1 };

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

/** One renderer, one HDR target, one grade. Acts draw into it and never touch the canvas directly. */
export class Stage {
  renderer: THREE.WebGLRenderer;
  tier: Tier;
  look: Look = { ...look0, flag: { x: 1, y: 0, a: 0, b: 1, k: 0 } };
  w = 1;
  h = 1;
  scale = 1;
  private rt!: THREE.WebGLRenderTarget;
  private b1!: THREE.WebGLRenderTarget;
  private b2!: THREE.WebGLRenderTarget;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(tri, undefined as unknown as THREE.Material);
  private quadScene = new THREE.Scene();
  private grade: THREE.ShaderMaterial;
  private down: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private avg = 16;
  private hold = 0;
  private retry = 3;
  private since = 99;
  adaptive = true;
  frames = 0;

  constructor(public canvas: HTMLCanvasElement, force?: TierName) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    const r = this.renderer;
    // All render targets use RGBA16F, including the low tier.
    if (!r.extensions.has('EXT_color_buffer_float') && !r.extensions.has('EXT_color_buffer_half_float')) {
      r.dispose();
      throw new Error('No renderable half-float target');
    }
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.autoClear = false;
    r.setPixelRatio(1);
    this.tier = { ...TIERS[force ?? Stage.guess(r)] };
    if (!force && /Apple M\d+(?! ?(Pro|Max|Ultra))/i.test(Stage.gpu(r))) this.tier.dpr = 1.5; // fanless
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.grade = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: null }, tBloom: { value: null }, uExp: { value: 1 }, uDir: { value: new THREE.Vector2() }, uZoom: { value: 0 },
        uGrain: { value: 0 }, uVig: { value: 0 }, uBloom: { value: 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2() }, uBlack: { value: 0 }, uContrast: { value: 1 }, uTone: { value: 1 }, uFlag: { value: new THREE.Vector4() }, uFlagK: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D tScene, tBloom; uniform float uExp, uZoom, uGrain, uVig, uBloom, uTime, uBlack, uContrast, uTone, uFlagK; uniform vec2 uDir, uRes; uniform vec4 uFlag;
        float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        // Khronos PBR Neutral: identity below the shoulder, so brand colours survive the grade untouched.
        vec3 neutral(vec3 c){
          const float s = .8 - .04; const float d = .15;
          float x = min(c.r, min(c.g, c.b)); float off = x < .08 ? x - 6.25 * x * x : .04; c -= off;
          float p = max(c.r, max(c.g, c.b)); if (p < s) return c;
          float k = 1. - s; float n = 1. - k * k / (p + k - s); c *= n / p;
          float g = 1. - 1. / (d * (p - n) + 1.); return mix(c, vec3(n), g);
        }
        void main(){
          vec3 c;
          float bl = dot(uDir, uDir) + uZoom * uZoom;
          if (bl > 1e-7) {
            vec2 dir = uDir + (vUv - .5) * uZoom; float j = hash(gl_FragCoord.xy + uTime) - .5; c = vec3(0.);
            for (int i = 0; i < 20; i++) c += texture2D(tScene, vUv + dir * ((float(i) + j) / 19. - .5)).rgb; c /= 20.;
          } else c = texture2D(tScene, vUv).rgb;
          #ifdef BLOOM
            c += texture2D(tBloom, vUv).rgb * uBloom;
          #endif
          vec2 q = (vUv - .5) * vec2(1., .82); c *= 1. - uVig * smoothstep(.18, .95, dot(q, q) * 2.2);
          c *= 1. - uFlagK * smoothstep(uFlag.z, uFlag.w, dot(vUv, uFlag.xy));
          c = max(c * uExp, 0.); c = mix(min(c, 1.), neutral(c), uTone);
          c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
          c = mix(c, c * c * (3. - 2. * c), (uContrast - 1.) * 2.);
          float n = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 619.) + hash(gl_FragCoord.yx + fract(uTime * 3.71) * 431.) - 1.;
          float l = dot(c, vec3(.3, .59, .11));
          c += n * uGrain * (.35 + .65 * (1. - abs(2. * l - 1.)));
          c += (hash(gl_FragCoord.xy * 1.7) - .5) / 255.;
          gl_FragColor = vec4(mix(c, vec3(.0314), uBlack), 1.);
        }`,
    });
    if (this.tier.bloom) this.grade.defines = { BLOOM: 1 };
    this.down = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() } }, vertexShader: VERT,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec3 s = texture2D(t, vUv + vec2(x, y) * px * 2.).rgb; float l = max(s.r, max(s.g, s.b)); c += min(s, vec3(8.)) * smoothstep(.55, 1.6, l); } gl_FragColor = vec4(c / 9., 1.); }`,
    });
    this.blur = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, vertexShader: VERT,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = vec3(0.); float w = 0.; for (int i = -9; i <= 9; i++) { float k = exp(-float(i * i) / 30.); c += texture2D(t, vUv + d * float(i)).rgb * k; w += k; } gl_FragColor = vec4(c / w, 1.); }`,
    });
  }

  static gpu(r: THREE.WebGLRenderer): string {
    const gl = r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  }

  static guess(r: THREE.WebGLRenderer): TierName {
    const name = Stage.gpu(r);
    if (/swiftshader|llvmpipe|basic render|software/i.test(name)) return 'low';
    const coarse = matchMedia('(pointer: coarse)').matches;
    const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
    if (coarse) return mem >= 4 ? 'mid' : 'low';
    if (/intel(?!.*(arc|iris xe))/i.test(name) || navigator.hardwareConcurrency <= 4) return 'mid';
    return 'high';
  }

  resetLook() { Object.assign(this.look, look0); this.look.flag.k = 0; }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.alloc();
  }

  private alloc() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.tier.dpr) * this.scale;
    const W = Math.max(2, Math.round(this.w * dpr));
    const H = Math.max(2, Math.round(this.h * dpr));
    this.renderer.setSize(W, H, false);
    this.rt?.dispose(); this.b1?.dispose(); this.b2?.dispose();
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.tier.msaa, depthBuffer: true, stencilBuffer: true });
    const bw = Math.max(2, W >> 3);
    const bh = Math.max(2, H >> 3);
    this.b1 = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false });
    this.b2 = this.b1.clone();
  }

  get pixelWidth() { return this.rt.width; }
  get pixelHeight() { return this.rt.height; }

  begin(clear: THREE.Color) {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.setClearColor(clear, 1);
    r.clear(true, true, true);
  }

  draw(scene: THREE.Scene, cam: THREE.Camera) { this.renderer.render(scene, cam); }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /** Runs a full-screen shader into a target. Used for one-off GPU bakes. */
  blit(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.pass(m, to); }

  end(time: number) {
    const L = this.look;
    const u = this.grade.uniforms;
    if (this.tier.bloom && L.bloom > 0 && L.black < 1) {
      this.down.uniforms.t.value = this.rt.texture;
      this.down.uniforms.px.value.set(1 / this.rt.width, 1 / this.rt.height);
      this.pass(this.down, this.b1);
      this.blur.uniforms.t.value = this.b1.texture;
      this.blur.uniforms.d.value.set(1.4 / this.b1.width, 0);
      this.pass(this.blur, this.b2);
      this.blur.uniforms.t.value = this.b2.texture;
      this.blur.uniforms.d.value.set(0, 1.4 / this.b1.height);
      this.pass(this.blur, this.b1);
    }
    u.tScene.value = this.rt.texture;
    u.tBloom.value = this.b1.texture;
    u.uExp.value = L.exposure;
    u.uDir.value.set(L.blurX, L.blurY);
    u.uZoom.value = L.zoom;
    u.uGrain.value = L.grain;
    u.uVig.value = L.vignette;
    u.uBloom.value = L.bloom;
    u.uTime.value = time % 97;
    u.uBlack.value = L.black;
    u.uContrast.value = L.contrast;
    u.uTone.value = L.tone;
    u.uFlag.value.set(L.flag.x, L.flag.y, L.flag.a, L.flag.b);
    u.uFlagK.value = L.flag.k;
    this.pass(this.grade, null);
    this.frames++;
  }

  /** Dynamic resolution: trims pixels before it trims the picture, and only tries again when it has earned it. */
  measure(dtMs: number, dt: number) {
    if (!this.adaptive || dtMs > 250) return;
    this.avg = damp(this.avg, dtMs, 2.2, dt);
    this.hold -= dt;
    this.since += dt;
    if (this.hold > 0) return;
    const before = this.scale;
    if (this.avg > 21) {
      if (this.since < 5) this.retry = Math.min(60, this.retry * 2);
      this.scale = clamp(this.scale * 0.86, 0.45, 1);
      this.hold = 1.2;
    } else if (this.avg < 17.6 && this.scale < 1) {
      this.scale = clamp(this.scale * 1.12, 0.45, 1);
      this.hold = this.retry;
      this.since = 0;
    }
    if (this.scale !== before) { this.alloc(); this.avg = 17.8; }
    else if (this.scale <= 0.46 && this.tier.msaa && this.avg > 26) { this.tier.msaa = 0; this.alloc(); this.hold = 2; }
  }
}
