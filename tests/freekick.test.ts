import { describe, expect, it } from 'vitest';
import { v3, type V3 } from '../src/core/math';
import { LEVELS, STAR_CLASS, STAR_PASS, STAR_SPARE, bestKick, isClassy, scoreOf, spareNeeded, starCount, starRing, starsFor } from '../src/game/data/levels';
import { BASE_STATS, kickSpeed, launchKick, tremble, yawOf, type Strike } from '../src/input/kick';
import { BallSim } from '../src/physics/ball';
import { BALL_R, GOAL_H, PHYS_DT, POST_X, WALL_DIST } from '../src/physics/constants';
import { flyTo, foresee, wholeFlight } from '../src/physics/solver';

/** Head of a wall player, standing. */
const WALL_TOP = 1.72;
const still = v3();

function fly(from: V3, power: number, strike: Strike, base = yawOf(-from.x, -from.z), wind: V3 = still, az = 0) {
  const kick = launchKick({ power, az }, strike, base);
  const path: V3[] = [];
  const end = flyTo(0, from, kick.v, kick.w, wind, path);
  return { kick, end, path };
}
const spot = v3(0, BALL_R, 20);

describe('the strike point', () => {
  it('lifts the ball from below and keeps it down from above', () => {
    const peak = (y: number): number => Math.max(...foresee(spot, ...launched(0.55, { x: 0, y }), still, 2).map((p) => p.y));
    const launched = (power: number, s: Strike): [V3, V3] => {
      const k = launchKick({ power, az: 0 }, s, 0);
      return [k.v, k.w];
    };
    expect(peak(-0.8)).toBeGreaterThan(3);
    expect(peak(0)).toBeLessThan(1.6);
    expect(peak(0)).toBeGreaterThan(0.4);
    expect(peak(0.85)).toBeLessThan(0.45);
  });

  it('bends away from the side that is hit, and more the wider it is', () => {
    const drift = (x: number): number => fly(spot, 0.65, { x, y: -0.35 }).end.x;
    expect(Math.abs(drift(0))).toBeLessThan(0.05);
    expect(drift(0.5)).toBeLessThan(-0.8);
    expect(drift(-0.5)).toBeCloseTo(-drift(0.5), 3);
    expect(drift(0.9)).toBeLessThan(drift(0.5) - 0.8);
  });

  it('combines both: bottom right rises and curls left', () => {
    const { end, path } = fly(spot, 0.6, { x: 0.6, y: -0.6 });
    expect(end.x).toBeLessThan(-1);
    expect(Math.max(...path.map((p) => p.y))).toBeGreaterThan(2);
  });

  it('has a dry middle, with no swerve at all', () => {
    expect(launchKick({ power: 0.8, az: 0 }, { x: 0.05, y: 0 }, 0).spin.side).toBe(0);
  });

  it('goes harder with more power', () => {
    expect(kickSpeed(0.5)).toBeLessThan(kickSpeed(0.9) - 8);
  });

  it('has no luck in it: the same kick always flies the same, edge of the ball included', () => {
    const kick = (): unknown => launchKick({ power: 0.8, az: 0.05 }, { x: 0.92, y: -0.2 }, 0.1);
    expect(kick()).toEqual(kick());
  });

  it('trembles in plain sight, and only in the red zone', () => {
    const swing = (power: number, precision = 1): number => Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(tremble(power, i / 40, { ...BASE_STATS, precision }))));
    expect(swing(0.9)).toBe(0);
    expect(swing(1)).toBeGreaterThan(0.03);
    expect(swing(1, 1.3)).toBeLessThan(swing(1));
  });

  it('clears a regulation wall and dips under the bar with medium power and a low strike', () => {
    // One strike for all of them: further away only asks for a bit more power.
    for (const [z, power] of [[17, 0.55], [19, 0.6], [21, 0.63], [23, 0.69], [25, 0.74], [28, 0.82]] as const)
      for (const x of [0, 5]) {
        const from = v3(x, BALL_R, z);
        const { end, path } = fly(from, power, { x: 0, y: -0.6 });
        const over = path.find((p) => Math.hypot(p.x - from.x, p.z - from.z) >= WALL_DIST)!;
        expect(over.y - BALL_R, `over the wall from ${z}`).toBeGreaterThan(WALL_TOP);
        expect(end.hit && end.y > BALL_R && end.y < GOAL_H - BALL_R, `under the bar from ${z}: ${end.y}`).toBe(true);
        // On the way down, as a good free kick does.
        expect(path[path.length - 1]!.y).toBeLessThan(path[path.length - 30]!.y);
      }
  });
});

