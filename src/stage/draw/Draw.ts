import * as THREE from 'three';
import { COLOR } from 'virtual:design';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Axis = 'x' | 'y' | 'z';

/** Two inks. Swap them and the whole drawing becomes its own negative. */
export class Inks {
  paper = new THREE.Color(COLOR.white);
  ink = new THREE.Color(COLOR.carbon);
  fill: THREE.ShaderMaterial;
  solid: THREE.MeshBasicMaterial;
  line = new LineMaterial({ linewidth: 1.3, worldUnits: false });
  hair = new LineMaterial({ linewidth: 0.7, worldUnits: false });
  constructor(readonly view: THREE.Vector3) {
    this.fill = new THREE.ShaderMaterial({
      uniforms: { uPaper: { value: this.paper }, uInk: { value: this.ink }, uL: { value: new THREE.Vector3(0.55, 0.62, 0.56).normalize() } },
      polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2,
      vertexShader: `varying vec3 vN; attribute float dark; varying float vD; void main(){ vD = dark; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      // one light, two values
      fragmentShader: `varying vec3 vN; varying float vD; uniform vec3 uPaper, uInk, uL; void main(){ float k = dot(normalize(vN), uL); float s = step(k, .02); gl_FragColor = vec4(mix(uPaper, uInk, max(s, vD)), 1.); }`,
    });
    this.solid = new THREE.MeshBasicMaterial({ color: this.ink, side: THREE.DoubleSide });
    this.set(false);
  }
  set(negative: boolean) {
    const a = new THREE.Color(COLOR.white);
    const b = new THREE.Color(COLOR.carbon);
    this.paper.copy(negative ? b : a);
    this.ink.copy(negative ? a : b);
    this.line.color.copy(this.ink);
    this.hair.color.copy(this.ink);
    this.solid.color.copy(this.ink);
  }
  resize(w: number, h: number, pxScale: number) {
    this.line.resolution.set(w, h);
    this.hair.resolution.set(w, h);
    this.line.linewidth = 1.25 * pxScale;
    this.hair.linewidth = 0.65 * pxScale;
  }
}

/** Accumulates solids and their visible edges for one rigid body. */
export class Body {
  group = new THREE.Group();
  private solids: THREE.BufferGeometry[] = [];
  private segs: number[] = [];
  private hairs: number[] = [];
  constructor(private inks: Inks) {}

  private push(g: THREE.BufferGeometry, m: THREE.Matrix4, dark = false) {
    const q = g.index ? g.toNonIndexed() : g;
    q.applyMatrix4(m);
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    q.setAttribute('dark', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count).fill(dark ? 1 : 0), 1));
    this.solids.push(q);
  }
  seg(a: number[], b: number[], hair = false) { (hair ? this.hairs : this.segs).push(...a, ...b); return this; }
  poly(p: number[][], hair = false) { for (let i = 0; i < p.length - 1; i++) this.seg(p[i], p[i + 1], hair); return this; }

  box(x: number, y: number, z: number, w: number, h: number, d: number, o: { dark?: boolean; hair?: boolean; edges?: boolean } = {}) {
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    this.push(new THREE.BoxGeometry(w, h, d), m, o.dark);
    if (o.edges !== false) {
      const X = [x - w / 2, x + w / 2], Y = [y - h / 2, y + h / 2], Z = [z - d / 2, z + d / 2];
      for (const a of [0, 1]) for (const b of [0, 1]) {
        this.seg([X[0], Y[a], Z[b]], [X[1], Y[a], Z[b]], o.hair);
        this.seg([X[a], Y[0], Z[b]], [X[a], Y[1], Z[b]], o.hair);
        this.seg([X[a], Y[b], Z[0]], [X[a], Y[b], Z[1]], o.hair);
      }
    }
    return this;
  }

  /** Cylinder with rims and the two silhouette lines for the fixed view direction. */
  cyl(x: number, y: number, z: number, r: number, len: number, axis: Axis, o: { r2?: number; dark?: boolean; hair?: boolean; n?: number; silhouette?: boolean } = {}) {
    const n = o.n ?? 40;
    const r2 = o.r2 ?? r;
    const g = new THREE.CylinderGeometry(r2, r, len, n, 1);
    const m = new THREE.Matrix4();
    if (axis === 'x') m.makeRotationZ(-Math.PI / 2);
    if (axis === 'z') m.makeRotationX(Math.PI / 2);
    m.setPosition(x, y, z);
    this.push(g, m, o.dark);
    const A = axis === 'x' ? new THREE.Vector3(1, 0, 0) : axis === 'y' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const U = axis === 'x' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const V = A.clone().cross(U);
    const C = new THREE.Vector3(x, y, z);
    const at = (e: number, rr: number, t: number) => C.clone().addScaledVector(A, (e * len) / 2).addScaledVector(U, rr * Math.cos(t)).addScaledVector(V, rr * Math.sin(t)).toArray();
    for (const [e, rr] of [[-1, r], [1, r2]]) for (let i = 0; i < n; i++) this.seg(at(e, rr, (i / n) * Math.PI * 2), at(e, rr, ((i + 1) / n) * Math.PI * 2), o.hair);
    if (o.silhouette !== false) {
      const s = A.clone().cross(this.inks.view).normalize();
      if (s.lengthSq() > 0.1) for (const k of [-1, 1]) this.seg(C.clone().addScaledVector(A, -len / 2).addScaledVector(s, k * r).toArray(), C.clone().addScaledVector(A, len / 2).addScaledVector(s, k * r2).toArray(), o.hair);
    }
    return this;
  }

  /** Flat shape in a plane, extruded. Outline in local xy. */
  plate(pts: [number, number][], thick: number, m: THREE.Matrix4, o: { dark?: boolean; holes?: [number, number][][]; hair?: boolean } = {}) {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)));
    for (const h of o.holes ?? []) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
    this.push(g, m, o.dark);
    const v = new THREE.Vector3();
    const T = (x: number, y: number, z: number) => v.set(x, y, z).applyMatrix4(m).toArray();
    for (const loop of [pts, ...(o.holes ?? [])]) for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      this.seg(T(a[0], a[1], 0), T(b[0], b[1], 0), o.hair);
      this.seg(T(a[0], a[1], thick), T(b[0], b[1], thick), o.hair);
      // corners only: smooth curves keep a clean flank
      const c = loop[(i + loop.length - 1) % loop.length];
      const t1 = Math.atan2(a[1] - c[1], a[0] - c[0]);
      const t2 = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const da = Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)));
      if (da > 0.45) this.seg(T(a[0], a[1], 0), T(a[0], a[1], thick), o.hair);
    }
    return this;
  }

  build() {
    if (this.solids.length) {
      const g = mergeGeometries(this.solids)!;
      this.group.add(new THREE.Mesh(g, this.inks.fill));
    }
    for (const [a, m] of [[this.segs, this.inks.line], [this.hairs, this.inks.hair]] as [number[], LineMaterial][]) {
      if (!a.length) continue;
      const g = new LineSegmentsGeometry();
      g.setPositions(a);
      const l = new LineSegments2(g, m);
      l.frustumCulled = false;
      this.group.add(l);
    }
    this.solids = [];
    this.segs = [];
    this.hairs = [];
    return this.group;
  }
}

export function gearOutline(teeth: number, r0: number, r1: number, duty = 0.5, n = 1): [number, number][] {
  const p: [number, number][] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const s = (Math.PI * 2) / teeth;
    const push = (r: number, t: number) => p.push([Math.cos(a + s * t) * r, Math.sin(a + s * t) * r]);
    push(r0, 0);
    push(r1, 0.12 * n);
    push(r1, duty - 0.02);
    push(r0, duty + 0.1);
  }
  return p;
}
export const ring = (r: number, n = 40): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);
