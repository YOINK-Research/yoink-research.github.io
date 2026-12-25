import { rng } from '../util';

/**
 * Conceptual floorplan of a two-compute-unit accelerator die.
 * Block counts (2 units x [4 SDNN + 4 clusters + shared memory], 2 HBM interfaces, PCIe) follow the
 * public Hot Chips 32 block diagram. Everything else is invented. It is not a die photograph.
 *
 * World: x right, z down, die spans [-50, 50] on both axes, y is height.
 */
export interface Floorplan {
  count: number;
  /** x, z, w, d per block */
  rect: Float32Array;
  /** h, tone, type, seed per block */
  attr: Float32Array;
  /** execution path, x, z pairs */
  path: [number, number][];
}

export const enum T { Logic = 0, Sram = 1, Mac = 2, Phy = 3, Bus = 4, Plate = 5 }

export function buildFloorplan(detail = 1): Floorplan {
  const r = rng(20200818); // date of the Hot Chips 32 disclosure
  const rect: number[] = [];
  const attr: number[] = [];

  const put = (x: number, z: number, w: number, d: number, h: number, tone: number, type: T) => {
    if (w < 0.03 || d < 0.03) return;
    rect.push(x + w / 2, z + d / 2, w, d);
    attr.push(h, Math.min(1, Math.max(0, tone)), type, r());
  };

  /** Slow skyline variation so neighbouring blocks form districts. */
  const field = (x: number, z: number) =>
    0.5 + 0.25 * Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2.1) + 0.25 * Math.sin(z * 0.27 + Math.sin(x * 0.11) * 1.7);

  /** Irregular standard-cell logic: guillotine cuts with streets that narrow with depth. */
  const logic = (x: number, z: number, w: number, d: number, depth: number, min: number, tone = 0.42) => {
    const long = Math.max(w, d);
    if (long < min || (depth > 3 && long < min * 2.1 && r() < 0.3)) {
      const f = field(x, z);
      const tall = r();
      const h = 0.08 + 0.34 * f * r() + (tall > 0.985 ? 0.55 + r() * 0.75 : tall > 0.9 ? 0.4 * r() : 0);
      const v = r();
      put(x, z, w, d, h, tone + (v < 0.07 ? 0.42 : v < 0.3 ? -0.2 : (r() - 0.5) * 0.34), r() < 0.14 ? T.Plate : T.Logic);
      if (detail > 0.6 && w > 0.22 && d > 0.22 && r() < 0.42) {
        const k = 0.34 + r() * 0.3;
        put(x + w * r() * (1 - k), z + d * r() * (1 - k), w * k, d * k, h + 0.04 + r() * 0.12, tone + (r() - 0.35) * 0.55, T.Plate);
      }
      return;
    }
    const gap = depth === 0 ? 0.24 : depth === 1 ? 0.15 : depth === 2 ? 0.085 : 0.036;
    const t = 0.32 + r() * 0.36;
    if (w > d) {
      const c = w * t;
      logic(x, z, c - gap / 2, d, depth + 1, min, tone);
      logic(x + c + gap / 2, z, w - c - gap / 2, d, depth + 1, min, tone);
    } else {
      const c = d * t;
      logic(x, z, w, c - gap / 2, depth + 1, min, tone);
      logic(x, z + c + gap / 2, w, d - c - gap / 2, depth + 1, min, tone);
    }
  };

  /** SRAM macro: bit-cell arrays split by decoders, sense amps along the bottom, an artery every fourth bank. */
  const sram = (x: number, z: number, w: number, d: number, bw: number, bd: number, tone = 0.56) => {
    const nx = Math.max(1, Math.round(w / bw));
    const nz = Math.max(1, Math.round(d / bd));
    const cw = w / nx;
    const cd = d / nz;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const gx = i % 4 === 3 ? 0.16 : 0.05;
        const gz = j % 2 === 1 ? 0.13 : 0.05;
        const X = x + i * cw + gx / 2;
        const Z = z + j * cd + gz / 2;
        const W = cw - gx;
        const D = cd - gz;
        const dec = W * 0.1;
        const amp = D * 0.17;
        const aw = (W - dec) / 2 - 0.012;
        const ad = (D - amp) / 2 - 0.012;
        const v = tone + (r() - 0.5) * 0.16 + (r() < 0.06 ? -0.22 : 0);
        for (let a = 0; a < 2; a++)
          for (let b = 0; b < 2; b++) put(X + a * (aw + dec + 0.024), Z + b * (ad + 0.024), aw, ad, 0.15, v + (r() - 0.5) * 0.06, T.Sram);
        put(X + aw + 0.012, Z, dec, D - amp, 0.24, 0.26 + r() * 0.14, T.Bus);
        const n = Math.max(2, Math.round((W / 0.2) * detail));
        for (let s = 0; s < n; s++) put(X + (W / n) * s, Z + D - amp + 0.012, (W / n) * 0.74, amp - 0.024, 0.16 + r() * 0.16, 0.2 + r() * 0.5, T.Phy);
      }
    }
  };

  /** Software-defined neural network engine: columns of multiply-accumulate tiles in 4 x 4 wards. */
  const mac = (x: number, z: number, w: number, d: number, k0: number) => {
    const spine = 0.6;
    const buf = 1.7;
    sram(x, z, w, buf, 0.82, 0.82, 0.5);
    const z0 = z + buf + 0.2;
    const D = d - buf - 0.2;
    const halfW = (w - spine) / 2;
    const nx = detail > 0.6 ? 14 : 10;
    const nz = detail > 0.6 ? 22 : 15;
    for (let side = 0; side < 2; side++) {
      const X0 = x + side * (halfW + spine);
      const cw = halfW / nx;
      const cd = D / nz;
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const gx = i % 4 === 3 ? 0.15 : 0.035;
          const gz = j % 4 === 3 ? 0.17 : 0.035;
          const X = X0 + i * cw;
          const Z = z0 + j * cd;
          const W = cw - gx;
          const Dd = cd - gz;
          const f = field(X * 1.9 + k0, Z * 1.6 - k0);
          const h = 0.2 + 0.72 * f * f * f + r() * 0.08;
          const v = r();
          if (v < 0.035) { logic(X, Z, W, Dd, 3, 0.2, 0.36); continue; }
          const t = 0.3 + 0.2 * f + (r() - 0.5) * 0.08;
          if ((i + k0) % 2) {
            put(X, Z, W * 0.56, Dd * 0.64, h, t, T.Mac);
            put(X + W * 0.6, Z, W * 0.4, Dd * 0.3, h * 0.6, 0.62, T.Plate);
            put(X + W * 0.6, Z + Dd * 0.34, W * 0.4, Dd * 0.3, h * 0.45, 0.24 + r() * 0.1, T.Logic);
          } else {
            put(X + W * 0.44, Z, W * 0.56, Dd * 0.64, h, t, T.Mac);
            put(X, Z, W * 0.4, Dd * 0.4, h * 0.5, 0.3 + r() * 0.1, T.Logic);
            put(X, Z + Dd * 0.44, W * 0.4, Dd * 0.2, h * 0.66, 0.6, T.Plate);
          }
          const n = detail > 0.7 ? 3 : 1;
          for (let q = 0; q < n; q++) put(X + (W / n) * q, Z + Dd * 0.7, (W / n) * 0.76, Dd * 0.3, 0.1 + r() * 0.1, 0.22 + r() * 0.4, T.Bus);
        }
      }
    }
    const m = 34;
    for (let k = 0; k < m; k++) put(x + halfW + 0.12, z0 + (D / m) * k, spine - 0.24, (D / m) * 0.8, 0.14 + (k % 5 === 0 ? 0.2 : 0), 0.34 + (k % 2) * 0.16, T.Bus);
  };

  /** Cluster of sixteen small general-purpose cores. */
  const cluster = (x: number, z: number, w: number, d: number) => {
    const nx = 8;
    const nz = 2;
    const cw = w / nx;
    const cd = d / nz;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const X = x + i * cw + 0.07;
        const Z = z + j * cd + 0.08;
        const W = cw - 0.14;
        const D = cd - 0.16;
        const flip = j === 1;
        const sd = D * 0.3;
        sram(X, flip ? Z + D - sd : Z, W, sd, W / 2, sd / 2, 0.52);
        logic(X, flip ? Z : Z + sd + 0.07, W, D - sd - 0.07, 1, 0.27 / Math.sqrt(detail), 0.4);
      }
  };

  /** Bit-sliced interface along an edge. */
  const phy = (x: number, z: number, w: number, d: number, vertical: boolean) => {
    const along = vertical ? d : w;
    const deep = vertical ? w : d;
    const n = Math.round(along / (detail > 0.6 ? 0.5 : 0.8));
    const s = along / n;
    for (let i = 0; i < n; i++) {
      const wide = i % 9 === 8;
      let c = 0;
      const parts = [0.16, 0.05, 0.11, 0.05, 0.2, 0.05, 0.14, 0.24];
      parts.forEach((p, k) => {
        const len = p * deep;
        const hh = [0.5, 0.16, 0.3, 0.12, 0.36, 0.12, 0.2, 0.08][k] * (0.85 + r() * 0.3);
        const tn = [0.36, 0.2, 0.5, 0.22, 0.4, 0.24, 0.32, 0.82][k] + (r() - 0.5) * 0.1;
        const ty = [T.Phy, T.Bus, T.Mac, T.Bus, T.Logic, T.Bus, T.Phy, T.Plate][k];
        const a = i * s + 0.02;
        const wA = s - (wide ? 0.24 : 0.05);
        if (vertical) put(x + c + 0.02, z + a, len - 0.04, wA, hh, tn, ty);
        else put(x + a, z + c + 0.02, wA, len - 0.04, hh, tn, ty);
        c += len;
      });
    }
  };

  // --- compute units ---------------------------------------------------------------------------
  const X0 = -41;
  const colW = 19.8;
  const colG = (82 - colW * 4) / 3;
  for (let i = 0; i < 4; i++) {
    const x = X0 + i * (colW + colG);
    sram(x, -14.4, colW, 10, 1.24, 1.0);
    cluster(x, -23.8, colW, 8.5);
    mac(x, -42, colW, 17.3, i);
    sram(x, 4.4, colW, 10, 1.24, 1.0);
    cluster(x, 15.3, colW, 8.5);
    mac(x, 24.7, colW, 17.3, i + 4);
  }
  // --- spine: network on chip and memory controllers -------------------------------------------
  for (let k = 0; k < 19; k++) {
    const z = -3.52 + k * 0.37;
    if (k === 9) continue; // the lane the execution path runs in
    let x = -41;
    while (x < 41) {
      const L = 1.4 + r() * 6;
      put(x, z + 0.05, Math.min(L, 41 - x), 0.27, k % 4 === 1 ? 0.24 : 0.1 + r() * 0.05, 0.2 + r() * 0.36, T.Bus);
      x += L + (r() < 0.3 ? 0.4 : 0.07);
    }
  }
  for (let i = 0; i < 17; i++) {
    const x = -39 + i * 4.9;
    const big = i % 2 === 0;
    for (const s of [-1, 1]) {
      const w = big ? 1.1 : 0.62;
      const z = s < 0 ? -3.1 : 1.0;
      put(x - w / 2, z, w, 2.1, big ? 0.7 + r() * 0.25 : 0.4, 0.42, T.Plate);
      if (big) {
        put(x - w / 2 + 0.14, z + 0.2, w - 0.28, 0.76, 1.05 + r() * 0.3, 0.3, T.Mac);
        put(x - w / 2 + 0.14, z + 1.14, w - 0.28, 0.76, 0.95 + r() * 0.3, 0.34, T.Mac);
      }
    }
  }
  // --- interfaces -------------------------------------------------------------------------------
  phy(-49, -36, 7, 72, true);
  phy(42, -36, 7, 72, true);
  phy(-32, 43.2, 40, 5.6, false);
  logic(9, 43.2, 33, 5.6, 0, 0.42 / Math.sqrt(detail));
  logic(-48.6, 37, 6.8, 11.6, 0, 0.42 / Math.sqrt(detail));
  logic(-41, 43.2, 8.2, 5.6, 0, 0.42 / Math.sqrt(detail));
  logic(-41, -48.8, 82, 6, 0, 0.46 / Math.sqrt(detail));
  logic(-48.6, -48.8, 6.8, 11.8, 0, 0.42 / Math.sqrt(detail));
  logic(42, -48.8, 6.8, 11.8, 0, 0.42 / Math.sqrt(detail));
  logic(42.4, 37, 6.4, 11.6, 0, 0.42 / Math.sqrt(detail));
  // --- seal ring --------------------------------------------------------------------------------
  for (const e of [49.35, 49.72]) {
    put(-e, -e, 2 * e, 0.16, 0.5, 0.7, T.Plate);
    put(-e, e - 0.16, 2 * e, 0.16, 0.5, 0.7, T.Plate);
    put(-e, -e, 0.16, 2 * e, 0.5, 0.7, T.Plate);
    put(e - 0.16, -e, 0.16, 2 * e, 0.5, 0.7, T.Plate);
  }

  const gap1 = X0 + colW + colG / 2; // first north-south artery
  const gap3 = X0 + 3 * colW + 2.5 * colG;
  const path: [number, number][] = [
    [gap1, 49.2],
    [gap1, 0.06],
    [gap3, 0.06],
    [gap3, -24.25],
    [X0 + 3 * (colW + colG) + colW / 2, -24.25],
    [X0 + 3 * (colW + colG) + colW / 2, -41.6],
    [X0 + 3 * (colW + colG) + colW / 2, -42.6],
    [41.5, -42.6],
    [41.5, -30.1],
    [48.6, -30.1],
  ];
  return { count: rect.length / 4, rect: new Float32Array(rect), attr: new Float32Array(attr), path };
}
