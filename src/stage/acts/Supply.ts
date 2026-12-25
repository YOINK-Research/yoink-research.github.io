import * as THREE from 'three';
import type { Act } from './Act';
import type { Frame, Stage } from '../Stage';
import { Body, Inks, gearOutline, ring } from '../draw/Draw';
import { WORDS, wordGeometry } from '../type';
import { FORWARD, REVERSE } from './Supply.names';
export { FORWARD_NAMES, REVERSE_NAMES } from './Supply.names';
import { clamp, easeIn, easeInOut, easeOut, inv, lerp, rng, smooth, span } from '../util';

const L = 16; // station pitch
const BY = 1.6; // belt surface

export const SUPPLY = { title: 0.062, start: 0.1, each: 0.0585, halt: 0.588, end: 0.606, strike0: 0.622, strike1: 0.664, turn: 0.676, back1: 0.905, startLife: 0.905, copy: 0.952 };

/** Hero position on the line, in stations. Forward in indexed steps, back in one continuous run. */
export function linePosition(p: number): { q: number; act: number; dir: 1 | -1; station: number } {
  const S = SUPPLY;
  if (p < S.start) return { q: lerp(-0.62, 0, easeOut(inv(S.title, S.start, p), 2)), act: 0, dir: 1, station: 0 };
  if (p < S.turn) {
    const t = clamp((p - S.start) / S.each, 0, 8);
    const i = Math.min(7, Math.floor(t));
    const u = t - i;
    if (i >= 7) return { q: 7 + 0.135 * inv(0, 0.36, u), act: 0, dir: 1, station: 7 };
    return { q: i + smooth(inv(0.46, 1, u)), act: inv(0, 0.46, u), dir: 1, station: i };
  }
  const u = inv(S.turn, S.back1, p);
  return { q: 7.135 - 3.95 * (u < 0.12 ? 0.35 * easeIn(u / 0.12, 2) * 0.12 : lerp(0.042, 1, (u - 0.12) / 0.88)), act: 0, dir: -1, station: 7 };
}

interface Machine { station: number; run: (act: number, s: number) => void }

