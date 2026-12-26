import { clamp, lerp, v3, type V3 } from '../core/math';
import { MAX_SIDE_SPIN } from '../physics/constants';

export interface SwipePoint {
  x: number;
  y: number;
  /** Seconds. */
  t: number;
}

export interface SwipeFeatures {
  valid: boolean;
  /** 0..1 from swipe speed, softened by how long it is. */
  power: number;
  /** -1..1. Positive bends the ball to the left (path bulges to the right). */
  curl: number;
  end: { x: number; y: number };
  length: number;
}

const INVALID: SwipeFeatures = { valid: false, power: 0, curl: 0, end: { x: 0, y: 0 }, length: 0 };

/** Resamples a path to evenly spaced points, so fast and slow devices read the same. */
function resample(pts: readonly SwipePoint[], n: number): { x: number; y: number }[] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) {
    acc.push(acc[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
  }
  const total = acc[acc.length - 1]!;
  const out: { x: number; y: number }[] = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const d = (total * i) / (n - 1);
    while (j < acc.length - 1 && acc[j]! < d) j++;
    const a = pts[j - 1]!;
    const b = pts[j]!;
    const k = clamp((d - acc[j - 1]!) / (acc[j]! - acc[j - 1]! || 1));
    out.push({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
  }
  return out;
}

/**
 * Reads a drawn path as a shot. `ref` is the on-screen distance in pixels from
 * the ball to the goal, which makes the reading independent of screen size.
 */
export function readSwipe(pts: readonly SwipePoint[], ref: number): SwipeFeatures {
  if (pts.length < 2 || ref < 1) return INVALID;
  const start = pts[0]!;
  const end = pts[pts.length - 1]!;
  const cx = end.x - start.x;
  const cy = end.y - start.y;
  const chord = Math.hypot(cx, cy);
  const length = chord / ref;
  // A tap, or a swipe pulled back towards the player, is not a shot.
  if (length < 0.16 || cy > -0.08 * ref) return { ...INVALID, end: { x: end.x, y: end.y }, length };

  let path = 0;
  let firstMove = start.t;
  let lastMove = end.t;
  for (let i = 1; i < pts.length; i++) {
    const step = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    if (path < 6 && path + step >= 6) firstMove = pts[i - 1]!.t;
    if (step > 0.5) lastMove = pts[i]!.t;
    path += step;
  }
  const duration = clamp(lastMove - firstMove, 0.045, 3);
  // Goal-lengths per second on a log scale: 0.8/s is a caress, 5/s is a rocket.
  const rate = path / ref / duration;
  const power = clamp((Math.log2(Math.max(0.05, rate)) + 0.3) / 2.65) * lerp(0.72, 1, clamp(length));

  const rx = -cy / chord;
  const ry = cx / chord;
  let sum = 0;
  const samples = resample(pts, 20);
  for (const s of samples) sum += (s.x - start.x) * rx + (s.y - start.y) * ry;
  // For a parabola the peak deviation is 1.5 times the mean.
  const bend = ((sum / samples.length) * 1.5) / chord;
  const mag = clamp((Math.abs(bend) - 0.022) / 0.23);
  const curl = Math.sign(bend) * Math.pow(mag, 0.85);

  return { valid: true, power, curl, end: { x: end.x, y: end.y }, length };
}

export interface ShotStats {
  power: number;
  curl: number;
  precision: number;
}

export const BASE_STATS: ShotStats = { power: 1, curl: 1, precision: 1 };

/** Power above this starts to spray the shot. */
export const RED_ZONE = 0.9;

/** Extra topspin of a long shot, in rad/s. */
const DIP = 40;

export function shotSpeed(power: number, distance: number, stats: ShotStats): number {
  const min = clamp(12.5 + distance * 0.32, 15, 23);
  const max = clamp(28.5 + distance * 0.16, 29, 34.5);
  return lerp(min, max, power) * lerp(1, stats.power, 0.8);
}

/** Spin vector for a shot heading to -z. Hard shots get topspin so they dip. */
export function shotSpin(curl: number, power: number, stats: ShotStats, distance = 11): V3 {
  // Longer flights already have more time to bend, so they need less spin.
  const side = curl * MAX_SIDE_SPIN * stats.curl * lerp(1, 0.68, clamp((distance - 11) / 17));
  // Free kicks dip: over the wall, then down under the bar.
  const top = lerp(-6, 16, power) + DIP * clamp((distance - 12) / 7);
  return v3(-top, side, 0);
}
