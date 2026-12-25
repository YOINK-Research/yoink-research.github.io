import * as THREE from 'three';
import type { Act } from './Act';
import type { Frame, Stage } from '../Stage';
import type { Card, CardModel } from '../card/Card';
import { place, softbox, studioEnv } from '../card/studio';
import { cardUniforms } from '../card/surface';
import { clamp, easeIn, lerp, smooth, span } from '../util';

/** Scene 01. State comes from the hold, not from scroll. */
export interface HoldState {
  /** 0..1 stored tension */
  h: number;
  /** seconds since the snap, negative while the card is still here */
  t: number;
  /** 0..1 lights coming up */
  on: number;
}

/** Where static friction gives way for an instant: [tension, distance]. */
const SLIPS: [number, number][] = [[0.16, 0.012], [0.31, 0.016], [0.45, 0.014], [0.57, 0.022], [0.68, 0.018], [0.77, 0.026], [0.85, 0.02], [0.91, 0.03], [0.96, 0.034]];

export class Acquisition implements Act {
  ready = false;
  state: HoldState = { h: 0, t: -1, on: 1 };
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  card!: Card;
  pivot = new THREE.Group();
  /** screen position (css px) of the point the line is hooked to */
  hook = new THREE.Vector3();
  private key = softbox(3.4, 0.55, 11);
  private rim = softbox(0.5, 2.4, 9);
  private low = softbox(4.6, 0.7, 2.4);
  private edge = softbox(4.8, 0.45, 3);
  private floor!: THREE.Mesh;
  private fu = { uCard: { value: new THREE.Vector4(0, 0, 0, 0) }, uLift: { value: 0 }, uGone: { value: 0 }, uPool: { value: new THREE.Vector3(0, 0, 1) }, uWear: { value: null as THREE.Texture | null }, uYaw: { value: 0 } };
  private clear = new THREE.Color(0, 0, 0);

  constructor(private model: Promise<CardModel>) {}