describe('Ojo de Halcón', () => {
  const kicks: [number, Strike, V3][] = [
    [0.56, { x: 0.8, y: -0.6 }, v3(4, 0, -2)],
    [0.95, { x: -0.9, y: 0.1 }, v3(-5, 0, 3)],
    [0.62, { x: 0.3, y: 0.9 }, still],
    [0.78, { x: -0.6, y: -0.5 }, v3(7, 0, 4)],
  ];

  it('draws the flight of the real ball, step by step, up to the goal line', () => {
    for (const [power, strike, wind] of kicks) {
      const from = v3(3, BALL_R, 22);
      const kick = launchKick({ power, az: 0.04 }, strike, yawOf(-3, -22));
      const line = wholeFlight(from, kick.v, kick.w, wind);
      const ball = new BallSim();
      ball.reset(from);
      ball.wind.x = wind.x;
      ball.wind.z = wind.z;
      ball.launch(kick.v, kick.w);
      let before = { ...ball.p };
      for (const p of line.path) {
        before = { ...ball.p };
        ball.step(PHYS_DT);
        expect(p).toEqual(ball.p);
      }
      // The mark is where the ball goes through, between the last two steps.
      expect(ball.p.z).toBeLessThanOrEqual(0);
      expect(before.z).toBeGreaterThan(0);
      const k = before.z / (before.z - ball.p.z);
      expect(line.at!.x).toBeCloseTo(before.x + (ball.p.x - before.x) * k, 9);
      expect(line.at!.y).toBeCloseTo(before.y + (ball.p.y - before.y) * k, 9);
    }
  });

  it('gives the same answer every time, and says when the ball does not get there', () => {
    const kick = launchKick({ power: 0.7, az: 0 }, { x: 0.5, y: -0.5 }, 0);
    const again = (): unknown => JSON.stringify(wholeFlight(spot, kick.v, kick.w, v3(3, 0, 1)));
    expect(again()).toBe(again());
    const soft = launchKick({ power: 0.02, az: 0 }, { x: 0, y: 0.9 }, 0);
    expect(wholeFlight(v3(0, BALL_R, 45), soft.v, soft.w, still).at).toBeNull();
  });
});

