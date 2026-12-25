import * as THREE from 'three';
import type { Act } from './Act';
import type { Frame, Stage } from '../Stage';
import { fontsReady } from '../card/marks';
import { clamp, lerp, smooth, span } from '../util';

export interface ReceiptData {
  status: 'placeholder' | 'original';
  image: string | null;
  aspect: number;
  alt: string;
  figure: string;
  caption: string[];
  credit: string;
  placeholder: { title: string; known: [string, string][]; missing: string[]; missingLabel: string; note: string[] };
}

export const PAPER = new THREE.Color(0xf2f0eb);
/** Section length in viewport heights and the beats inside it. */
export const LEDGER = { vh: 4.6, hold: 1.25, arrive: 2.35, leave: 3.45 };

/** The sheet as printed while there is no original. States what is known and leaves the rest blank. */
function placeholderSheet(d: ReceiptData): HTMLCanvasElement {
  const W = 1024;
  const H = Math.round(W / d.aspect);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const P = d.placeholder;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#101010';
  g.strokeStyle = '#101010';
  g.textBaseline = 'alphabetic';
  const L = 92;
  const Rr = W - 92;
  const mono = (px: number) => { g.font = `400 ${px}px "YR Mono"`; };
  const ls = (v: number) => { (g as unknown as { letterSpacing: string }).letterSpacing = `${v}px`; };
  g.font = '1000 92px "YR Display"';
  ls(-3);
  const words = P.title.split(' ');
  g.fillText(words.slice(0, 2).join(' '), L - 4, 190);
  g.fillText(words.slice(2).join(' '), L - 4, 276);
  ls(0);
  let y = 392;
  const rule = (yy: number, w = 2) => { g.lineWidth = w; g.beginPath(); g.moveTo(L, yy); g.lineTo(Rr, yy); g.stroke(); };
  rule(y - 44, 5);
  mono(27);
  for (const [k, v] of P.known) { g.fillText(k, L, y); g.fillText(v, L + 330, y); rule(y + 21); y += 62; }
  for (const k of P.missing) {
    g.fillStyle = '#101010';
    g.fillText(k, L, y);
    // an empty field, drawn as empty
    g.save();
    g.beginPath(); g.rect(L + 330, y - 28, Rr - L - 330, 40); g.clip();
    g.lineWidth = 1.2;
    g.strokeStyle = 'rgba(16,16,16,.5)';
    for (let x = L + 280; x < Rr + 60; x += 13) { g.beginPath(); g.moveTo(x, y + 14); g.lineTo(x + 44, y - 30); g.stroke(); }
    g.restore();
    const w = g.measureText(P.missingLabel).width;
    g.fillStyle = '#fff';
    g.fillRect(L + 330, y - 28, w + 22, 42);
    g.fillStyle = '#101010';
    g.fillText(P.missingLabel, L + 330, y);
    g.strokeStyle = '#101010';
    rule(y + 21);
    y += 62;
  }
  rule(y - 41, 5);
  mono(21);
  P.note.forEach((s, i) => g.fillText(s, L, H - 172 + i * 34));
  // registration marks, for whoever aligns the real scan here
  for (const [cx, cy] of [[46, 46], [W - 46, 46], [46, H - 46], [W - 46, H - 46]]) {
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(cx - 18, cy); g.lineTo(cx + 18, cy); g.moveTo(cx, cy - 18); g.lineTo(cx, cy + 18); g.stroke();
    g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.stroke();
  }
  return c;
}

/** Scene 04, after the cut. Paper, price, and one document on a wall. */
export class Ledger implements Act {
  ready = false;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
  sheet!: THREE.Mesh;
  private shadow!: THREE.Mesh;
  private asp = 0.707;
  private u: Record<string, THREE.IUniform>;
  private su: Record<string, THREE.IUniform>;
  /** css px rect of the sheet, for the caption beside it */
  rect = { x: 0, y: 0, w: 0, h: 0 };

  constructor(private data: Promise<ReceiptData>, private paper: Promise<THREE.Texture>) {
    this.u = { tP: { value: null }, tS: { value: null }, uL: { value: new THREE.Vector3() }, uSeed: { value: 0 } };
    this.su = { uB: { value: new THREE.Vector2() }, uL: this.u.uL, uR: { value: 1 } };
  }