  async load(stage: Stage) {
    const m = await this.model;
    this.card = m.instance();
    this.pivot.add(this.card.root);
    this.scene.add(this.pivot, this.key, this.rim, this.low);
    if (stage.tier.areaLights > 2) this.scene.add(this.edge);
    this.scene.environment = studioEnv(stage.renderer, 0.5);
    this.scene.environmentIntensity = 0.55;
    this.fu.uWear.value = cardUniforms.uWear.value;
    const fm = new THREE.ShaderMaterial({
      uniforms: this.fu,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform vec4 uCard; uniform float uLift, uGone; uniform vec3 uPool; uniform sampler2D uWear; uniform float uYaw;
        float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
        void main(){
          vec2 p = vW.xz; float c = cos(uCard.z), s = sin(uCard.z);
          vec2 q = p - uCard.xy; q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          float d = box(q, vec2(1.31, .49));
          float r = .05 + uLift * .5; float sh = mix(1., smoothstep(-r * .4, r * 2.6 + .16, d), uCard.w);
          sh *= mix(1., smoothstep(-.1, .9, box(q - vec2(-.05, .16), vec2(1.2, .4))), .55 * uCard.w);
          float l = length((p - uPool.xy) * vec2(.52, .92)); float pool = exp(-pow(l, 1.7) * 1.15) * uPool.z;
          vec4 w = texture2D(uWear, p * .31 + .2), w2 = texture2D(uWear, p * 2.13), w3 = texture2D(uWear, p.yx * 1.31 + .6);
          // paper tooth, and dust everywhere except where the card has been sitting
          float c0 = cos(uYaw), s0 = sin(uYaw); vec2 q0 = vec2(c0 * p.x - s0 * p.y, s0 * p.x + c0 * p.y);
          float d0 = box(q0, vec2(1.318, .492)); float edge = smoothstep(-.003, .012, d0 + (w2.b - .5) * .016);
          float speck = smoothstep(.93, .995, w2.b) * .5 + smoothstep(.965, 1., w3.b);
          float alb = .0135 + .005 * w2.b; alb += edge * uGone * (.0085 + .011 * w.g * w3.g + .05 * speck * (.4 + w.g)); alb += smoothstep(.55, 1., w3.r) * .006;
          gl_FragColor = vec4(vec3(1., .995, .985) * alb * pool * sh * 7., 1.);
        }`,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), fm);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.06;
    this.scene.add(this.floor);
    this.ready = true;
  }

  update(f: Frame, stage: Stage) {
    const { h, t, on } = this.state;
    const { aspect, portrait, time } = f;
    const gone = t >= 0;
    const yaw0 = portrait ? 1.12 : 0.3;

    // --- card ------------------------------------------------------------------------------------
    let x = 0.016 * h;
    for (const [at, d] of SLIPS) if (h > at) { const u = clamp((h - at) / 0.05); x += d * (1 - Math.exp(-6 * u) * Math.cos(14 * u)); }
    const buzz = h * h * h;
    let y = 0.006 * h;
    let z = 0;
    let rz = 0.03 * easeIn(h, 2);
    let rx = 0;
    let ry = -0.012 * h;
    x += Math.sin(time * 143) * 0.0022 * buzz;
    z += Math.sin(time * 171 + 1) * 0.0016 * buzz;
    ry += Math.sin(time * 119) * 0.0022 * buzz;
    let vel = 0;
    if (gone) {
      const a = 300;
      x += 0.5 * a * t * t;
      vel = a * t;
      y += 16 * t * t + 2.2 * t;
      z += 20 * t * t;
      rz += 5.5 * t;
      rx += 9 * t * t;
      ry -= 3.2 * t;
    }
    const visible = !gone || t < 0.26;
    this.pivot.visible = visible;
    const c = Math.cos(yaw0);
    const s = Math.sin(yaw0);
    // travel along the card's own long axis
    this.pivot.position.set(x * c + z * s, y + (rz > 0 ? Math.sin(rz) * 1.2 : 0), -x * s + z * c);
    this.pivot.rotation.set(rx, yaw0 + ry, rz, 'YXZ');
    this.fu.uCard.value.set(this.pivot.position.x, this.pivot.position.z, yaw0 + ry, visible ? 1 - clamp(y * 1.6) : 0);
    this.fu.uLift.value = clamp(y * 1.5 + rz * 0.6);
    this.fu.uGone.value = 1;
    this.fu.uYaw.value = yaw0;

    // --- light: a lamp on an arm. It gets knocked and keeps swinging. ------------------------------
    const swing = gone ? Math.exp(-1.15 * t) * Math.sin(t * 6.4) : Math.sin(time * 131) * 0.006 * buzz;
    const mx = f.mx;
    const my = f.my;
    place(this.key, 0.5 + mx * 1.1 + swing * 1.5, 2.15 - Math.abs(swing) * 0.15 + my * 0.2, -2.0 - my * 0.3, 0.1 + swing * 0.5, 0.1, 0.05);
    place(this.rim, -2.9 + mx * 0.35, 0.95 + my * 0.25, -0.4, 0, 0.1, 0);
    place(this.low, 0.9 + mx * 1.1, -1.5, 2.3, 0.1, 0.16, 0);
    place(this.edge, 0.2 + mx * 0.8 + swing, 2.7, 2.0 + my * 0.3, 0, 0.2, 0.2);
    const lamp = on * (1 - 0.1 * h);
    this.key.intensity = 4.2 * lamp;
    this.rim.intensity = 7 * lamp;
    this.low.intensity = 1.7 * lamp * (0.9 + 0.3 * my);
    this.edge.intensity = 8 * lamp;
    this.scene.environmentIntensity = 0.42 * lamp;
    this.scene.environmentRotation.set(my * 0.12, mx * 0.35, 0);
    this.fu.uPool.value.set(0.12 + mx * 0.3 + swing * 0.9, -0.1 - my * 0.12, lamp);

    // --- camera ------------------------------------------------------------------------------------
    const fit = portrait ? 1 : clamp(1.62 / aspect, 0.86, 1.6);
    const D = (portrait ? 8.0 : 5.35) * fit * lerp(1, 0.955, smooth(h));
    const el = portrait ? 0.86 : 0.62;
    const kick = gone ? Math.exp(-6.5 * t) * Math.sin(t * 27) : 0;
    const pull = gone ? (1 - Math.exp(-18 * t)) * Math.exp(-3.2 * t) : 0;
    const shake = Math.sin(time * 97) * 0.0016 * buzz;
    this.cam.fov = lerp(26, 24.4, smooth(h));
    this.cam.aspect = aspect;
    const az = 0.0 + f.mx * 0.035;
    this.cam.position.set(Math.sin(az) * Math.cos(el) * D, Math.sin(el) * D + f.my * 0.06, Math.cos(az) * Math.cos(el) * D);
    this.cam.up.set(0, 1, 0);
    const ty = portrait ? 0.02 : -0.06;
    this.cam.lookAt((portrait ? 0 : 0.02) + shake, ty, portrait ? 0.1 : 0.06);
    if (portrait) this.cam.rotateX(kick * 0.02 + pull * 0.05); else this.cam.rotateY(-kick * 0.018 - pull * 0.05);
    this.cam.rotateZ(-kick * 0.012 - pull * 0.012 + shake);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();

    // --- hook point for the line, in css pixels ------------------------------------------------------
    this.pivot.updateMatrixWorld(true);
    this.hook.set(1.315, 0.335, 0).applyMatrix4(this.pivot.matrixWorld).project(this.cam);
    this.hook.set((this.hook.x * 0.5 + 0.5) * f.w, (0.5 - this.hook.y * 0.5) * f.h, this.hook.z);

    const L = stage.look;
    L.exposure = 1.0;
    L.contrast = 1.1;
    L.vignette = 0.3;
    L.grain = 0.03;
    L.bloom = 0.05;
    if (gone && t < 0.3) {
      const shutter = (vel * 0.0095) / (D * 0.92 * (portrait ? 1 : aspect * 0.46));
      const b = Math.min(0.2, shutter * 0.55);
      if (portrait) { L.blurX = b * 0.3; L.blurY = b; } else { L.blurX = b; L.blurY = b * 0.32; }
    }
  }

  render(stage: Stage) {
    stage.begin(this.clear);
    stage.draw(this.scene, this.cam);
  }
}