describe('the 30 levels', () => {
  it('has 30, each one with its own name and place', () => {
    expect(LEVELS).toHaveLength(30);
    expect(new Set(LEVELS.map((l) => l.name)).size).toBe(30);
    expect(new Set(LEVELS.map((l) => `${l.x},${l.z},${l.goal.type},${l.wall?.count},${l.wall?.jump}`)).size).toBeGreaterThanOrEqual(29);
  });

  it('covers distances, angles, walls, targets and wind', () => {
    const dist = LEVELS.map((l) => Math.hypot(l.x, l.z));
    expect(Math.min(...dist)).toBeLessThan(18);
    expect(dist.filter((d) => d >= 28).length).toBeGreaterThanOrEqual(3);
    expect(LEVELS.some((l) => l.x > 10)).toBe(true);
    expect(LEVELS.some((l) => l.x < -10)).toBe(true);
    expect(LEVELS.filter((l) => l.z < 10).length).toBeGreaterThanOrEqual(2);
    expect(new Set(LEVELS.map((l) => l.wall?.count))).toEqual(new Set([undefined, 2, 3, 4, 5]));
    expect(LEVELS.some((l) => l.wall?.jump === 0)).toBe(true);
    expect(LEVELS.filter((l) => l.wall?.gap).length).toBeGreaterThanOrEqual(3);
    expect(LEVELS.filter((l) => l.wall?.lying).every((l) => LEVELS.indexOf(l) >= 15)).toBe(true);
    expect(LEVELS.filter((l) => l.wall?.lying).length).toBeGreaterThanOrEqual(3);
    expect(new Set(LEVELS.map((l) => l.goal.type)).size).toBeGreaterThanOrEqual(5);
    LEVELS.forEach((l, i) => expect(!!l.wind, l.name).toBe(i >= 15));
  });

  it('gets harder: the keeper of each third is better than the one before', () => {
    const mean = (a: number, b: number): number => LEVELS.slice(a, b).reduce((s, l) => s + l.keeper, 0) / (b - a);
    expect(mean(10, 20)).toBeGreaterThan(mean(0, 10));
    expect(mean(20, 30)).toBeGreaterThan(mean(10, 20));
  });

  // Tries thousands of kicks: it needs longer than the usual five seconds on a busy machine.
  it('always leaves a clean line over or around the wall and into the goal', { timeout: 30_000 }, () => {
    for (const l of LEVELS) {
      const from = v3(l.x, BALL_R, l.z);
      const wind = v3(l.wind?.x ?? 0, 0, l.wind?.z ?? 0);
      const wall = l.wall ? (l.wall.distance ?? WALL_DIST) : 0;
      let clean = 0;
      // Stops at the thirteenth: the rest of the search would not change the verdict
      search: for (let power = 0.35; power <= 1; power += 0.05)
        for (let y = -0.9; y <= 0; y += 0.1)
          for (const x of [-0.7, -0.35, 0, 0.35, 0.7])
            for (let az = -0.3; az <= 0.3; az += 0.05) {
              const { end, path } = fly(from, power, { x, y }, undefined, wind, az);
              if (!end.hit || Math.abs(end.x) > POST_X - 0.2 || end.y > GOAL_H - 0.2 || end.y < BALL_R) continue;
              const over = path.find((p) => Math.hypot(p.x - l.x, p.z - l.z) >= wall)!;
              if (!l.wall || over.y - BALL_R > WALL_TOP + l.wall.jump) clean++;
              if (clean > 12) break search;
            }
      expect(clean, l.name).toBeGreaterThan(12);
    }
  });

  it('can be beaten with three stars with kicks to spare', () => {
    for (const l of LEVELS) {
      const kicks = Math.ceil(l.goal.n / bestKick(l));
      expect(l.kicks - kicks, l.name).toBeGreaterThanOrEqual(spareNeeded(l));
      if (l.goal.type === 'aros') expect(l.rings?.length, l.name).toBeGreaterThan(0);
      expect(starsFor(l, l.goal.n, 0, false)).toBe(STAR_PASS);
      expect(starsFor(l, l.goal.n, spareNeeded(l) - 1, true)).toBe(STAR_PASS | STAR_CLASS);
      expect(starsFor(l, l.goal.n, spareNeeded(l), false)).toBe(STAR_PASS | STAR_SPARE);
      expect(starCount(starsFor(l, l.goal.n, spareNeeded(l), true))).toBe(3);
      expect(starsFor(l, l.goal.n - 1, 5, true)).toBe(0);
    }
  });

  it('gives the third star for a bonus ring in the corner or an excellent goal', () => {
    LEVELS.forEach((l, i) => {
      const ring = starRing(i);
      if (!ring) {
        // Only where both corners are already taken.
        expect(l.rings?.length, l.name).toBeGreaterThanOrEqual(2);
        return;
      }
      expect(ring.star).toBe(true);
      expect(Math.abs(ring.x) + ring.r, l.name).toBeLessThan(POST_X);
      expect(ring.y + ring.r, l.name).toBeLessThan(GOAL_H);
      for (const r of l.rings ?? []) expect(Math.hypot(r.x - ring.x, r.y - ring.y), l.name).toBeGreaterThan(r.r + ring.r);
    });
    expect(LEVELS.filter((_, i) => starRing(i)).length).toBeGreaterThan(20);
    expect(isClassy({ outcome: 'gol', star: true, feats: [] })).toBe(true);
    expect(isClassy({ outcome: 'gol', star: false, feats: ['palo'] })).toBe(true);
    expect(isClassy({ outcome: 'gol', star: false, feats: [] })).toBe(false);
    expect(isClassy({ outcome: 'palo', star: true, feats: ['palo'] })).toBe(false);
  });

  it('counts each kind of goal by its own rule', () => {
    const goal = { outcome: 'gol' as const, at: { x: 2, y: 0.4 }, corner: false, ring: 0, curl: 0.6, power: 0.5 };
    const by = (t: string) => LEVELS.find((l) => l.goal.type === t)!;
    expect(scoreOf(by('goles'), goal)).toBe(1);
    expect(scoreOf(by('suaves'), goal)).toBe(1);
    expect(scoreOf(by('suaves'), { ...goal, power: 0.7 })).toBe(0);
    expect(scoreOf(by('rasantes'), goal)).toBe(1);
    expect(scoreOf(by('rasantes'), { ...goal, at: { x: 2, y: 1.5 } })).toBe(0);
    expect(scoreOf(by('roscas'), { ...goal, curl: -0.6 })).toBe(1);
    expect(scoreOf(by('aros'), goal)).toBe(0);
    expect(scoreOf(by('puntos'), { ...goal, ring: 100, corner: true })).toBe(250);
    expect(scoreOf(by('goles'), { ...goal, outcome: 'atajada' })).toBe(0);
  });
});
