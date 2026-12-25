import * as THREE from 'three';
import type { Act } from './Act';
import type { Frame, Stage } from '../Stage';
import type { Card, CardModel, PartName } from '../card/Card';
import type { Surface } from '../card/surface';
import { Manifesto } from './Manifesto';
import { engravingBack, engravingPlateau, fontsReady, stickerFace } from '../card/marks';
import { place, softbox, studioEnv } from '../card/studio';
import { Sticker, STICKER } from '../card/Sticker';
import { WORDS, wordGeometry } from '../type';
import { clamp, easeIn, easeInOut, easeOut, gate, inv, lerp, smooth, smoother, span, track, type Key } from '../util';

export type LabelId = 'heatsink' | 'tim' | 'xpu' | 'hbm' | 'pcb' | 'connector';
export const LABELS: LabelId[] = ['heatsink', 'tim', 'xpu', 'hbm', 'pcb', 'connector'];

/** Where each part goes when the stack opens (card space). */
const OPEN: Record<PartName, [number, number, number]> = {
  shroud: [0, 1.62, 0], heatsink: [0, 1.06, 0], tim: [0, 0.74, 0], xpu: [0, 0.5, 0], hbm: [0, 0.33, 0], pcb: [0, 0, 0], connector: [0, 0, 0.24], backplate: [0, -0.46, 0], bracket: [-0.34, 0, 0],
};
/** Leader-line anchors, card space, before opening. */
const ANCHOR: Record<LabelId, [PartName, number, number, number]> = {
  heatsink: ['heatsink', 0.5, 0.24, 0.47], tim: ['tim', 0.2, 0.044, 0.12], xpu: ['xpu', 0.112, 0.04, 0.09], hbm: ['hbm', 0.183, 0.036, 0.05], pcb: ['pcb', 0.2, 0.0, 0.485], connector: ['connector', -0.31, -0.008, 0.545],
};

let plateau: THREE.Texture | null = null;
/** The mark on the cooler. The card does not have it in the first scene; it does in the last. */
export function engraved(): Record<string, Partial<Surface>> {
  plateau ??= engravingPlateau();
  return {
    'heatsink.alu': {
      uniforms: { uMark: { value: plateau } }, defs: 'uniform sampler2D uMark;',
      extra: `if (vObjN.y > .9 && vObj.y > .346 && vObj.x > -.34 && vObj.x < .4 && abs(vObj.z) < .262) { vec3 k = texture2D(uMark, vec2((vObj.x + .34) / .74, .5 - vObj.z / .524)).rgb; float e = k.r * (.86 + .2 * wr2.b); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.052), e); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0., .150, .250), k.g); metalnessFactor = mix(metalnessFactor, .15, max(e, k.g)); roughnessFactor = mix(roughnessFactor, .72, max(e, k.g * .7)); }`,
    },
  };
}

export const Y1_BEATS = { nav: 0.092, title: 0.12, open: 0.3, labels: 0.36, labelsEnd: 0.66, close: 0.735, back: 0.8, sticker: 0.82, auto: 0.905, mine: 0.945 };

/** Scene 03. Starts inside the die, ends on the back of the card. */
export class Y1 implements Act {
  ready = false;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(30, 1, 0.02, 60);
  card!: Card;
  sticker!: Sticker;
  /** 0..1 set by the visitor's hand; the scroll only finishes what nobody started */
  peel = { user: 0, off: false, offT: 0 };
  anchors = {} as Record<LabelId, { x: number; y: number; on: number }>;
  /** projected sticker outline in css px */
  stickerBox = { x: 0, y: 0, w: 0, h: 0, on: false };
  private rig = new THREE.Group();
  private lights = [softbox(3.4, 0.7, 6), softbox(0.6, 3.0, 6), softbox(4.4, 0.5, 6), softbox(4, 0.8, 2)];
  private type = new THREE.Group();
  private tIntro!: THREE.Mesh;
  private tY1!: THREE.Mesh;
  private die!: THREE.ShaderMaterial;
  private clear = new THREE.Color(0, 0, 0);
  private v = new THREE.Vector3();
  private ray = new THREE.Raycaster();

