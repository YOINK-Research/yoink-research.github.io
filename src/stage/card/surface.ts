import * as THREE from 'three';
import { rng } from '../util';

/** Tiling wear map drawn once at start-up. R scratches, G handling smudges, B blast grain, A brushing. */
export function wearTexture(size = 1024): THREE.DataTexture {
  const r = rng(200);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  const wrapStroke = (draw: () => void, x: number, y: number, m: number) => {
    for (const ox of [0, -size, size]) for (const oy of [0, -size, size]) {
      if (x + ox < -m || x + ox > size + m || y + oy < -m || y + oy > size + m) continue;
      g.save(); g.translate(ox, oy); draw(); g.restore();
    }
  };
  const k = size / 1024;
  for (let i = 0; i < 620; i++) {
    const x = r() * size;
    const y = r() * size;
    const long = r() < 0.12;
    const a = (r() < 0.6 ? (r() - 0.5) * 0.7 : r() * Math.PI) + (r() < 0.5 ? 0 : Math.PI);
    const L = (long ? 120 + r() * 300 : 10 + r() * 60) * k;
    const bend = (r() - 0.5) * L * 0.22;
    const v = long ? 120 + r() * 130 : 40 + r() * 130;
    const w = (long ? 0.6 + r() * 1.1 : 0.5 + r() * 0.6) * k;
    wrapStroke(() => {
      g.strokeStyle = `rgba(${v},0,0,1)`;
      g.globalCompositeOperation = 'lighten';
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * L * 0.5 - Math.sin(a) * bend, y + Math.sin(a) * L * 0.5 + Math.cos(a) * bend, x + Math.cos(a) * L, y + Math.sin(a) * L);
      g.stroke();
    }, x, y, L + 8);
  }
  const px = g.getImageData(0, 0, size, size).data;
  // tiling value noise
  const grid = (n: number) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return (x: number, y: number) => {
    const fx = x * n, fy = y * n; const x0 = Math.floor(fx), y0 = Math.floor(fy); let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const q = (i: number, j: number) => a[((j % n + n) % n) * n + ((i % n + n) % n)];
    return (q(x0, y0) * (1 - u) + q(x0 + 1, y0) * u) * (1 - v) + (q(x0, y0 + 1) * (1 - u) + q(x0 + 1, y0 + 1) * u) * v; }; };
  const n1 = grid(5), n2 = grid(13), n3 = grid(37), n4 = grid(97), n5 = grid(3), n6 = grid(160);
  const rows = new Float32Array(size);
  for (let i = 0; i < size; i++) rows[i] = r();
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const u = x / size, v = y / size;
    // a cloth moves in arcs: stretch the noise along one sheared axis, then break it with grain
    const a = u + v, b = v * 4 - u;
    const s = n1(a, b) * 0.3 + n2(a, b * 2) * 0.27 + n3(a, b * 2) * 0.2 + n4(u, v) * 0.13 + n6(u, v) * 0.1 + (n5(u, v) - 0.5) * 0.12;
    out[i] = px[i];
    out[i + 1] = 255 * Math.min(1, Math.max(0, (s - 0.5) * 2.1 + 0.5));
    out[i + 2] = r() * 255;
    out[i + 3] = 255 * (rows[y] * 0.6 + rows[(y * 7 + 3) % size] * 0.25 * n3(u * 0.25, v) + 0.15 * r());
  }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export interface Surface {
  color: [number, number, number];
  metal: number;
  rough: number;
  /** scratch visibility */
  scratch?: number;
  /** smudge influence on roughness */
  smudge?: number;
  /** blast grain */
  grain?: number;
  /** brushed lines along x */
  brush?: number;
  /** colour that shows where edges have worn through, and how much */
  wear?: [number, number, number, number];
  /** tiles per world unit */
  scale?: number;
  /** strength of baked occlusion */
  ao?: number;
  /** settled dust on upward faces */
  dust?: number;
  /** extra fragment code: may modify diffuseColor, roughnessFactor, metalnessFactor */
  extra?: string;
  uniforms?: Record<string, THREE.IUniform>;
  defs?: string;
}

/** Shared uniforms: one place to dim, dissolve or dust the whole card. */
export const cardUniforms = { uWear: { value: null as THREE.Texture | null }, uDust: { value: 1 }, uGlobal: { value: 1 } };

/** Physically based metal, mask driven by the baked vertex channel (AO, edge, id). */
export function surface(s: Surface): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...s.color, THREE.LinearSRGBColorSpace), metalness: s.metal, roughness: s.rough, vertexColors: true });
  const f = (v: number) => v.toFixed(4);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cardUniforms, s.uniforms ?? {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj, vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj, vObjN; uniform sampler2D uWear; uniform float uDust, uGlobal;\n${s.defs ?? ''}
        float baked_ao = 1.; float edge_ = 0.;`)
      .replace('#include <color_fragment>', `
        vec3 mk = vColor.rgb; edge_ = mk.g; baked_ao = mix(1., mk.r, ${f(s.ao ?? 1)});
        vec3 an = abs(vObjN); vec2 suv = an.y > .6 ? vObj.xz : an.z > .6 ? vObj.xy : vObj.zy; suv = suv * ${f(s.scale ?? 1.1)} + mk.b * 7.3;
        vec4 wr = texture2D(uWear, suv); vec4 wr2 = texture2D(uWear, suv * 3.7 + .37);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness;
        float scr = max(wr.r, wr2.r * .55);
        roughnessFactor += (wr.g - .5) * ${f(s.smudge ?? 0.12)} + (wr2.b - .5) * ${f(s.grain ?? 0.05)} + (texture2D(uWear, vec2(suv.x * .05, suv.y * 2.6)).a - .4) * ${f(s.brush ?? 0)};
        roughnessFactor = mix(roughnessFactor, .24, scr * ${f(s.scratch ?? 0.4)});`)
      .replace('#include <metalnessmap_fragment>', `
        float metalnessFactor = metalness;
        ${s.wear ? `{ float w = edge_ * smoothstep(.34, .78, wr2.g * .75 + wr.g * .45) * ${f(s.wear[3])}; w = max(w, smoothstep(.45, .8, wr.r) * ${f(s.wear[3] * 0.8)}); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${s.wear.slice(0, 3).map(f).join()}), w); metalnessFactor = mix(metalnessFactor, 1., w); roughnessFactor = mix(roughnessFactor, .32, w); }` : ''}
        ${s.dust ? `{ float d = smoothstep(.2, 1., vObjN.y) * ${f(s.dust)} * uDust * smoothstep(.25, .95, wr.g * .7 + wr2.g * .5); d += (1. - mk.r) * ${f(s.dust * 0.5)} * uDust; d = clamp(d, 0., .85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .188, .183), d); metalnessFactor *= 1. - d; roughnessFactor = mix(roughnessFactor, .95, d); }` : ''}
        ${s.extra ?? ''}
        roughnessFactor = clamp(roughnessFactor, .07, 1.);`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= baked_ao; reflectedLight.indirectSpecular *= baked_ao * baked_ao;
        reflectedLight.directSpecular *= mix(.0, 1., smoothstep(.02, .85, baked_ao)); reflectedLight.directDiffuse *= mix(.12, 1., baked_ao);`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= uGlobal;');
  };
  m.customProgramCacheKey = () => JSON.stringify({ ...s, uniforms: Object.keys(s.uniforms ?? {}) });
  return m;
}
