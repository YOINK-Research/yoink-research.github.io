import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

let ltc = false;

/** Neutral softbox. Near-field, so its reflection slides across the metal when anything moves. */
export function softbox(w: number, h: number, power: number): THREE.RectAreaLight {
  if (!ltc) { RectAreaLightUniformsLib.init(); ltc = true; }
  return new THREE.RectAreaLight(new THREE.Color(1, 0.995, 0.985), power, w, h);
}

export function place(l: THREE.Object3D, x: number, y: number, z: number, tx = 0, ty = 0, tz = 0) {
  l.position.set(x, y, z);
  l.lookAt(tx, ty, tz);
}

/** Dim black room with a few cards of light, prefiltered once. Fills what the softboxes miss. */
export function studioEnv(r: THREE.WebGLRenderer, k = 1): THREE.Texture {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0.004, 0.004, 0.004);
  const card = (w: number, h: number, v: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v * 0.985), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  card(9, 1.6, 3.2 * k, 0, 6, -4.5);
  card(1.1, 7, 2.2 * k, -7, 2, 0.5);
  card(1.0, 6, 1.6 * k, 7, 2.6, -2.5);
  card(8, 1.2, 0.55 * k, 0, 1.2, 8);
  card(20, 20, 0.02 * k, 0, 9, 0);
  const g = new THREE.PMREMGenerator(r);
  const t = g.fromScene(s, 0.012, 0.1, 40).texture;
  g.dispose();
  return t;
}