  async load(_stage: Stage) {
    const [d, p] = await Promise.all([this.data, this.paper, fontsReady()]);
    p.anisotropy = 8;
    this.u.tP.value = p;
    let print: THREE.Texture;
    if (d.image) {
      print = await new THREE.TextureLoader().loadAsync(new URL(d.image, document.baseURI).href);
      const im = print.image as HTMLImageElement;
      this.asp = im.width / im.height; // whatever shape the original has
    } else {
      print = new THREE.CanvasTexture(placeholderSheet(d));
      this.asp = d.aspect;
    }
    print.colorSpace = THREE.SRGBColorSpace;
    print.anisotropy = 8;
    this.u.tS.value = print;
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tP, tS; uniform vec3 uL;
        float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main(){
          vec3 k = texture2D(tP, vUv).rgb; vec2 g = (k.rg - .5) * 2.; vec3 n = normalize(vec3(-g.x, g.y, 1.));
          // print follows the paper, then the scanner adds its own opinion
          float row = floor(vUv.y * 1500.); vec2 q = vUv + g * .0022 + vec2((hash(vec2(row, 3.)) - .5) * .0005, 0.);
          vec3 ink = vec3(dot(texture2D(tS, q).rgb, vec3(.3, .59, .11))); // app screenshots arrive in colour; archives do not float worn = smoothstep(.55, .9, 1. - k.b); ink = mix(ink, vec3(1.), worn * .75);
          float mott = hash(floor(vUv * vec2(1500., 2100.))); ink = mix(ink, vec3(1.), step(.982, mott) * .5 * (1. - ink.r));
          vec3 l = normalize(uL); float d = max(dot(n, l), 0.) / l.z; float sh = clamp(.2 + .8 * d, 0., 1.09);
          vec3 base = vec3(.90, .893, .870); vec3 c = base * mix(vec3(.028), vec3(1.), ink) * sh * mix(.86, 1., k.b);
          c += (hash(gl_FragCoord.xy + row) - .5) * .018 + (hash(vec2(floor(vUv.x * 900.), 1.)) - .5) * .008;
          float e = min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y)); float aa = fwidth(e); gl_FragColor = vec4(c, smoothstep(0., aa * 1.2, e));
        }`,
    }));
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: this.su, transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vP; uniform vec2 uB; void main(){ vP = position.xy * uB * 2.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vP; uniform vec2 uB; uniform float uR; uniform vec3 uL;
        float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
        void main(){ vec2 h = uB / 1.6; vec2 o = -normalize(uL).xy * uR * .8; float a = .30 * (1. - smoothstep(-uR * .25, uR * .7, box(vP - o * .35, h))) + .20 * (1. - smoothstep(-uR, uR * 2.6, box(vP - o, h))); gl_FragColor = vec4(.03, .028, .024, a); }`,
    }));
    this.shadow.position.z = -1;
    this.sheet.rotation.z = this.shadow.rotation.z = -0.0085;
    this.scene.add(this.shadow, this.sheet);
    this.ready = true;
  }

  update(f: Frame, stage: Stage) {
    const s = f.p * LEDGER.vh; // position in viewport heights
    const { w, h, portrait } = f;
    this.cam.left = 0; this.cam.right = w; this.cam.top = 0; this.cam.bottom = -h;
    this.cam.updateProjectionMatrix();
    const asp = this.asp;
    const H = portrait ? Math.min(h * 0.6, (w * 0.8) / asp) : Math.min(h * 0.82, (w * 0.44) / asp);
    const W = H * asp;
    let y = 0;
    if (s < LEDGER.arrive) y = (LEDGER.arrive - s) * h;
    else if (s > LEDGER.leave) y = -(s - LEDGER.leave) * h;
    const cx = portrait ? w * 0.5 : w * 0.36;
    const cy = (portrait ? h * 0.42 : h * 0.5) + y;
    this.sheet.position.set(cx, -cy, 0);
    this.sheet.scale.set(W, H, 1);
    this.shadow.position.set(cx, -cy, -1);
    this.shadow.scale.set(W * 1.6, H * 1.6, 1);
    this.su.uB.value.set(W * 0.8, H * 0.8);
    this.su.uR.value = H * 0.028;
    // raking light: conservators examine paper this way
    this.u.uL.value.set(-0.62 + f.mx * 0.9, 0.5 + f.my * 0.55, 0.78);
    this.sheet.visible = this.shadow.visible = cy - H < h && cy + H > 0;
    this.rect = { x: cx - W / 2, y: cy - H / 2, w: W, h: H };

    const L = stage.look;
    L.tone = 0; L.contrast = 1; L.vignette = 0; L.bloom = 0; L.grain = 0.012; L.exposure = 1;
  }

  render(stage: Stage) {
    stage.begin(PAPER);
    stage.draw(this.scene, this.cam);
  }
}