  constructor(private model: Promise<CardModel>, private manifesto: Manifesto, private board: Promise<THREE.Texture>) {
    for (const l of LABELS) this.anchors[l] = { x: 0, y: 0, on: 0 };
  }

  async load(stage: Stage) {
    const [m, board] = await Promise.all([this.model, this.board, fontsReady()]);
    board.anisotropy = 8;
    const back = engravingBack(STICKER.w * 1.08, STICKER.h * 1.12);
    this.card = m.instance({
      ...engraved(),
      'pcb.board': {
        uniforms: { uBoard: { value: board } }, defs: 'uniform sampler2D uBoard;',
        extra: `if (vObjN.y > .9) { vec3 k = texture2D(uBoard, vec2(vObj.x / 2.67 + .5, .5 - vObj.z / 1.0012)).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.026, .027, .0275), k.r); roughnessFactor -= k.r * .05; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42), k.g * .8); roughnessFactor = mix(roughnessFactor, .6, k.g); float vm = smoothstep(.3, .7, k.b); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .29, .26), vm); metalnessFactor = mix(metalnessFactor, 1., vm); }`,
      },
      'backplate.plate': {
        uniforms: { uBack: { value: back } }, defs: 'uniform sampler2D uBack;',
        extra: `if (vObjN.y < -.9) { vec2 q = (vec2(vObj.x, vObj.z) - vec2(${STICKER.x}, ${STICKER.z.toFixed(1)})) / vec2(${(STICKER.w * 1.08).toFixed(4)}, ${(STICKER.h * 1.12).toFixed(4)}) + .5; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { vec3 k = texture2D(uBack, q).rgb; float in_ = step(.045, q.x) * step(q.x, .955) * step(.06, q.y) * step(q.y, .94); diffuseColor.rgb *= mix(1., .93, in_); roughnessFactor += in_ * .035; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24), k.b * .55); roughnessFactor = mix(roughnessFactor, .8, k.b * .7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.04), k.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0., .150, .250), k.g); metalnessFactor = mix(metalnessFactor, .1, k.r); roughnessFactor = mix(roughnessFactor, .66, k.r); } }`,
      },
    });
    this.scene.add(this.card.root, this.rig);
    this.rig.add(...this.lights.slice(0, stage.tier.areaLights + 1));
    this.scene.environment = studioEnv(stage.renderer, 0.6);

    // the photographed die, laid on the real one
    const pl = this.manifesto.plates!;
    this.die = new THREE.ShaderMaterial({
      uniforms: { tLit: { value: pl.lit }, tBare: { value: pl.bare }, uMix: { value: 0 }, uCam: { value: new THREE.Vector3() }, uGain: { value: 1 } },
      vertexShader: `varying vec2 vUv; varying vec3 vW, vN; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vW, vN; uniform sampler2D tLit, tBare; uniform float uMix, uGain; uniform vec3 uCam;
        void main(){ vec3 v = normalize(uCam - vW); vec3 r = reflect(-v, vN); float s = smoothstep(.55, .98, dot(r, normalize(vec3(.15, .8, -.62)))) + .35 * smoothstep(.75, 1., dot(r, normalize(vec3(-.8, .5, .2)))); float f = pow(1. - max(dot(v, vN), 0.), 3.);
          vec3 b = texture2D(tBare, vUv).rgb; b *= b; vec3 pr = texture2D(tLit, vUv).rgb; pr *= pr; pr *= 1. + 2.6 * smoothstep(.62, 1., pr.r); vec3 lit = b * (.42 + 1.9 * s) + vec3(.012 + .10 * s + .16 * f); gl_FragColor = vec4(mix(pr, lit, uMix) * uGain, 1.); }`,
    });
    const dq = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.23), this.die);
    dq.rotation.x = -Math.PI / 2;
    dq.position.y = 0.04025;
    this.card.parts.xpu.add(dq);

    this.sticker = new Sticker(stickerFace(STICKER.w, STICKER.h));
    this.card.parts.backplate.add(this.sticker.mesh);

    // type hangs in camera space, behind the card
    const tm = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.8879 / 0.93, 0.8714 / 0.93, 0.8308 / 0.93, THREE.LinearSRGBColorSpace) });
    this.tIntro = new THREE.Mesh(wordGeometry('introducing', 10), tm);
    this.tY1 = new THREE.Mesh(wordGeometry('y1', 20), tm);
    this.tIntro.frustumCulled = this.tY1.frustumCulled = false;
    this.type.add(this.tIntro, this.tY1);
    this.cam.add(this.type);
    this.scene.add(this.cam);
    this.ready = true;
  }

  private orbit(t: number[], R: number, az: number, el: number, roll = 0) {
    const D = Math.PI / 180;
    const c = this.cam;
    c.rotation.order = 'YXZ';
    c.rotation.set(-el * D, az * D, roll * D);
    c.position.set(t[0] + R * Math.sin(az * D) * Math.cos(el * D), t[1] + R * Math.sin(el * D), t[2] + R * Math.cos(az * D) * Math.cos(el * D));
  }

  update(f: Frame, stage: Stage) {
    const { p, aspect, portrait } = f;
    const B = Y1_BEATS;
    const parts = this.card.parts;

    // --- opening and closing the stack ---------------------------------------------------------------
    const seatT = inv(0.058, 0.09, p);
    const drop = 1 - easeIn(seatT, 2.4); // cooler falls onto the board
    const thud = p > 0.09 ? Math.exp(-(p - 0.09) * 260) * Math.cos((p - 0.09) * 900) : 0;
    const order: PartName[] = ['shroud', 'heatsink', 'bracket', 'tim', 'xpu', 'hbm', 'backplate', 'connector'];
    for (const k of Object.keys(OPEN) as PartName[]) {
      const i = Math.max(0, order.indexOf(k));
      const o = easeInOut(inv(B.open + i * 0.006, B.open + 0.062 + i * 0.006, p), 3) * (1 - easeInOut(inv(B.labelsEnd + 0.004 + (8 - i) * 0.004, B.close - (i) * 0.003, p), 3.4));
      const v = OPEN[k];
      parts[k].position.set(v[0] * o, v[1] * o, v[2] * o);
    }
    if (p < 0.12) for (const k of ['shroud', 'heatsink', 'tim'] as PartName[]) parts[k].position.y = drop * (k === 'tim' ? 2.2 : 3.4) + 0;
    parts.heatsink.visible = parts.shroud.visible = p > 0.052;
    parts.tim.visible = p > 0.058;
    parts.bracket.visible = p > 0.012;

    // --- attitude -----------------------------------------------------------------------------------
    const flip = easeInOut(inv(B.close - 0.03, B.back, p), 2.6);
    const spin = span(p, 0.1, 0.32);
    const root = this.card.root;
    const idle = Math.sin(f.time * 0.35) * 0.02 * gate(p, 0.12, 0.16, 0.26, 0.32);
    root.rotation.order = 'YXZ';
    root.rotation.set(-Math.PI / 2 * flip + thud * 0.004, idle + (portrait ? 0 : lerp(0, -0.9, spin) * (1 - span(p, 0.29, 0.36)) + lerp(0, 0, flip)), 0);
    root.position.set(0, -thud * 0.02, 0);

    // --- camera --------------------------------------------------------------------------------------
    const h0 = Manifesto.top(aspect) * 0.975 * 0.0023; // continue exactly from the end of the previous act
    const wide = portrait ? 1 : clamp(1.6 / aspect, 0.8, 1.9);
    const F = (i: number) => B.labels + (i / 6) * (B.labelsEnd - B.labels);
    const K: Key<number[]>[] = portrait
      ? [
          // tx ty tz R az el fov
          [0, [0, 0.0403, 0, h0, 90, 90, 35]],
          [0.006, [0, 0.0403, 0, h0, 90, 90, 35]],
          [0.058, [0, 0.02, 0, 4.9, 90, 90, 35], (t) => easeInOut(t, 3)],
          [0.095, [0, 0.1, 0, 5.4, 90, 90, 35], (t) => t],
          [0.15, [0, 0.16, 0, 6.4, 118, 34, 30], smoother],
          [0.27, [0, 0.16, 0, 6.2, 150, 28, 30], (t) => t],
          [B.labels, [0.0, 1.15, 0, 5.2, 138, 20, 30], smoother],
          [F(1), [0.1, 0.92, 0, 4.4, 132, 24, 30], (t) => t],
          [F(2), [0.05, 0.62, 0, 3.0, 128, 33, 30], smooth],
          [F(3), [0.05, 0.4, 0, 2.9, 124, 36, 30], (t) => t],
          [F(4), [0.1, 0.18, 0, 4.4, 120, 34, 30], smooth],
          [F(5), [-0.3, 0.02, 0.25, 3.2, 60, 32, 30], smooth],
          [F(6), [-0.4, 0.0, 0.3, 3.0, 40, 30, 30], (t) => t],
          [B.close, [0, 0.05, 0, 6.4, 20, 16, 30], smoother],
          [B.back, [STICKER.x, 0, 0.05, 2.35, 0, 4, 30], smoother],
          [B.auto, [STICKER.x, 0, 0.05, 2.2, 0, 2, 30]],
          [1, [STICKER.x, 0, 0.05, 1.7, 0, 0, 30], (t) => easeInOut(t, 2)],
        ]
      : [
          [0, [0, 0.0403, 0, h0, 0, 90, 35]],
          [0.006, [0, 0.0403, 0, h0, 0, 90, 35]],
          [0.058, [0, 0.02, 0, 3.5 * wide, 0, 90, 35], (t) => easeInOut(t, 3)],
          [0.095, [0, 0.1, 0, 3.9 * wide, 0, 90, 35], (t) => t],
          [0.15, [0, 0.16, 0, 5.3 * wide, 14, 24, 28], smoother],
          [0.27, [0, 0.16, 0, 5.1 * wide, 26, 20, 28], (t) => t],
          [B.labels, [0.42, 1.12, 0, 4.7 * wide, -24, 14, 28], smoother],
          [F(1), [0.42, 0.95, 0, 4.0 * wide, -22, 17, 28], (t) => t],
          [F(2), [0.34, 0.66, 0, 2.35 * wide, -20, 27, 28], smooth],
          [F(3), [0.34, 0.42, 0, 2.25 * wide, -17, 32, 28], (t) => t],
          [F(4), [0.46, 0.2, 0, 3.9 * wide, -14, 34, 28], smooth],
          [F(5), [0.0, 0.0, 0.25, 2.8 * wide, -20, 26, 28], smooth],
          [F(6), [-0.05, 0.0, 0.28, 2.6 * wide, -15, 24, 28], (t) => t],
          [B.close, [0, 0.1, 0, 5.2 * wide, 4, 14, 28], smoother],
          [B.back, [STICKER.x - 0.1, -0.012, 0.05, 2.78 * Math.max(1, wide), -5, 3, 28], smoother],
          [B.auto, [STICKER.x - 0.08, -0.012, 0.05, 2.66 * Math.max(1, wide), -3, 2, 28]],
          [1, [STICKER.x - 0.02, 0, 0.05, 1.3 * wide, 0, 0, 28], (t) => easeInOut(t, 2)],
        ];
    const c = track(K, p) as number[];
    const calm = span(p, 0.1, 0.16);
    this.orbit(c, c[3], c[4] + f.mx * 2.4 * calm, c[5] + f.my * 1.4 * calm);
    this.cam.fov = c[6];
    this.cam.near = p < 0.06 ? 0.01 : 0.05;
    this.cam.aspect = aspect;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld(true);

    // --- light follows the camera, loosely ------------------------------------------------------------
    const [key, rim, edge, low] = this.lights;
    this.rig.rotation.y = (c[4] * 0.75 * Math.PI) / 180;
    this.rig.position.set(0, c[1] * 0.85, 0);
    const mx = f.mx;
    const my = f.my;
    const macro = gate(p, F(1), F(2), F(4) - 0.03, F(4)); // tighter light for the silicon
    const top = 1 - span(p, 0.09, 0.15);
    const flat = span(p, B.close, B.back);
    if (stage.tier.areaLights < 2 && flat > 0.5) place(key, 0.3 + mx * 0.9, 1.5, 2.9, 0, 0.1, 0); // one lamp less: the key walks round to the front
    else place(key, 0.5 + mx * 1.2, lerp(2.3, 3.2, top), lerp(-1.9, -0.6, top) + flat * 0.6, 0.1, 0.1, 0);
    place(rim, -2.8 + mx * 0.4, 0.9 + my * 0.3, -0.6 + flat * 2.4, 0, 0.1, 0);
    place(edge, 0.3 + mx * 0.9, 2.7 - flat * 1.2, 2.0 + flat * 0.9, 0, 0.1, 0);
    place(low, 1.0 + mx, -1.4 + flat * 0.6, 2.4, 0, 0.1, 0);
    const up = span(p, 0.004, 0.05);
    const wideOpen = gate(p, B.open, B.labels, B.close - 0.03, B.close);
    key.intensity = (lerp(4.4, 3.2, macro) + 2.2 * wideOpen) * up * (1 + 0.5 * flat);
    rim.intensity = (lerp(7, 5, macro) + 6 * wideOpen) * up;
    edge.intensity = (lerp(7, 4, macro) + 6 * wideOpen) * up * lerp(1, 0.9, flat);
    low.intensity = (1.9 + 3.6 * wideOpen) * up * (1 - 0.9 * flat);
    this.scene.environmentIntensity = (0.5 + 0.7 * wideOpen) * up;
    this.scene.environmentRotation.set(0, (-c[4] * Math.PI) / 180 + mx * 0.3, 0);

    this.die.uniforms.uMix.value = span(p, 0.012, 0.05);
    this.die.uniforms.uCam.value.copy(this.cam.position);

    // --- type ----------------------------------------------------------------------------------------
    const inT = inv(0.1, 0.15, p);
    const outT = easeIn(inv(0.255, 0.315, p), 2);
    this.type.visible = p > 0.1 && p < 0.32;
    if (this.type.visible) {
      const d = 11;
      const vh = 2 * d * Math.tan((this.cam.fov * Math.PI) / 360);
      const vw = vh * aspect;
      const bar = Math.max(0.085, 48 / f.h); // under the navigation
      const W1 = WORDS.introducing;
      const W2 = WORDS.y1;
      if (portrait) {
        const s1 = (vw * 1.02) / W1.x1;
        this.tIntro.scale.setScalar(s1);
        this.tIntro.position.set(-vw / 2 - vw * 0.01 + (1 - easeOut(inT, 4)) * vw * 1.2 - outT * vw * 1.4, vh * 0.32, -d);
        const s2 = (vw * 1.34) / W2.x1;
        this.tY1.scale.setScalar(s2);
        this.tY1.position.set(-vw * 0.53 - span(p, 0.13, 0.27) * vw * 0.2 + outT * vw * 1.5, vh * 0.32 - s2 * 1.05 - (1 - easeOut(inT, 4)) * vh, -d - 0.01);
      } else {
        const s1 = Math.min((vw * 1.03) / W1.x1, vh * 0.24);
        this.tIntro.scale.setScalar(s1);
        this.tIntro.position.set(-vw / 2 - s1 * 0.05 + (1 - easeOut(inT, 4)) * vw * 1.1 - outT * vw * 1.3, vh / 2 - s1 * 1.0 - vh * bar, -d);
        const s2 = vh * (0.83 - bar);
        this.tY1.scale.setScalar(s2);
        const w2 = s2 * W2.x1;
        this.tY1.position.set(lerp(-vw / 2 + vw * 0.02, vw / 2 - w2 * 1.03, span(p, 0.13, 0.27)) + outT * vw * 1.3, vh / 2 - vh * bar - s1 * 1.03 - s2 - (1 - easeOut(inT, 4)) * vh * 1.1, -d - 0.01);
      }
    }

    // --- sticker --------------------------------------------------------------------------------------
    const auto = easeInOut(inv(B.auto, B.mine, p), 1.8);
    const hint = 0.055 * gate(p, B.back - 0.02, B.sticker + 0.02, 1.1, 1.2) * (1 + 0.12 * Math.sin(f.time * 1.7));
    const k = Math.max(this.peel.user, auto, hint);
    if (this.peel.off) this.sticker.set(1, this.peel.offT + 0.0001);
    else if (auto >= 1) this.sticker.set(1, (p - B.mine) * 26);
    else this.sticker.set(k);

    // --- what the page needs to know --------------------------------------------------------------------
    root.updateMatrixWorld(true);
    LABELS.forEach((l, i) => {
      const [part, x, y, z] = ANCHOR[l];
      this.v.set(x, y, z).applyMatrix4(parts[part].matrixWorld).project(this.cam);
      const a = this.anchors[l];
      a.x = (this.v.x * 0.5 + 0.5) * f.w;
      a.y = (0.5 - this.v.y * 0.5) * f.h;
      const s = F(i);
      const e = F(i + 1);
      a.on = clamp(Math.min((p - s) / 0.012, (e - p) / 0.006));
    });
    const sb = this.stickerBox;
    sb.on = p > B.back - 0.004 && p < B.mine && !this.peel.off && auto < 0.5;
    if (sb.on) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.v.set(STICKER.x + (sx * STICKER.w) / 2, STICKER.y, STICKER.z + (sz * STICKER.h) / 2).applyMatrix4(parts.backplate.matrixWorld).project(this.cam);
        const X = (this.v.x * 0.5 + 0.5) * f.w;
        const Y = (0.5 - this.v.y * 0.5) * f.h;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
      sb.x = x0; sb.y = y0; sb.w = x1 - x0; sb.h = y1 - y0;
    }

    const L = stage.look;
    L.exposure = lerp(1.45, 1, span(p, 0.01, 0.05)) + 0.35 * span(p, B.auto, B.mine) + 1.1 * gate(p, 0.708, 0.73, 0.758, 0.782);
    L.contrast = lerp(1.16, 1.1, span(p, 0.01, 0.05));
    L.vignette = lerp(0.5, 0.3, span(p, 0.01, 0.05));
    L.bloom = 0.05;
    L.grain = 0.03;
    L.zoom = Math.min(0.16, Math.abs(f.vel) * 0.5) * gate(p, 0.008, 0.02, 0.045, 0.058);
    L.black = p > 0.9965 ? 1 : 0;
    const g = L.flag;
    g.k = gate(p, B.open + 0.02, B.labels, B.labelsEnd, B.close - 0.02) * 0.985;
    if (p > B.close) { g.k = 0.97 * span(p, B.auto, B.mine); g.x = 0; g.y = 1; g.a = 0.84; g.b = 0.965; }
    else if (portrait) { g.x = 0; g.y = -1; g.a = -0.46; g.b = -0.27; } else { g.x = 1; g.y = 0; g.a = 0.42; g.b = 0.71; }
  }

  /** Sticker-plane coordinates under a css pixel, or null. */
  pointerOnSticker(x: number, y: number, f: { w: number; h: number }): [number, number] | null {
    this.ray.setFromCamera(new THREE.Vector2((x / f.w) * 2 - 1, 1 - (y / f.h) * 2), this.cam);
    const o = this.card.parts.backplate;
    const inv_ = o.matrixWorld.clone().invert();
    const r = this.ray.ray.clone().applyMatrix4(inv_);
    if (Math.abs(r.direction.y) < 1e-5) return null;
    const t = (STICKER.y - r.origin.y) / r.direction.y;
    const q = r.at(t, new THREE.Vector3());
    return [q.x - STICKER.x, q.z - STICKER.z];
  }

  render(stage: Stage) {
    stage.begin(this.clear);
    stage.draw(this.scene, this.cam);
  }
}
