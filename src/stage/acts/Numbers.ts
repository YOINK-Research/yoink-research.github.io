import * as THREE from 'three';
import { GLSL } from 'virtual:design';
import type { Act } from './Act';
import type { Frame, Stage } from '../Stage';
import { WORDS, glyphShapes } from '../type';
import { clamp, easeIn, easeOut, inv, lerp, smooth, span, track, type Key } from '../util';

const S = 10; // cap height
const DEPTH = 34;
const FOV = 42;
/** word, index of the glyph whose counter the camera flies through */
const SET: [string, number][] = [['n256', 2], ['n64', 0], ['n2048', 2], ['n1024', 2]];

export const NUMBERS = { freeze: 0.94, cut: 0.975, each: 0.235 };

/** Scene 04. Four extrusions, one flight line. */
export class Numbers implements Act {
  ready = false;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(FOV, 1, 0.05, 900);
  private clear = new THREE.Color(0, 0, 0);
  private u = { uCam: { value: new THREE.Vector3() }, uReach: { value: 1 } };
  /** per number: centre, half width, counter centre, front z */
  private n: { cx: number; cy: number; w: number; hx: number; hy: number; z: number }[] = [];
  private frozen: { mx: number; my: number } | null = null;

  async load(_stage: Stage) {
    const face = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vW; uniform vec3 uCam; uniform float uReach;
        void main(){ float d = uCam.z - vW.z; float f = exp(-pow(max(d, 0.) / (92. * uReach), 2.2)); vec3 c = ${GLSL.white} * 1.09; gl_FragColor = vec4(c * f, 1.); }`,
    });
    const wall = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vW, vN; uniform vec3 uCam; uniform float uReach;
        float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
        void main(){
          vec3 n = normalize(vN); vec3 v = normalize(uCam - vW); vec3 r = reflect(-v, n);
          // die lines: extruded aluminium is scored along its length, never across
          float around = dot(vW.xy, vec2(-n.y, n.x)); float die = n1(around * 9.) * .5 + n1(around * 31.) * .3 + n1(around * 97.) * .2;
          // a rack of softboxes every few metres overhead
          float ph = vW.z + r.z * 5.5; float rack = smoothstep(.32, .5, abs(fract(ph / 15.) - .5) * 2. - .28);
          float up = smoothstep(-.35, .95, r.y); float side = pow(1. - abs(r.y), 3.);
          float spec = rack * (.12 + 1.5 * up * up) + .16 * side; float fres = .25 + .75 * pow(1. - max(dot(v, n), 0.), 2.4);
          vec3 c = vec3(.60, .60, .595) * spec * fres * (.55 + .75 * die) + .010;
          float d = uCam.z - vW.z; c *= exp(-pow(max(d, 0.) / (80. * uReach), 2.)); gl_FragColor = vec4(c, 1.);
        }`,
    });
    let ax = 0;
    let ay = 0;
    let z = 0;
    for (const [id, gi] of SET) {
      const w = WORDS[id];
      const cx = (w.x0 + w.x1) / 2;
      const cy = 0.5;
      const group = new THREE.Group();
      for (const g of w.g) {
        const geo = new THREE.ExtrudeGeometry(glyphShapes(g.d), { depth: DEPTH / S, bevelEnabled: true, bevelSize: 0.006, bevelOffset: -0.006, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 18 });
        const m = new THREE.Mesh(geo, [face, wall]);
        m.frustumCulled = false;
        group.add(m);
      }
      const hole = glyphShapes(w.g[gi].d)[0].holes[0].getPoints(20);
      const bb = new THREE.Box2().setFromPoints(hole);
      const c = bb.getCenter(new THREE.Vector2());
      group.scale.set(S, S, S);
      group.position.set(ax - cx * S, ay - cy * S, z - DEPTH);
      this.scene.add(group);
      this.n.push({ cx: ax, cy: ay, w: (w.x1 - w.x0) * S, hx: ax + (c.x - cx) * S, hy: ay + (c.y - cy) * S, z });
      ax = this.n[this.n.length - 1].hx;
      ay = this.n[this.n.length - 1].hy;
      z -= DEPTH + 96;
    }
    this.ready = true;
  }

  update(f: Frame, stage: Stage) {
    const { aspect, portrait } = f;
    const E = NUMBERS.each;
    const frozen = f.p >= NUMBERS.freeze;
    const p = Math.min(f.p, NUMBERS.freeze);
    if (!frozen) this.frozen = null;
    else this.frozen ??= { mx: f.mx, my: f.my };
    const mx = this.frozen?.mx ?? f.mx;
    const my = this.frozen?.my ?? f.my;

    const T = Math.tan((FOV * Math.PI) / 360);
    const across = portrait ? 1 : aspect;
    this.u.uReach.value = clamp(1.6 / across, 1, 2.2); // narrow windows watch from further away
    const keyZ: Key<number>[] = [[0, this.n[0].z + 175]];
    const kx: Key<number>[] = [[0, this.n[0].cx]];
    const ky: Key<number>[] = [[0, this.n[0].cy]];
    // short or very wide windows: smaller and higher, the unit line needs the floor
    const flat = portrait ? 0 : clamp((aspect - 1.7) / 0.6);
    const tight = portrait ? 0 : Math.max(0.55 * clamp((560 - f.h) / 170), 0.22 * flat);
    const lift = portrait ? 0.07 : 0.11 * flat;
    this.n.forEach((n, i) => {
      const D = Math.max(n.w / 0.98 / (2 * T * across), (S * (1.5 + tight)) / (2 * T * (portrait ? aspect : 1)));
      const t = i * E;
      keyZ.push([t + E * 0.34, n.z + D * 1.1, (u) => easeOut(u, 2.6)]);
      keyZ.push([t + E * 0.62, n.z + D * 0.86, (u) => u]);
      keyZ.push([t + E, i === 3 ? n.z - DEPTH * 0.58 : n.z - DEPTH - 2, (u) => lerp(u * 0.18, 1, easeIn(u, 2.5)) ]);
      kx.push([t + E * 0.4, n.cx], [t + E * 0.86, n.hx, smooth]);
      ky.push([t + E * 0.4, n.cy - S * lift], [t + E * 0.86, n.hy, smooth]);
    });
    const z = track<number>(keyZ, p);
    const x = track<number>(kx, p);
    const y = track<number>(ky, p);
    // parallax shrinks inside a tunnel so the hand never clips the wall
    const i = Math.min(3, Math.floor(p / E));
    const near = clamp((z - this.n[i].z) / 22);
    this.cam.position.set(x + mx * 1.6 * near, y + my * 1.0 * near, z);
    this.cam.rotation.set(-my * 0.012 * near, mx * 0.018 * near, portrait ? Math.PI / 2 : 0);
    this.cam.fov = FOV;
    this.cam.aspect = aspect;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.u.uCam.value.copy(this.cam.position);

    const L = stage.look;
    L.exposure = 1;
    L.tone = 0.0;
    L.contrast = 1;
    L.vignette = 0.12;
    L.bloom = 0.016;
    L.grain = frozen ? 0 : 0.026;
    L.zoom = frozen ? 0 : Math.min(0.12, Math.abs(f.vel) * 0.28);
    // it stops dead, goes dark, and the next act cuts to paper
    L.black = f.p < 0.004 || f.p > NUMBERS.cut ? 1 : 0;
  }

  /** Which unit line is up, and how firmly. */
  static caption(p: number): { i: number; on: boolean } {
    const E = NUMBERS.each;
    const i = Math.min(3, Math.floor(p / E));
    const u = p / E - i;
    return { i, on: u > 0.16 && u < 0.78 };
  }

  render(stage: Stage) {
    stage.begin(this.clear);
    stage.draw(this.scene, this.cam);
  }
}
