export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const inv = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const smoother = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** Progress of x through [a, b], smoothed. */
export const span = (x: number, a: number, b: number) => smooth(inv(a, b, x));
export const spanL = (x: number, a: number, b: number) => inv(a, b, x);
/** 0 → 1 → 0 window with separate ramps. */
export const gate = (x: number, a: number, b: number, c: number, d: number) => span(x, a, b) * (1 - span(x, c, d));
export const easeIn = (t: number, n = 3) => Math.pow(clamp(t), n);
export const easeOut = (t: number, n = 3) => 1 - Math.pow(1 - clamp(t), n);
export const easeInOut = (t: number, n = 3) => (t < 0.5 ? 0.5 * Math.pow(2 * t, n) : 1 - 0.5 * Math.pow(2 * (1 - t), n));
/** Machine move: accelerates hard, overshoots by a hair, seats. */
export const seat = (t: number, k = 9, w = 16) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-k * t) * Math.cos(w * t) * (1 - t));
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Key<T extends number | number[]> = [t: number, value: T, ease?: (t: number) => number];
/** Keyframes as a pure function of t. Works the same forwards and backwards. */
export function track<T extends number | number[]>(keys: Key<T>[], t: number, out?: number[]): T {
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const u = a === b ? 0 : (b[2] ?? smooth)(clamp((t - a[0]) / (b[0] - a[0])));
  if (typeof a[1] === 'number') return lerp(a[1], b[1] as number, u) as T;
  const o = out ?? [];
  const av = a[1] as number[];
  const bv = b[1] as number[];
  for (let k = 0; k < av.length; k++) o[k] = lerp(av[k], bv[k], u);
  return o as T;
}
