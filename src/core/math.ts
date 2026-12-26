export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy3 = (out: V3, a: V3): V3 => {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
  return out;
};
export const len3 = (a: V3): number => Math.hypot(a.x, a.y, a.z);

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp((v - a) / (b - a));
export const smooth = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
export const smoothstep = (a: number, b: number, v: number): number => smooth(invLerp(a, b, v));
export const easeOut = (t: number): number => 1 - Math.pow(1 - clamp(t), 3);
/** Exponential smoothing that behaves the same at any frame rate. */
export const damp = (a: number, b: number, lambda: number, dt: number): number =>
  lerp(a, b, 1 - Math.exp(-lambda * dt));

export type Rng = () => number;

/** Small deterministic generator (mulberry32), used by seasons, crowds and tests. */
export function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const gauss = (rng: Rng = Math.random): number => {
  const u = Math.max(1e-6, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rng());
};
export const pick = <T>(arr: readonly T[], rng: Rng = Math.random): T =>
  arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))]!;
export const range = (lo: number, hi: number, rng: Rng = Math.random): number =>
  lo + (hi - lo) * rng();
export function shuffle<T>(arr: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
