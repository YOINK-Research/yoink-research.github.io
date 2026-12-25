import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Act } from './Act';
import type { Frame, Stage } from '../Stage';
import type { Card, CardModel } from '../card/Card';
import type { Acquisition } from './Acquisition';
import { loadModel } from '../model';
import { place, softbox } from '../card/studio';
import { cardUniforms } from '../card/surface';
import { fontsReady } from '../card/marks';
import { engraved } from './Y1';
import layoutJson from '../desk-layout.json';
import { clamp, easeInOut, inv, lerp, smooth, smoother, span } from '../util';

export const DESK = { on: 0.155, pull: 0.2, still: 0.68, black: 0.838 };
const layout = layoutJson as unknown as { scale: Record<string, number>; cards: number[][][] };
/** baked radiance is stored as (x * scale) ^ (1 / 2.2) */
const SCALE = layout.scale;

/** Ending. The same frame as the beginning, until the camera stops hiding the room. */
export class Desk implements Act {
  ready = false;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(26, 1, 0.1, 120);
  private hero!: Card;
  private rest: Card[] = [];
  private key = softbox(3.4, 0.55, 4);
  private rim = softbox(0.5, 2.4, 7);
  private low = softbox(4.6, 0.7, 1.7);
  private edge = softbox(4.8, 0.45, 8);
  private clear = new THREE.Color(0, 0, 0);
  private mats: THREE.ShaderMaterial[] = [];
  private glow: { m: THREE.ShaderMaterial; k: number }[] = [];
  private u = { uGain: { value: 1 }, uK: { value: 0 }, uLamp: { value: 1 }, uWear: cardUniforms.uWear };

  constructor(private model: Promise<CardModel>, private intro: Acquisition) {}

