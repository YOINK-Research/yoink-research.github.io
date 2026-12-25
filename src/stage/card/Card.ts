import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { loadModel } from '../model';
import { cardUniforms, surface, wearTexture, type Surface } from './surface';

export type PartName = 'heatsink' | 'shroud' | 'bracket' | 'tim' | 'xpu' | 'hbm' | 'pcb' | 'connector' | 'backplate';
export const PARTS: PartName[] = ['heatsink', 'shroud', 'bracket', 'tim', 'xpu', 'hbm', 'pcb', 'connector', 'backplate'];

const MATS: Record<string, Surface> = {
  alu: { color: [0.7, 0.7, 0.69], metal: 1, rough: 0.4, scratch: 0.5, smudge: 0.05, grain: 0.1, scale: 0.9, dust: 0.1 },
  anod: { color: [0.075, 0.075, 0.077], metal: 0.9, rough: 0.43, scratch: 0.3, smudge: 0.13, grain: 0.2, wear: [0.62, 0.62, 0.61, 1], scale: 0.85, dust: 0.1 },
  steel: { color: [0.6, 0.6, 0.595], metal: 1, rough: 0.3, scratch: 0.45, smudge: 0.22, brush: 0.25, scale: 1.4 },
  screw: { color: [0.58, 0.58, 0.58], metal: 1, rough: 0.27, scratch: 0.6, smudge: 0.2, scale: 5 },
  void: { color: [0.002, 0.002, 0.002], metal: 0, rough: 0.95, scratch: 0 },
  board: { color: [0.0085, 0.009, 0.0092], metal: 0.05, rough: 0.36, scratch: 0.12, smudge: 0.1, scale: 1.2, dust: 0.05 },
  gold: { color: [0.56, 0.515, 0.41], metal: 1, rough: 0.23, scratch: 0.5, smudge: 0.2, brush: 0.3, scale: 6 },
  substrate: { color: [0.028, 0.03, 0.03], metal: 0, rough: 0.46, scratch: 0.05, smudge: 0.08 },
  stiff: { color: [0.52, 0.52, 0.52], metal: 1, rough: 0.34, scratch: 0.4, smudge: 0.2, brush: 0.15, scale: 2 },
  interposer: { color: [0.1, 0.1, 0.105], metal: 0.7, rough: 0.2, scratch: 0.05, smudge: 0.06, scale: 3 },
  die: { color: [0.2, 0.2, 0.205], metal: 1, rough: 0.12, scratch: 0.05, smudge: 0.05, scale: 3 },
  hbm: { color: [0.045, 0.045, 0.048], metal: 0.15, rough: 0.28, scratch: 0.05, smudge: 0.06, scale: 3 },
  tim: { color: [0.3, 0.3, 0.3], metal: 0.1, rough: 0.72, scratch: 0.05, smudge: 0.25, grain: 0.2, scale: 2.4 },
  pad: { color: [0.36, 0.36, 0.365], metal: 0, rough: 0.85, scratch: 0, smudge: 0.1, grain: 0.1 },
  chip: { color: [0.012, 0.012, 0.0125], metal: 0, rough: 0.52, scratch: 0.05, smudge: 0.1, scale: 4 },
  mlcc: { color: [0.24, 0.23, 0.215], metal: 0, rough: 0.5, scratch: 0 },
  tin: { color: [0.62, 0.62, 0.62], metal: 1, rough: 0.33, scratch: 0.1, scale: 6 },
  choke: { color: [0.05, 0.05, 0.052], metal: 0.1, rough: 0.62, scratch: 0.1, grain: 0.3, scale: 4 },
  can: { color: [0.66, 0.66, 0.66], metal: 1, rough: 0.26, scratch: 0.2, brush: 0.2, scale: 4 },
  spcap: { color: [0.018, 0.018, 0.019], metal: 0, rough: 0.46, scratch: 0.05, scale: 4 },
  plastic: { color: [0.011, 0.011, 0.011], metal: 0, rough: 0.42, scratch: 0.1, scale: 2 },
  plate: { color: [0.6, 0.6, 0.595], metal: 1, rough: 0.37, scratch: 0.55, smudge: 0.09, brush: 0.16, scale: 0.8 },
};

/** Parts that carry print or engraving: their shaders address the surface in card units. */
const PRINTED = new Set(['heatsink.alu', 'pcb.board', 'backplate.plate']);

/** Quantised positions are stored in a unit box; undo that, so that position means millimetres / 100 again. */
function flatten(n: { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }) {
  const p = n.geo.attributes.position;
  const a = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(n.matrix).toArray(a, i * 3);
  n.geo = n.geo.clone();
  n.geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
  n.geo.computeBoundingSphere();
  n.geo.computeBoundingBox();
  n.matrix = new THREE.Matrix4();
}

/** Decoded once, instanced as often as needed. */
export class CardModel {
  nodes: { part: PartName; mat: string; geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [];
  private mats = new Map<string, THREE.Material>();

  static async load(url: string, signal?: AbortSignal): Promise<CardModel> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const g = await loadModel(loader, url, signal);
    const c = new CardModel();
    cardUniforms.uWear.value ??= wearTexture();
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // "part.material"; loaders strip the dot, so match against known parts
      const n = (m.name || m.parent?.name || '').replace(/[._]/g, '');
      const part = PARTS.find((p) => n.startsWith(p));
      if (!part) return;
      const mat = n.slice(part.length);
      const node = { part, mat, geo: m.geometry, matrix: m.matrixWorld.clone() };
      if (PRINTED.has(`${part}.${mat}`)) flatten(node);
      c.nodes.push(node);
    });
    return c;
  }

  material(name: string, override?: Partial<Surface>): THREE.Material {
    const key = name + (override ? JSON.stringify({ ...override, uniforms: 0 }) : '');
    let m = this.mats.get(key);
    if (!m) { m = surface({ ...(MATS[name] ?? MATS.chip), ...override }); this.mats.set(key, m); }
    return m;
  }

  instance(override: Record<string, Partial<Surface>> = {}, skip: PartName[] = []): Card {
    const root = new THREE.Group();
    const parts = {} as Record<PartName, THREE.Group>;
    for (const p of PARTS) { parts[p] = new THREE.Group(); parts[p].name = p; root.add(parts[p]); }
    for (const n of this.nodes) {
      if (skip.includes(n.part)) continue;
      const k = `${n.part}.${n.mat}`;
      const m = new THREE.Mesh(n.geo, this.material(n.mat, override[k] ?? override[n.mat]));
      m.applyMatrix4(n.matrix);
      m.name = k;
      parts[n.part].add(m);
    }
    return { root, parts };
  }
}

export interface Card { root: THREE.Group; parts: Record<PartName, THREE.Group> }
