import * as THREE from 'three';
import type { Act } from './Act';
import { aim } from './Act';
import type { Frame, Stage } from '../Stage';
import { DieCity } from '../die/DieCity';
import { WORDS, wordGeometry } from '../type';
import { easeInOut, gate, inv, lerp, smooth, smoother, span, track, type Key } from '../util';

const CAP = 9;
const PLANE = 26; // height of the letter plane above the die
const FOV = 35;

/** Scene 02. Letters contain the silicon. Then the silicon contains the letters. */
export class Manifesto implements Act {
  ready = false;
  city!: DieCity;
  scene = new THREE.Scene();
  maskScene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);
  private black = new THREE.Color(0, 0, 0);
  private mats: THREE.Material[] = [];
  private masked = true;
  private blockW = WORDS.their.x1 * CAP;
  private blockX = 0;
  /** the die as last seen from above, with and without the projected words */
  plates: { lit: THREE.Texture; bare: THREE.Texture } | null = null;

  constructor(private sdf: THREE.Texture) {}

  /** Height from which OUR RULES. fills the window. The next act starts there. */
  static top(aspect: number) { return (aspect < 0.8 ? 97 : 96) / (2 * Math.tan((FOV * Math.PI) / 360) * (aspect < 0.8 ? 1 : Math.min(aspect, 1.78))); }

  async load(stage: Stage) {
    this.city = new DieCity(stage.tier.detail, this.sdf);
    this.city.bake(stage, stage.tier.bake);
    this.scene.add(this.city.group);
    this.mats = [this.city.mat, this.city.ground, this.city.pathMat];
    for (const m of this.mats) { m.stencilWrite = true; m.stencilRef = 1; }

    // second I of SILICON. sits over the start of the first street
    const I = WORDS.silicon.g[3];
    this.blockX = -20.5 - ((I.x0 + I.x1) / 2) * CAP;
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
    const line = (id: string, z: number) => {
      const m = new THREE.Mesh(wordGeometry(id, 16), mat);
      m.rotation.x = -Math.PI / 2;
      m.scale.setScalar(CAP);
      m.position.set(this.blockX, PLANE, z);
      m.frustumCulled = false;
      this.maskScene.add(m);
    };
    line('their', 24 - CAP * 0.036);
    line('silicon', 24 + CAP);
    // photograph the last frame of this act so the next one can start inside it
    const u = this.city.shared;
    const L = this.city.pathMat.uniforms;
    u.uWhite.value = 0; u.uFog.value = 0; u.uAmb.value = 1.15; u.uSunK.value = 1; L.uHead.value = this.city.pathLength;
    L.uPx.value = 0.0011 * 0.62;
    const px = stage.tier.name === 'low' ? 1024 : 2048;
    const eye = Manifesto.top(stage.w / stage.h) * 0.975;
    u.uTextMix.value = 1; u.uTextK.value = 3.4;
    const lit = this.city.photograph(stage, px, eye);
    u.uTextMix.value = 0;
    const bare = this.city.photograph(stage, px / 2, eye);
    this.plates = { lit: lit.texture, bare: bare.texture };
    this.ready = true;
  }

  update(f: Frame, stage: Stage) {
    const { p, aspect, portrait } = f;
    const T = Math.tan((FOV * Math.PI) / 360);
    const across = portrait ? 1 : aspect; // extent along the reading direction, relative to height
    const D0 = this.blockW / (portrait ? 1.16 : aspect > 2 ? 1.12 : 1.3) / (2 * T * across);
    const view = 2 * D0 * T * across;
    const left = this.blockX + view / 2 + this.blockW * 0.012;
    const right = this.blockX + this.blockW - view / 2 - this.blockW * 0.012;
    const cz = 24 + CAP * 0.0;
    const H = Manifesto.top(aspect);
    const roll = portrait ? 90 : 0;
    const L = this.city.pathLength;

    const pos: Key<number[]>[] = [
      [0, [left, PLANE + D0, cz]],
      [0.05, [left, PLANE + D0, cz]],
      [0.17, [right, PLANE + D0 * 0.985, cz]],
      [0.31, [-20.5, PLANE + 0.6, 28.2], (t) => easeInOut(t, 2.6)],
      [0.4, [-20.7, 9.2, 45], (t) => smooth(t)],
      [0.52, [-20.2, 5.4, 22], (t) => t],
      [0.6, [-15.5, 5.8, 8.6], (t) => smooth(t)],
      [0.68, [4, 7.6, 5.4], (t) => t],
      [0.78, [6, 46, 6], (t) => easeInOut(t, 2)],
      [0.87, [0, H, 0], smoother],
      [1, [0, H * 0.975, 0]],
    ];
    const c = track(pos, p) as number[];
    const pitch = track<number>([[0, -90], [0.3, -90], [0.4, -33, smooth], [0.52, -24], [0.6, -27], [0.68, -33], [0.78, -74], [0.86, -90, smoother], [1, -90]], p);
    const yaw = track<number>([[0, 0], [0.44, 0], [0.52, 6], [0.6, 62], [0.68, 58], [0.78, 24], [0.86, 0, smoother], [1, 0]], p);
    const rl = track<number>([[0, roll], [0.25, roll], [0.38, 0], [0.52, -1.5], [0.58, 5], [0.68, 0], [0.76, 0], [0.86, roll, smoother], [1, roll]], p);
    this.cam.fov = lerp(FOV, FOV + (portrait ? 13 : 7), gate(p, 0.32, 0.42, 0.68, 0.84));
    this.cam.aspect = aspect;
    // hand-held drift only while flying
    const k = gate(p, 0.36, 0.44, 0.7, 0.8);
    aim(this.cam, c[0] + f.mx * 0.5 * k, c[1] + f.my * 0.25 * k, c[2], yaw + f.mx * 1.4 * k, pitch - f.my * 0.9 * k, rl);
    this.cam.updateProjectionMatrix();

    this.masked = c[1] > PLANE + 1.4 && p < 0.4;
    for (const m of this.mats) m.stencilFunc = this.masked ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc;

    const s = this.city.shared;
    s.uCam.value.copy(this.cam.position);
    const dev = span(p, 0.045, 0.2); // the print comes up out of the white
    s.uWhite.value = 1 - easeInOut(dev, 2);
    const text = span(p, 0.7, 0.8);
    s.uTextMix.value = text;
    s.uTextK.value = lerp(1.5, 3.4, span(p, 0.76, 0.9));
    s.uAmb.value = lerp(1.15, 0.82, gate(p, 0.3, 0.42, 0.7, 0.8));
    s.uSunK.value = lerp(1.0, 1.5, gate(p, 0.3, 0.42, 0.7, 0.8));
    s.uFog.value = lerp(0, 0.021, gate(p, 0.33, 0.44, 0.7, 0.8));
    this.city.pathMat.uniforms.uHead.value = L * track<number>([[0, 0], [0.36, 0], [0.42, 0.12], [0.52, 0.32, (t) => t], [0.6, 0.47, (t) => t], [0.68, 0.62, (t) => t], [0.82, 1, smooth], [1, 1]], p);

    // about 1.6 css px wide, whatever the altitude
    this.city.pathMat.uniforms.uPx.value = (0.85 * 2 * Math.tan((this.cam.fov * Math.PI) / 360)) / f.h;

    const k0 = stage.look;
    k0.exposure = p < 0.045 ? 0.69 : lerp(1.45, 1.18, gate(p, 0.3, 0.42, 0.7, 0.82));
    k0.tone = span(p, 0.045, 0.09);
    k0.contrast = lerp(1, 1.16, k0.tone);
    k0.vignette = 0.5 * span(p, 0.12, 0.34);
    k0.grain = lerp(0, 0.034, span(p, 0.05, 0.16));
    k0.bloom = 0.06;
    k0.zoom = Math.min(0.12, Math.abs(f.vel) * 0.45) * gate(p, 0.2, 0.28, 0.31, 0.36);
  }

  render(stage: Stage) {
    stage.begin(this.black);
    if (this.masked) stage.draw(this.maskScene, this.cam);
    stage.draw(this.scene, this.cam);
  }
}