  async load(stage: Stage) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const url = (p: string) => new URL(p, document.baseURI).href;
    const il = new THREE.ImageBitmapLoader();
    il.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const tex = async (n: string) => {
      const img = await il.loadAsync(url(`tex/desk-${n}.webp`));
      const t = new THREE.Texture(img as unknown as HTMLImageElement);
      t.format = THREE.RedFormat; // one channel in memory as well: same footprint as a compressed RGBA set, no transcoder
      t.flipY = false;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    const low = stage.tier.name === 'low';
    const [m, g, near, mid, shell, sheet] = await Promise.all([this.model, loadModel(loader, url('models/desk.glb')), tex(low ? 'near-s' : 'near'), tex('mid'), tex('shell'), tex('sheet')]);
    const maps: Record<string, THREE.Texture> = { near, mid, shell, sheet };
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      const e = o as THREE.Mesh;
      if (!e.isMesh) return;
      const n = (e.name || e.parent?.name || '').replace(/[._]/g, '');
      const map = maps[n];
      const vs = `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
      if (map) {
        const mt = new THREE.ShaderMaterial({
          side: n === 'sheet' ? THREE.DoubleSide : THREE.FrontSide,
          uniforms: { ...this.u, tB: { value: map }, uS: { value: SCALE[n] } },
          vertexShader: vs,
          fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; uniform sampler2D tB, uWear; uniform float uGain, uS, uK, uLamp;
            float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
            void main(){ float v = texture2D(tB, vUv).r; v = pow(v, 2.2) / uS; vec3 c = vec3(v) * uGain;
              ${n === 'sheet' ? `
              // the studio floor from the first scene, dissolving into what the lamp really does
              vec2 p = vW.xz; float ca = cos(.3), sa = sin(.3); vec2 q = vec2(ca * p.x - sa * p.y, sa * p.x + ca * p.y); float d = box(q, vec2(1.31, .49));
              float sh = smoothstep(-.02, .29, d) * mix(1., smoothstep(-.1, .9, box(q - vec2(-.05, .16), vec2(1.2, .4))), .55);
              float l = length((p - vec2(.12, -.1)) * vec2(.52, .92)); float pool = exp(-pow(l, 1.7) * 1.15);
              vec4 w = texture2D(uWear, p * .31 + .2), w2 = texture2D(uWear, p * 2.13); float alb = .0135 + .005 * w2.b + .004 * w.g;
              vec3 f = vec3(alb * pool * sh * 7.) * step(vW.y, .2); c = mix(f, c * (.86 + .28 * w.g), uK);` : ''}
              gl_FragColor = vec4(c * vec3(1., .995, .985) * uLamp, 1.); }`,
        });
        this.mats.push(mt);
        e.material = mt;
      } else {
        const kind = n.startsWith('lamp') ? 0 : n.startsWith('phone') ? 1 : n.startsWith('screen') ? 2 : 3;
        const mt = new THREE.ShaderMaterial({
          uniforms: { uE: { value: 1 } }, vertexShader: `varying vec3 vO; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vO = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
          fragmentShader: kind === 2
            ? /* glsl */ `varying vec3 vO; uniform float uE; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
              // somebody's editor, too far away to read
              void main(){ vec3 r = vec3(cos(.38), 0., sin(.38)); vec3 q = vO - vec3(5.55, 2.92, -2.55); float x = dot(q, vec3(cos(.38), 0., sin(.38))) / 5.96 + .5, y = q.y / 3.36 + .5; float row = floor((1. - y) * 34.); float ind = floor(h(vec2(row, 1.)) * 4.) * .025; float len = .06 + .34 * h(vec2(row, 2.)); float gap = step(.18, h(vec2(row, 3.))); float cell = floor((x - .30 - ind) * 58.); float w = step(.22, h(vec2(cell, row))); float on = step(.30 + ind, x) * step(x, .30 + ind + len) * step(abs(fract((1. - y) * 34.) - .5), .2) * gap * w; float side = step(x, .2); float tree = step(.03, x) * step(x, .07 + .09 * h(vec2(row, 5.))) * step(abs(fract((1. - y) * 34.) - .5), .17) * step(row, 19.); float v = .030 + .012 * side + .25 * on + .12 * tree; gl_FragColor = vec4(vec3(v) * uE, 1.); }`
            : `uniform float uE; void main(){ gl_FragColor = vec4(vec3(1., .995, .98) * uE, 1.); }`,
        });
        this.glow.push({ m: mt, k: [2.4, 1.5, 1, 0.16][kind] });
        e.material = mt;
      }
      this.scene.add(e.clone());
    });

    await fontsReady();
    this.hero = m.instance(engraved());
    this.scene.add(this.hero.root);
    layout.cards.forEach((c, i) => {
      const inst = i === 0 ? this.hero : m.instance({}, ['pcb', 'tim', 'xpu', 'hbm']);
      const mt = new THREE.Matrix4().set(...(c.flat() as unknown as Parameters<THREE.Matrix4['set']>));
      inst.root.matrixAutoUpdate = false;
      inst.root.matrix.copy(mt);
      if (i) { this.rest.push(inst); this.scene.add(inst.root); }
    });
    this.scene.add(this.key, this.rim, this.low);
    if (stage.tier.areaLights > 2) this.scene.add(this.edge);
    this.scene.environment = this.intro.scene.environment;
    this.ready = true;
  }

  update(f: Frame, stage: Stage) {
    const { p, aspect, portrait } = f;
    const D = DESK;
    const on = smooth(inv(D.on, D.on + 0.03, p));
    const k = easeInOut(inv(D.pull, D.still, p), 2.4);
    const mx = f.mx * (1 - 0.6 * k);
    const my = f.my * (1 - 0.6 * k);

    // --- camera: first the opening frame, then the truth ---------------------------------------------------
    const fit = portrait ? 1 : clamp(1.62 / aspect, 0.86, 1.6);
    const d0 = (portrait ? 8.0 : 5.35) * fit;
    const d1 = portrait ? 37 : 23.5 * clamp(1.6 / aspect, 0.86, 1.5);
    const dist = d0 * Math.pow(d1 / d0, k); // constant apparent speed
    const el = lerp(portrait ? 0.86 : 0.62, portrait ? 0.34 : 0.395, k);
    const az = lerp(0, portrait ? -0.34 : -0.22, k) + mx * 0.035;
    const t0 = [portrait ? 0 : 0.02, portrait ? 0.02 : -0.06, portrait ? 0.1 : 0.06];
    const t1 = portrait ? [-2.3, 1.9, -1.4] : [-0.6, 1.95, -1.2];
    const kt = smoother(inv(0, 1, k));
    const t = t0.map((a, i) => lerp(a, t1[i], kt));
    const c = this.cam;
    c.fov = lerp(26, portrait ? 40 : 32, k);
    c.aspect = aspect;
    c.up.set(0, 1, 0);
    c.position.set(t[0] + dist * Math.sin(az) * Math.cos(el), t[1] + dist * Math.sin(el) + my * 0.06, t[2] + dist * Math.cos(az) * Math.cos(el));
    c.lookAt(t[0], t[1], t[2]);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();

    // --- light ------------------------------------------------------------------------------------------------
    const yaw = portrait ? 1.12 : 0.3;
    if (portrait) { this.hero.root.matrix.makeRotationY(lerp(yaw, 0.3, smooth(inv(0.1, 0.8, k)))); }
    place(this.key, 0.5 + mx * 1.1 * (1 - k), lerp(2.15, 2.6, k), -2.0, 0.1, 0.1, 0.05);
    place(this.rim, -2.9 + mx * 0.35, 0.95, -0.4, 0, 0.1, 0);
    // the fill from below has done its job after the first metre; the same light then stands in for the lamp's spill on the rig
    const rig = k > 0.34;
    if (rig) place(this.low, -4.3, 5.6, 1.4, -6.8, 2.5, -2.4);
    else place(this.low, 0.9 + mx * 1.1, -1.5, 2.3, 0.1, 0.16, 0);
    place(this.edge, 0.2 + mx * 0.8, 2.7, 2.0, 0, 0.2, 0.2);
    this.key.intensity = 4.2 * on;
    this.rim.intensity = lerp(7, 5, k) * on;
    this.low.intensity = on * (rig ? 13 * span(k, 0.36, 0.62) : 1.7 * (1 - span(k, 0.1, 0.33)));
    this.edge.intensity = 8 * on * (1 - 0.55 * k);
    this.scene.environmentIntensity = lerp(0.42, 0.7, k) * on;
    this.scene.environmentRotation.set(0, mx * 0.35, 0);
    const room = span(k, 0.02, 0.3); // the first frame has to stay a void
    this.u.uK.value = span(k, 0.0, 0.32);
    this.u.uLamp.value = on;
    this.u.uGain.value = 4.6 * lerp(0.35, 1, room);
    for (const g of this.glow) g.m.uniforms.uE.value = g.k * on;

    const L = stage.look;
    L.exposure = lerp(1, 1.32, smooth(inv(0.35, 1, k))); // eyes adjusting
    L.contrast = lerp(1.1, 1.14, k);
    L.vignette = lerp(0.3, 0.42, k);
    L.bloom = lerp(0.05, 0.09, k);
    L.grain = lerp(0.03, 0.036, k);
    L.flag.x = 0; L.flag.y = 1; L.flag.a = 0.8; L.flag.b = 0.97; L.flag.k = 0.8 * span(k, 0.3, 0.8);
    L.black = p >= D.black || p < D.on ? 1 : 0;
  }

  render(stage: Stage) {
    stage.begin(this.clear);
    stage.draw(this.scene, this.cam);
  }
}
