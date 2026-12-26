import { clamp, lerp, makeRng } from '../core/math';
import type { WallSpec } from './plays/shoot';

/** One free kick of the endless run. */
export interface SurvivalStage {
  x: number;
  z: number;
  keeper: number;
  wall?: WallSpec;
  wind?: { x: number; z: number };
}

/** How hard the run is after `n` goals: quick at first, and never quite at the top. */
export const heat = (n: number): number => 1 - Math.exp(-n / 13);

/**
 * The kick after `n` goals in a row. Everything grows at once: distance, angle,
 * wall, wind and keeper. The seed changes the side and the details from one run
 * to the next.
 */
export function survivalStage(n: number, seed: number): SurvivalStage {
  const rng = makeRng(seed * 131 + n * 9973 + 17);
  const k = heat(n);
  const far = 16 + 16.5 * k + (rng() - 0.5) * 2.4 * Math.min(1, n / 3);
  const side = rng() < 0.5 ? -1 : 1;
  const wide = side * lerp(3, 38, k) * (0.35 + rng() * 0.65) * (Math.PI / 180);
  const count = n === 0 ? 0 : clamp(Math.round(1.7 + 3.9 * k), 2, 5);
  const blow = n < 3 ? 0 : (8.5 * k) * (0.55 + rng() * 0.45);
  const from = rng() < 0.5 ? -1 : 1;
  return {
    x: Math.sin(wide) * far,
    z: Math.cos(wide) * far,
    keeper: 0.03 + 0.42 * k,
    wall: count ? { count, jump: n < 2 ? 0 : 0.42 * k, lying: n >= 9 && rng() < 0.35 } : undefined,
    wind: blow ? { x: from * blow, z: (rng() - 0.5) * 0.6 * blow } : undefined,
  };
}