/** Scene 05. A works drawing that runs, stops, and runs the other way. */
export class Supply implements Act {
  ready = false;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 400);
  private inks!: Inks;
  private built: 'l' | 'p' | null = null;
  private world = new THREE.Group();
  private belt!: THREE.Group;
  private gears: { g: THREE.Object3D; k: number }[] = [];
  private machines: Machine[] = [];
  private items: { k: number; states: THREE.Group[] }[] = [];
  private fwd = new THREE.Group();
  private rev = new THREE.Group();
  private drums: THREE.Object3D[] = [];
  negative = false;

  async load(stage: Stage) {
    this.scene.add(this.world);
    this.build(stage.w / stage.h < 0.8);
    this.ready = true;
  }

  private build(portrait: boolean) {
    const key = portrait ? 'p' : 'l';
    if (this.built === key) return;
    this.built = key;
    this.world.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.world.clear();
    this.gears = []; this.machines = []; this.items = []; this.drums = [];
    this.fwd = new THREE.Group(); this.rev = new THREE.Group();
    const az = ((portrait ? -50 : -33) * Math.PI) / 180;
    const el = ((portrait ? 36 : 33) * Math.PI) / 180;
    const view = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.cam.position.copy(view).multiplyScalar(80);
    this.cam.lookAt(0, 0, 0);
    this.inks = new Inks(view);
    const K = this.inks;
    const W = this.world;
    const add = (b: Body, parent: THREE.Object3D = W) => { const g = b.build(); parent.add(g); return g; };
    const rot = (axis: 'x' | 'y' | 'z', a: number, x = 0, y = 0, z = 0) => { const m = new THREE.Matrix4(); if (axis === 'x') m.makeRotationX(a); if (axis === 'y') m.makeRotationY(a); if (axis === 'z') m.makeRotationZ(a); return m.setPosition(x, y, z); };

    // --- line: rails, legs, belt -----------------------------------------------------------------------
    const x0 = -1.5 * L;
    const x1 = 7 * L + 3.0;
    const len = x1 - x0;
    const rail = new Body(K);
    for (const s of [-1, 1]) {
      rail.box((x0 + x1) / 2, BY - 0.2, s * 1.42, len, 0.5, 0.18);
      for (let x = x0 + 1; x < x1; x += 4) {
        rail.box(x, (BY - 0.45) / 2, s * 1.42, 0.26, BY - 0.45, 0.2);
        rail.box(x, 0.05, s * 1.42, 0.62, 0.1, 0.5);
        if (s > 0) for (let q = 0.5; q < 4 && x + q < x1 - 0.3; q += 0.8) rail.poly(ring(0.11, 14).concat([ring(0.11, 14)[0]]).map(([a, b]) => [x + q + a, BY - 0.2 + b, 1.515]), true);
      }
    }
    for (let x = x0 + 1; x < x1; x += 4) rail.box(x, 0.5, 0, 0.12, 0.12, 2.7, { hair: true });
    rail.box((x0 + x1) / 2, BY - 0.02, 0, len, 0.06, 2.62, { edges: false });
    rail.cyl(x1, BY - 0.24, 0, 0.27, 2.62, 'z');
    add(rail);
    const slats = new Body(K);
    for (let x = x0 - 1; x < x1 - 0.4; x += 0.5) slats.seg([x, BY + 0.018, -1.3], [x, BY + 0.018, 1.3], true);
    this.belt = add(slats);

    // --- drives ------------------------------------------------------------------------------------------
    for (let i = 0; i < 8; i++) {
      const x = i * L - 3.4;
      const big = new Body(K);
      big.plate(gearOutline(22, 0.82, 0.98), 0.22, new THREE.Matrix4().makeTranslation(0, 0, 0), { holes: [0, 1, 2, 3, 4].map((h) => { const a = (h / 5) * Math.PI * 2; return ring(0.2, 18).map(([u, v]) => [u + Math.cos(a) * 0.5, v + Math.sin(a) * 0.5] as [number, number]); }) });
      big.cyl(0, 0, 0.26, 0.17, 0.16, 'z', { dark: true });
      const g1 = add(big); g1.position.set(x, 0.98, 1.62); this.gears.push({ g: g1, k: -1 / 0.9 });
      const small = new Body(K);
      small.plate(gearOutline(11, 0.36, 0.52), 0.2, new THREE.Matrix4(), { holes: [ring(0.12, 14)] });
      const g2 = add(small); g2.position.set(x + 1.42, 0.86, 1.63); this.gears.push({ g: g2, k: 1 / 0.45 });
    }

    // --- floor: works lettering, datums, dimensions -----------------------------------------------------------
    const floor = new Body(K);
    for (let i = 0; i < 8; i++) {
      const x = i * L;
      floor.poly(ring(0.42, 26).concat([ring(0.42, 26)[0]]).map(([a, b]) => [x + a, 0, -5.4 + b]), true);
      floor.seg([x - 0.7, 0, -5.4], [x + 0.7, 0, -5.4], true); floor.seg([x, 0, -6.1], [x, 0, -4.7], true);
      for (let z = -8.6; z < 9.6; z += 0.9) floor.seg([x, 0, z], [x, 0, z + 0.6], true);
      if (i < 7) {
        floor.seg([x, 0, 8.4], [x + L, 0, 8.4], true);
        for (const [a, d] of [[x, 1], [x + L, -1]]) { floor.seg([a, 0, 8.4], [a + d * 0.5, 0, 8.24], true); floor.seg([a, 0, 8.4], [a + d * 0.5, 0, 8.56], true); }
      }
    }
    add(floor);
    const letter = (words: string[], x: number, width: number, parent: THREE.Group) => {
      let z = 2.5;
      for (const w of words) {
        const d = WORDS['f.' + w];
        const cap = Math.min(width / (d.x1 - d.x0), 3.5);
        const m = new THREE.Mesh(wordGeometry('f.' + w, 8), K.solid);
        m.rotation.x = -Math.PI / 2;
        m.scale.setScalar(cap);
        m.position.set(x - (cap * (d.x1 - d.x0)) / 2, 0.01, z + cap);
        parent.add(m);
        z += cap * 1.09;
      }
    };
    FORWARD.forEach((w, i) => letter(w, i * L, 13.4, this.fwd));
    REVERSE.forEach((w, i) => letter(w, (6.72 - i * 0.79) * L, 11.2, this.rev));
    W.add(this.fwd, this.rev);

    this.buildMachines(K, add, rot);
    this.buildItems(K, add);
  }

  private buildMachines(K: Inks, add: (b: Body, p?: THREE.Object3D) => THREE.Group, rot: (a: 'x' | 'y' | 'z', r: number, x?: number, y?: number, z?: number) => THREE.Matrix4) {
    const at = (i: number) => { const g = new THREE.Group(); g.position.x = i * L; this.world.add(g); return g; };
    const posts = (b: Body, w: number, d: number, h: number, t = 0.34) => { for (const x of [-1, 1]) for (const z of [-1, 1]) { b.box((x * w) / 2, h / 2, (z * d) / 2, t, h, t); b.box((x * w) / 2, 0.06, (z * d) / 2, t * 2, 0.12, t * 2); } };

    { // 0 silicon: a boule and a saw
      const g = at(0);
      const b = new Body(K);
      posts(b, 5.6, 3.7, 6.0);
      b.box(0, 6.15, 0, 6.2, 0.36, 4.2);
      b.box(-2.0, 4.9, 0, 0.5, 2.2, 0.6); b.box(-0.2, 4.95, 0, 0.5, 2.0, 0.6);
      b.cyl(-1.1, 3.62, 0, 0.98, 3.1, 'x', { n: 48 }); b.cyl(-2.95, 3.62, 0, 0.12, 0.6, 'x', { r2: 0.96, n: 30 });
      add(b, g);
      const blade = new Body(K);
      blade.plate(gearOutline(40, 1.5, 1.62, 0.5), 0.07, rot('y', Math.PI / 2), { holes: [ring(0.5, 26)] });
      blade.cyl(0.03, 0, 0, 0.28, 0.5, 'x', { dark: true });
      const car = new THREE.Group(); g.add(car);
      const arm = new Body(K); arm.box(0.35, 0.95, 0, 0.3, 2.3, 0.4); arm.box(0.35, 2.05, 0, 0.7, 0.3, 0.8); add(arm, car);
      const spin = add(blade, car);
      this.machines.push({ station: 0, run: (a, s) => { car.position.set(0.95, 3.5, lerp(-2.7, 0.2, Math.sin(Math.PI * a))); spin.rotation.x = -s * 5; } });
    }
    { // 1 fabrication: a projection scanner
      const g = at(1);
      const b = new Body(K);
      posts(b, 6.4, 4.4, 5.2, 0.44);
      b.box(0, 5.45, 0, 7.2, 0.6, 5.2);
      b.cyl(0, 4.7, 0, 1.15, 0.9, 'y', { n: 48 }); b.cyl(0, 3.95, 0, 0.92, 0.62, 'y', { n: 44 }); b.cyl(0, 3.42, 0, 0.7, 0.46, 'y', { r2: 0.86, n: 40, dark: true });
      b.box(-2.1, 7.1, -0.6, 2.4, 2.6, 3.2); for (let i = 0; i < 7; i++) b.seg([-3.0, 6.2 + i * 0.3, 1.01], [-1.2, 6.2 + i * 0.3, 1.01], true);
      add(b, g);
      const ret = new Body(K); ret.box(0, 0, 0, 2.6, 0.16, 2.6, {}); ret.box(0, 0.09, 0, 1.6, 0.03, 1.6, { hair: true }); ret.box(1.9, 0, 0, 1.2, 0.3, 0.5);
      const r = add(ret, g); 
      const beam = new Body(K); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam.seg([x * 0.5, 3.2, z * 0.5], [x * 0.32, BY + 0.12, z * 0.32], true); beam.poly([[-0.32, BY + 0.12, -0.32], [0.32, BY + 0.12, -0.32], [0.32, BY + 0.12, 0.32], [-0.32, BY + 0.12, 0.32], [-0.32, BY + 0.12, -0.32]]);
      const bm = add(beam, g);
      this.machines.push({ station: 1, run: (a) => { r.position.set(1.0 + Math.sin(a * Math.PI * 6) * 0.9 * Math.sin(Math.PI * a), 6.2, 0); bm.visible = a > 0.08 && a < 0.92; const q = Math.floor(a * 9); bm.position.set((((q * 5) % 3) - 1) * 0.42, 0, (((q * 7) % 3) - 1) * 0.42); } });
    }
    { // 2 packaging: turret arm places a die
      const g = at(2);
      const b = new Body(K);
      b.cyl(0, 0.35, -3.1, 1.25, 0.7, 'y', { n: 44 }); b.cyl(0, 2.3, -3.1, 0.62, 3.2, 'y', { n: 36 });
      b.box(-3.3, 0.9, -3.1, 2.2, 1.8, 2.2); b.box(-3.3, 1.86, -3.1, 1.9, 0.12, 1.9);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.box(-3.96 + i * 0.44, 1.96, -3.76 + j * 0.44, 0.26, 0.08, 0.26, { dark: (i + j) % 2 === 0, hair: true });
      add(b, g);
      const turret = new THREE.Group(); turret.position.set(0, 0, -3.1); g.add(turret);
      const arm = new Body(K);
      arm.cyl(0, 4.3, 0, 0.82, 0.8, 'y', { n: 40 }); arm.box(0, 4.35, 1.7, 0.7, 0.6, 3.6); arm.box(0, 4.35, -0.9, 1.0, 0.9, 1.2, { dark: true });
      add(arm, turret);
      const head = new Body(K); head.cyl(0, 0, 0, 0.3, 1.1, 'y', { n: 28 }); head.cyl(0, -0.75, 0, 0.12, 0.6, 'y', { n: 16 }); head.box(0, -1.08, 0, 0.42, 0.07, 0.42, { dark: true });
      const h = add(head, turret);
      this.machines.push({ station: 2, run: (a) => { const t = smooth(inv(0, 0.42, a)) * (1 - smooth(inv(0.6, 1, a))); turret.rotation.y = lerp(-1.1, 0, t); h.position.set(0, 3.95 - 1.05 * Math.sin(Math.PI * inv(0.36, 0.66, a)), 3.1); } });
    }
    { // 3 board assembly: gantry with three nozzles
      const g = at(3);
      const b = new Body(K);
      for (const x of [-2.4, 2.4]) { b.box(x, 2.5, -2.5, 0.5, 5, 0.6); b.box(x, 2.5, 2.5, 0.5, 5, 0.6); b.box(x, 5.2, 0, 0.7, 0.5, 6.0); }
      for (let i = 0; i < 5; i++) { b.cyl(-1.6 + i * 0.8, 3.0, -4.2, 0.72, 0.16, 'x', { n: 34 }); b.cyl(-1.6 + i * 0.8, 3.0, -4.2, 0.2, 0.2, 'x', { n: 16, dark: true }); }
      b.box(0, 1.1, -4.2, 4.6, 2.2, 1.0);
      add(b, g);
      const beam = new Body(K); beam.box(0, 0, 0, 5.6, 0.5, 0.7); const bg = add(beam, g);
      const head = new Body(K); head.box(0, 0, 0, 1.8, 1.1, 1.0); for (const x of [-0.55, 0, 0.55]) { head.cyl(x, -0.85, 0, 0.13, 0.7, 'y', { n: 14 }); head.box(x, -1.24, 0, 0.2, 0.1, 0.2, { dark: true, hair: true }); } const hg = add(head, g);
      this.machines.push({ station: 3, run: (a) => { const z = lerp(-1.9, 0.6, smooth(inv(0, 0.3, a)) * (1 - smooth(inv(0.8, 1, a)))); const x = Math.sin(a * Math.PI * 4) * 1.1 * Math.sin(Math.PI * a); const d = Math.abs(Math.sin(a * Math.PI * 5)) * Math.sin(Math.PI * a); bg.position.set(0, 5.7, z); hg.position.set(x, 4.9 - d * 1.35, z); } });
    }
    { // 4 enterprise deployment: racks
      const g = at(4);
      const b = new Body(K);
      for (const [rx, rz] of [[-3.1, -3.7], [0.3, -3.7], [3.7, -3.7]]) {
        b.box(rx, 4.4, rz, 3.1, 8.8, 3.0);
        for (let u = 0; u < 21; u++) { const y = 0.5 + u * 0.39; b.seg([rx - 1.35, y, rz + 1.51], [rx + 1.35, y, rz + 1.51], true); if (u % 3) b.box(rx + 1.12, y + 0.18, rz + 1.52, 0.1, 0.1, 0.02, { hair: true, dark: u % 2 === 0 }); }
        for (const e of [-1.35, 1.35]) b.seg([rx + e, 0.4, rz + 1.51], [rx + e, 8.4, rz + 1.51], true);
        b.box(rx - 1.56, 4.4, rz, 0.02, 8.8, 3.0, { dark: true, edges: false });
      }
      add(b, g);
      const dr = new Body(K); dr.box(0, 0, 0, 2.7, 0.34, 2.8); for (let i = 0; i < 9; i++) dr.box(-1.05 + i * 0.26, 0.0, 1.41, 0.14, 0.2, 0.02, { hair: true }); const d1 = add(dr, g);
      const d2 = new Body(K); d2.box(0, 0, 0, 2.7, 0.34, 2.8); for (let i = 0; i < 9; i++) d2.box(-1.05 + i * 0.26, 0.0, 1.41, 0.14, 0.2, 0.02, { hair: true }); const d3 = add(d2, g);
      this.machines.push({ station: 4, run: (a) => { d1.position.set(0.3, 3.8, -3.66 + 2.3 * Math.sin(Math.PI * a)); d3.position.set(-3.1, 5.75, -3.66 + 1.7 * Math.sin(Math.PI * inv(0.2, 1, a))); } });
    }
    { // 5 depreciation: straight line, five years
      const g = at(5);
      const b = new Body(K);
      for (const x of [-2.5, 2.5]) { b.cyl(x, 4.2, 0, 0.24, 8.4, 'y', { n: 20 }); b.box(x, 0.2, 0, 1.2, 0.4, 3.4); }
      b.box(0, 8.6, 0, 6.6, 0.6, 1.8);
      b.box(3.7, 4.4, 0, 0.12, 7.0, 0.9); for (let i = 0; i <= 5; i++) { const y = 7.6 - i * 1.02; b.seg([3.63, y, 0.46], [3.63, y, -0.2], false); for (let j = 1; j < 5 && i < 5; j++) b.seg([3.63, y - j * 0.204, 0.46], [3.63, y - j * 0.204, 0.16], true); }
      add(b, g);
      const w = new Body(K); w.box(0, 0.75, 0, 4.3, 1.5, 2.6); w.box(0, -0.14, 0, 2.9, 0.28, 1.9, { dark: true }); w.box(3.0, 0.75, 0.2, 1.7, 0.12, 0.2, { dark: true }); w.box(0, 1.62, 0, 1.2, 0.26, 1.2); const wg = add(w, g);
      const rod = new Body(K); rod.cyl(0, 0, 0, 0.2, 4, 'y', { n: 18 }); const rg = add(rod, g);
      this.machines.push({ station: 5, run: (a) => { const k = a * 5; const st = Math.min(5, Math.floor(k) + smooth(inv(0.55, 1, k - Math.floor(k)))); const y = a >= 1 ? 7.6 - 5.1 : 7.6 - st * 1.02; const up = y - 0.75; wg.position.y = up; rg.position.y = up + 3.7; }, });
    }
    { // 6 decommissioning: the stamp
      const g = at(6);
      const b = new Body(K);
      b.box(0, 0.4, -3.2, 3.2, 0.8, 2.2); b.box(0, 2.6, -3.2, 1.3, 3.8, 1.3); b.cyl(0, 4.7, -3.2, 0.62, 2.1, 'x', { n: 36 }); b.box(2.6, 1.2, -3.2, 1.4, 2.4, 1.6); for (let i = 0; i < 5; i++) b.seg([2.1, 0.6 + i * 0.36, -2.39], [3.1, 0.6 + i * 0.36, -2.39], true);
      add(b, g);
      const arm = new THREE.Group(); arm.position.set(0, 4.7, -3.2); g.add(arm);
      const a1 = new Body(K); a1.box(0, 0, 1.7, 0.66, 0.6, 3.4); a1.box(0, -0.7, 3.2, 1.1, 1.5, 1.1, { dark: true }); a1.box(0, -1.62, 3.2, 1.5, 0.36, 1.2); a1.box(0, 0, -0.9, 1.2, 1.2, 1.1); add(a1, arm);
      this.machines.push({ station: 6, run: (a) => { const hit = a < 0.45 ? easeIn(a / 0.45, 4) : 1 - smooth(inv(0.52, 1, a)); arm.rotation.x = lerp(-0.95, 0.215, hit); } });
    }
    { // 7 disposal: two drums that do not care
      const g = at(7);
      g.position.x += 4.7;
      const b = new Body(K);
      for (const z of [-2.2, 2.2]) b.plate([[-1.7, 0], [3.9, 0], [3.9, 3.5], [3.1, 4.3], [-0.9, 4.3], [-1.7, 3.5]], 0.3, new THREE.Matrix4().makeTranslation(-0.4, 0, z - 0.15), z > 0 ? { holes: [ring(1.02, 40).map(([a, c]) => [a - 0.22 + 0.4, c + 1.75] as [number, number]), ring(1.02, 40).map(([a, c]) => [a + 2.02 + 0.4, c + 1.75] as [number, number])] } : {});
      b.box(0.7, 0.2, 0, 5.4, 0.4, 4.1); b.box(4.6, 1.2, 0, 1.5, 2.4, 3.0); for (let i = 0; i < 6; i++) b.seg([3.95, 0.4 + i * 0.32, 1.51], [5.2, 0.4 + i * 0.32, 1.51], true);
      add(b, g);
      for (const [x, k] of [[-0.22, 1], [2.02, -1]] as const) {
        const d = new Body(K);
        for (let j = 0; j < 7; j++) d.plate(gearOutline(9, 0.86, 1.2, 0.34, 0.2).map(([a, c]) => [a * k, c] as [number, number]), 0.3, rot('z', (j * 0.7) % 6.28, 0, 0, -1.95 + j * 0.56));
        d.cyl(0, 0, 0, 0.62, 4.0, 'z', { n: 26 }); d.cyl(0, 0, 2.35, 0.36, 0.5, 'z', { n: 6, dark: true, silhouette: false });
        const dg = add(d, g); dg.position.set(x, 1.75, 0); this.drums.push(dg); dg.userData.k = k;
      }
      // what the drums leave
      const r = rng(9); const p = new Body(K);
      for (let i = 0; i < 26; i++) { const a = r() * 6.28; const s = 0.3 + r() * 0.8; const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 1.6 - 1.2, r() * 3, (r() - 0.5) * 1.2)); m.setPosition(6.6 + r() * 3.4, 0.2 + r() * 0.9 * (1 - i / 40), -1.8 + r() * 3.6); p.plate([[Math.cos(a) * s, Math.sin(a) * s], [Math.cos(a + 2.2) * s * 0.8, Math.sin(a + 2.2) * s * 0.8], [Math.cos(a + 4.1) * s, Math.sin(a + 4.1) * s * 0.7]], 0.05, m, { dark: r() < 0.3 }); }
      add(p, g);
    }
  }

  private buildItems(K: Inks, add: (b: Body, p?: THREE.Object3D) => THREE.Group) {
    const card = (b: Body, cooler: boolean, tag: boolean) => {
      b.box(0, 0.05, 0, 3.0, 0.08, 1.3); b.box(-0.55, 0.05, 0.71, 0.8, 0.06, 0.12, { dark: true, hair: true }); b.box(-1.53, 0.34, 0, 0.06, 0.72, 1.5);
      if (cooler) { b.box(0, 0.36, 0, 2.8, 0.5, 1.2); for (let i = 1; i < 12; i++) b.seg([-1.4, 0.612, -0.6 + i * 0.1], [1.4, 0.612, -0.6 + i * 0.1], true); b.box(0.0, 0.615, 0, 0.9, 0.02, 0.66); }
      else { b.box(0, 0.13, 0, 0.62, 0.08, 0.62); b.box(0, 0.19, 0, 0.28, 0.05, 0.28, { dark: true }); for (let i = 0; i < 6; i++) b.box(0.75, 0.13, -0.45 + i * 0.18, 0.16, 0.09, 0.11, { hair: true }); }
      if (tag) { b.box(0.95, 0.635, 0.05, 0.62, 0.02, 0.44); for (let i = 0; i < 5; i++) b.seg([0.74 + i * 0.09, 0.65, 0.0], [0.74 + i * 0.09, 0.65, 0.2], false); }
    };
    const make = (state: number) => {
      const b = new Body(K);
      if (state === 0) b.cyl(0, 0.3, 0, 0.98, 0.56, 'y', { n: 48 });
      if (state === 1) b.cyl(0, 0.06, 0, 1.0, 0.08, 'y', { n: 48 });
      if (state === 2) { b.cyl(0, 0.06, 0, 1.0, 0.08, 'y', { n: 48 }); for (let i = -4; i <= 4; i++) { const t = i * 0.2; const e = Math.sqrt(Math.max(0, 0.93 * 0.93 - t * t)); b.seg([t, 0.105, -e], [t, 0.105, e], true); b.seg([-e, 0.105, t], [e, 0.105, t], true); } }
      if (state === 3) { b.box(0, 0.08, 0, 1.2, 0.14, 1.2); b.box(0, 0.2, 0, 0.52, 0.1, 0.52, { dark: true }); b.box(-0.42, 0.18, 0, 0.18, 0.08, 0.34); b.box(0.42, 0.18, 0, 0.18, 0.08, 0.34); }
      if (state === 4) card(b, false, false);
      if (state === 5 || state === 6) card(b, true, false);
      if (state >= 7) card(b, true, true);
      return b;
    };
    for (let k = -2; k <= 2; k++) {
      const g = new THREE.Group();
      this.world.add(g);
      const states = Array.from({ length: 8 }, (_, s) => { const q = add(make(s), g); q.visible = false; return q; });
      this.items.push({ k, states });
      g.userData.k = k;
    }
  }

  update(f: Frame, stage: Stage) {
    const { p, portrait, aspect } = f;
    this.build(portrait);
    const S = SUPPLY;
    const { q, act, dir } = linePosition(p);
    this.negative = p >= S.turn;
    this.inks.set(this.negative);
    this.inks.resize(stage.pixelWidth, stage.pixelHeight, stage.pixelHeight / f.h);

    const s = q * L;
    this.belt.position.x = ((s % 0.5) + 0.5) % 0.5;
    for (const g of this.gears) g.g.rotation.z = s * g.k;
    for (const m of this.machines) {
      // on the way back everything passes through its cycle in reverse, driven by the belt itself
      const local = dir > 0 ? act : clamp(0.5 + (m.station - q) * 0.55 + 0.5);
      m.run(dir > 0 ? act : clamp(1 - Math.abs(((s * 0.11) % 1 + 1) % 1 * 2 - 1)), s);
      void local;
    }
    const turnS = dir > 0 ? (p > S.start ? s * 0.9 + Math.min(p, S.halt) * 220 : p * 220) : S.halt * 220 + 7.135 * L * 0.9 - (p - S.turn) * 900;
    for (const d of this.drums) d.rotation.z = -turnS * 0.16 * d.userData.k;

    for (const it of this.items) {
      const g = it.states[0].parent!;
      const at = q + it.k;
      g.position.set(at * L, BY + 0.02, 0);
      const st = Math.floor(at + 1e-4);
      const done = act >= 0.5 && Math.abs(at - Math.round(at)) < 0.01 ? 1 : 0;
      let state = clamp(st + done + (at - st > 0.01 ? 1 : 0), 0, 7);
      if (dir < 0) state = Math.max(5, state);
      const show = at > -1.4 && at < 7.2;
      it.states.forEach((m, i) => { m.visible = show && i === state; });
    }
    this.fwd.visible = !this.negative;
    this.rev.visible = this.negative;

    // --- camera: the part stays put, the works move past it -------------------------------------------------
    const V = portrait ? 21 : 12.6 * clamp(1.6 / aspect, 0.82, 1.25);
    this.cam.top = V / 2; this.cam.bottom = -V / 2;
    this.cam.left = (-V * aspect) / 2; this.cam.right = (V * aspect) / 2;
    const c = new THREE.Vector3(s + (portrait ? 0.6 : 1.1), portrait ? 2.4 : 2.9, portrait ? 2.2 : 1.8);
    const dz = 1 - easeOut(inv(S.title - 0.01, S.start, p), 2.4);
    c.x -= dz * (portrait ? 10 : 6);
    const view = this.inks.view;
    this.cam.position.copy(c).addScaledVector(view, 80);
    this.cam.zoom = 1;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.world.visible = p > S.title - 0.004 && !(p >= S.startLife);

    const K0 = stage.look;
    K0.tone = 0; K0.contrast = 1; K0.vignette = 0; K0.bloom = 0; K0.exposure = 1;
    K0.grain = 0.01;
  }

  render(stage: Stage) {
    stage.begin(this.inks.paper);
    stage.draw(this.scene, this.cam);
  }
}
