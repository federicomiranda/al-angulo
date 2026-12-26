import { describe, expect, it } from 'vitest';
import { v3, type V3 } from '../src/core/math';
import { LEVELS } from '../src/game/data/levels';
import { BASE_STATS, shotSpeed, shotSpin } from '../src/input/curve';
import { BALL_R, GOAL_H } from '../src/physics/constants';
import { flyTo, solveAim } from '../src/physics/solver';

/** Head of a wall player, standing. */
const WALL_TOP = 1.72;

function fly(x: number, z: number, target: V3, power: number, curl: number) {
  const from = v3(x, BALL_R, z);
  const dist = Math.hypot(x - target.x, z);
  const w = shotSpin(curl, power, BASE_STATS, dist);
  const aim = solveAim(from, target, shotSpeed(power, dist, BASE_STATS), w, v3());
  const path: V3[] = [];
  const end = flyTo(0, from, aim.v, w, v3(), path);
  return { aim, end, path };
}

describe('free kicks', () => {
  it('can go over the jumping wall and still dip under the bar', () => {
    for (const l of LEVELS) {
      if (!l.wall) continue;
      const wallZ = l.z - 7.6 * (l.z / Math.hypot(l.x, l.z));
      const clears = [0.35, 0.5, 0.65, 0.8].some((power) => {
        const { end, path } = fly(l.x, l.z, v3(2.6, 1.85, 0), power, 0);
        const over = path.find((p) => p.z <= wallZ)!;
        return end.hit && end.y < GOAL_H && over.y - BALL_R > WALL_TOP + l.wall!.jump * 0.6;
      });
      expect(clears, l.name).toBe(true);
    }
  });

  it('dips more from far away than from the penalty spot', () => {
    expect(-shotSpin(0, 0.6, BASE_STATS, 22).x).toBeGreaterThan(-shotSpin(0, 0.6, BASE_STATS, 11).x + 25);
  });

  it('bends the way the finger does, whatever the dip', () => {
    for (const curl of [-0.8, 0.8]) {
      const { aim, path } = fly(0, 20, v3(0, 1.4, 0), 0.6, curl);
      expect(aim.reached).toBe(true);
      const mid = path[Math.floor(path.length / 2)]!;
      expect(Math.abs(mid.x)).toBeGreaterThan(0.6);
      expect(Math.sign(mid.x)).toBe(Math.sign(curl));
    }
  });
});
