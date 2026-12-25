import * as THREE from 'three';
import { cardUniforms } from './surface';

export const STICKER = { x: 0.62, z: 0, w: 0.62, h: 0.34, y: -0.0526 };
const R = 0.026;

/** Paper label that peels. The peeled strip rolls off a small cylinder that travels with the peel front. */
export class Sticker {
  mesh: THREE.Mesh;
  u = { uFront: { value: -1 }, uDir: { value: new THREE.Vector2(-1, 0) }, uCorner: { value: new THREE.Vector2() }, uFace: { value: null as THREE.Texture | null }, uFree: { value: 0 } };
  /** length of the peel along the current direction */
  span = 1;
  private free = new THREE.Vector3();

  constructor(face: THREE.Texture) {
    const g = new THREE.PlaneGeometry(STICKER.w, STICKER.h, 110, 60);
    this.u.uFace.value = face;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide, color: 0xffffff });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, { uWear: cardUniforms.uWear });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uFront; uniform vec2 uDir, uCorner; varying vec2 vS; varying float vLift;
          vec3 roll(vec2 p, out vec3 n){ float s = dot(p - uCorner, uDir); float a = uFront - s; if (a <= 0.) { n = vec3(0., 0., 1.); vLift = 0.; return vec3(p, 0.); }
            float r = ${R.toFixed(4)} * (1. + .7 * smoothstep(0., .5, uFront)); float th = min(a / r, 3.14159); float al = uFront - r * sin(th) + max(a - 3.14159 * r, 0.); float z = r * (1. - cos(th)) + max(a - 3.14159 * r, 0.) * .10; vLift = min(a / r, 1.);
            n = normalize(vec3(uDir * sin(th), cos(th))); return vec3(p + uDir * (al - s), z); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 pn; vec3 rolled = roll(position.xy, pn); vec3 objectNormal = pn;')
        .replace('#include <begin_vertex>', 'vS = uv; vec3 transformed = rolled;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vS; varying float vLift; uniform sampler2D uFace, uWear;')
        .replace('#include <color_fragment>', `
          vec4 q = texture2D(uWear, vS * vec2(1.3, .8)); vec4 q2 = texture2D(uWear, vS * vec2(5., 3.));
          vec2 e = min(vS, 1. - vS) * vec2(${STICKER.w.toFixed(3)}, ${STICKER.h.toFixed(3)}); float ed = min(e.x, e.y);
          // worn outline, one corner already lost to a thumbnail
          float bite = length((vS - vec2(.0, 1.)) * vec2(1.8, 1.)); if (ed < .0016 + .004 * q2.g * q.g || bite < .045 + .02 * q2.g) discard;
          vec3 face = texture2D(uFace, vS).rgb; vec3 back = vec3(.50, .495, .48) * (.72 + .4 * q2.g) ;
          diffuseColor.rgb = gl_FrontFacing ? face * (.92 + .12 * q.g) : back;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gl_FrontFacing ? .58 + .2 * q.g : .34 + .3 * q2.g;');
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    // plane x -> card x, plane y -> card z, facing out of the back
    const b = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    this.mesh.quaternion.setFromRotationMatrix(b);
    this.home();
    this.direction(-0.94, 0.34);
  }

  private home() { this.mesh.position.set(STICKER.x, STICKER.y, STICKER.z); }

  /** Sets the pull direction (sticker plane, unit). The peel starts at the corner farthest behind it. */
  direction(dx: number, dy: number) {
    const l = Math.hypot(dx, dy) || 1;
    const x = dx / l;
    const y = dy / l;
    this.u.uDir.value.set(x, y);
    this.u.uCorner.value.set(-Math.sign(x || 1) * STICKER.w / 2, -Math.sign(y || 1) * STICKER.h / 2);
    this.span = Math.abs(x) * STICKER.w + Math.abs(y) * STICKER.h;
  }

  /** k: 0 stuck, 1 off. After that `t` seconds of free flight. */
  set(k: number, t = 0) {
    this.home();
    const front = k * (this.span + Math.PI * R * 1.2);
    this.u.uFront.value = k <= 0 ? -1 : front;
    this.mesh.visible = true;
    this.mesh.rotation.set(0, 0, 0);
    const b = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    this.mesh.quaternion.setFromRotationMatrix(b);
    if (t > 0) {
      const d = this.u.uDir.value;
      this.free.set(d.x * (0.9 * t + 1.2 * t * t), -(0.35 * t + 2.2 * t * t), d.y * 0.6 * t - 2.6 * t * t);
      this.mesh.position.add(this.free);
      this.mesh.rotateX(-1.4 * t); this.mesh.rotateY(2.1 * t); this.mesh.rotateZ(-0.9 * t);
      this.mesh.visible = t < 0.9;
    }
  }

  /** Peel fraction that puts the lifted corner under a pointer `s` units along the pull direction. */
  follow(s: number) { return (s + Math.PI * R) / 2 / (this.span + Math.PI * R * 1.2); }
}
