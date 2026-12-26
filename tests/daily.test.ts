import { describe, expect, it } from 'vitest';
import { v3 } from '../src/core/math';
import { TRIES, attempt, dayOf, freshDaily, fulfils, goalOf, isOver, medalFor, restoreDaily, shareText, streakOf, today, type DailyState } from '../src/game/daily';
import { GOALS, degrees, label, metres } from '../src/game/data/goals';
import { kitGap } from '../src/game/data/teams';
import { heat, survivalStage } from '../src/game/survival';
import { BASE_STATS, launchKick, yawOf } from '../src/input/kick';
import { BALL_R, GOAL_H, POST_X, WALL_DIST } from '../src/physics/constants';
import { wholeFlight } from '../src/physics/solver';
import type { WallSpec } from '../src/game/plays/shoot';

/** Kicks that end inside the goal without touching the wall, up to `enough`. */
function cleanKicks(s: { x: number; z: number; wall?: WallSpec; wind?: { x: number; z: number } }, enough: number, curly = false): number {
  const from = v3(s.x, BALL_R, s.z);
  const base = yawOf(-from.x, -from.z);
  const wind = v3(s.wind?.x ?? 0, 0, s.wind?.z ?? 0);
  // The same wall that the game builds: on the near post, square to the ball.
  const cover = s.x === 0 ? -1.5 : Math.sign(s.x) * 1.7;
  const len = Math.hypot(cover - s.x, s.z);
  const [ux, uz] = [(cover - s.x) / len, -s.z / len];
  const dist = s.wall?.distance ?? WALL_DIST;
  const half = s.wall ? ((s.wall.count - 1) * 0.58 + (s.wall.gap ?? 0)) / 2 + 0.45 : 0;
  let clean = 0;
  for (let power = 0.4; power <= 1; power += 0.06)
    for (const x of curly ? [-0.85, 0.85] : [0, -0.5, 0.5, -0.85, 0.85])
      for (let y = -0.85; y <= 0.05; y += 0.1)
        for (let az = -0.4; az <= 0.4; az += 0.05) {
          const k = launchKick({ power, az }, { x, y }, base, BASE_STATS);
          const f = wholeFlight(from, k.v, k.w, wind, 3);
          if (!f.at || Math.abs(f.at.x) > POST_X - 0.25 || f.at.y > GOAL_H - 0.2) continue;
          if (s.wall) {
            const ahead = (p: { x: number; z: number }): number => (p.x - s.x) * ux + (p.z - s.z) * uz;
            const over = f.path.find((p) => ahead(p) >= dist);
            if (!over) continue;
            const aside = Math.abs((over.x - s.x) * uz - (over.z - s.z) * ux + (s.wall.offset ?? 0));
            const inGap = !!s.wall.gap && aside < s.wall.gap / 2 - BALL_R;
            if (aside < half && !inGap && over.y - BALL_R < 1.82 + s.wall.jump) continue;
          }
          if (++clean >= enough) return clean;
        }
  return clean;
}

describe('the library of historic goals', () => {
  it('has at least 20, each one with its real data', () => {
    expect(GOALS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length);
    expect(new Set(GOALS.map((g) => g.title)).size).toBe(GOALS.length);
    for (const g of GOALS) {
      expect(label(g), g.id).toContain(String(g.year));
      expect(g.year).toBeGreaterThan(1960);
      expect(g.year).toBeLessThanOrEqual(2026);
      expect(g.facts.length, g.id).toBeGreaterThan(20);
      expect(g.story.length, g.id).toBeGreaterThan(30);
      expect(metres(g), g.id).toBeGreaterThanOrEqual(g.kind === 'penal' ? 11 : 8);
      expect(metres(g), g.id).toBeLessThan(42);
      expect(degrees(g), g.id).toBeLessThan(75);
      // Nobody should have to guess who is who.
      expect(kitGap(g.kit, g.rival), g.id).toBeGreaterThan(100);
    }
  });

  it('has the ones that nobody would forgive leaving out', () => {
    const at = (id: string) => GOALS.find((g) => g.id === id)!;
    expect(metres(at('robertocarlos97'))).toBe(35);
    expect(metres(at('messi19'))).toBe(29);
    expect(metres(at('beckham01'))).toBe(27);
    expect(at('robertocarlos97').need).toBe('rosca');
    expect(at('maradona85').wall!.distance).toBeLessThan(WALL_DIST);
    expect(at('ronaldinho02').keeperOut).toBeGreaterThan(0);
    for (const who of ['Riquelme', 'Juninho', 'Cristiano', 'Del Piero', 'Pirlo', 'Payet', 'Rice']) expect(GOALS.some((g) => g.player.includes(who)), who).toBe(true);
  });

  it('can be scored, every one of them, with the first boots', { timeout: 60_000 }, () => {
    for (const g of GOALS) expect(cleanKicks(g, 6, g.need === 'rosca'), g.id).toBeGreaterThanOrEqual(6);
  });
});

describe('the challenge of the day', () => {
  it('is the same for everybody on a date, and never repeats two days in a row', () => {
    const a = dayOf(new Date(2026, 6, 14, 0, 5));
    expect(dayOf(new Date(2026, 6, 14, 23, 55))).toBe(a);
    expect(dayOf(new Date(2026, 6, 15, 0, 1))).toBe(a + 1);
    for (let d = a; d < a + 400; d++) expect(goalOf(d)).not.toBe(goalOf(d + 1));
    const n = GOALS.length;
    const cycle = Math.ceil(a / n) * n;
    expect(new Set(Array.from({ length: n }, (_, i) => goalOf(cycle + i).id)).size).toBe(n);
  });

  it('gives gold at the first try or in the corner, then silver and bronze', () => {
    expect(medalFor(1, [])).toBe('oro');
    expect(medalFor(3, ['angulo'])).toBe('oro');
    expect(medalFor(2, ['palo'])).toBe('plata');
    expect(medalFor(3, [])).toBe('bronce');
  });

  const D = 20_000;
  it('closes after three misses, and nothing changes after the medal', () => {
    let s: DailyState = today(freshDaily(), D);
    for (let i = 0; i < TRIES; i++) {
      expect(isOver(s)).toBe(false);
      s = attempt(s, false, []);
    }
    expect(isOver(s)).toBe(true);
    expect(attempt(s, true, [])).toBe(s);
    expect(s.medal).toBeNull();
    const won = attempt(today(s, D + 1), true, []);
    expect(won).toMatchObject({ medal: 'oro', streak: 1, medals: { oro: 1, plata: 0, bronce: 0 }, won: [goalOf(D + 1).id] });
    expect(attempt(won, true, [])).toBe(won);
  });

  it('counts the days in a row and forgets them when one is skipped', () => {
    let s = freshDaily();
    for (let d = D; d < D + 4; d++) s = attempt(today(s, d), true, []);
    expect(streakOf(s, D + 3)).toBe(4);
    expect(streakOf(s, D + 4)).toBe(4);
    expect(streakOf(s, D + 5)).toBe(0);
    s = attempt(today(s, D + 6), true, []);
    expect(s).toMatchObject({ streak: 1, best: 4 });
    expect(restoreDaily(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('asks for what made each goal famous', () => {
    expect(fulfils('gol', { goal: true, curl: 0, feats: [] })).toBe(true);
    expect(fulfils('gol', { goal: false, curl: 0, feats: [] })).toBe(false);
    expect(fulfils('rosca', { goal: true, curl: -0.7, feats: [] })).toBe(true);
    expect(fulfils('rosca', { goal: true, curl: 0.1, feats: [] })).toBe(false);
    expect(fulfils('picada', { goal: true, curl: 0, feats: ['picada'] })).toBe(true);
    expect(fulfils('picada', { goal: true, curl: 0, feats: [] })).toBe(false);
  });

  it('sums it up like the brief asked', () => {
    const d = Array.from({ length: 400 }, (_, i) => D + i).find((k) => goalOf(k).id === 'messi19')!;
    const one = attempt(today(freshDaily(), d), true, ['angulo']);
    expect(shareText(one)).toBe('⚽ Al Ángulo — Gol del Día\nMessi vs Liverpool (2019)\n🥇 Oro en 1 intento | ¡Al Ángulo!');
    const late = attempt(attempt(today(freshDaily(), d), false, []), true, []);
    expect(shareText(late).split('\n')[2]).toBe('🥈 Plata en 2 intentos | ¡Adentro!');
    expect(shareText({ ...one, streak: 3 }, 'https://x.y')).toMatch(/🔥 3 días seguidos\nhttps:\/\/x\.y$/);
  });
});

describe('Muerte Súbita', () => {
  const mean = (n: number, f: (s: ReturnType<typeof survivalStage>) => number): number => Array.from({ length: 60 }, (_, i) => f(survivalStage(n, i + 1))).reduce((a, b) => a + b, 0) / 60;

  it('starts friendly', () => {
    const s = survivalStage(0, 3);
    expect(s.wall).toBeUndefined();
    expect(s.wind).toBeUndefined();
    expect(Math.hypot(s.x, s.z)).toBeLessThan(17);
  });

  it('makes everything harder with every stretch of goals', () => {
    const steps = [0, 3, 8, 16, 30];
    for (const f of [
      (s: ReturnType<typeof survivalStage>) => Math.hypot(s.x, s.z),
      (s: ReturnType<typeof survivalStage>) => Math.abs(Math.atan2(s.x, s.z)),
      (s: ReturnType<typeof survivalStage>) => s.wall?.count ?? 0,
      (s: ReturnType<typeof survivalStage>) => Math.hypot(s.wind?.x ?? 0, s.wind?.z ?? 0),
      (s: ReturnType<typeof survivalStage>) => s.keeper,
    ]) {
      const curve = steps.map((n) => mean(n, f));
      curve.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(curve[i]!));
      expect(curve.at(-1)).toBeGreaterThan(curve[1]! + 1e-6);
    }
    expect(heat(500)).toBeLessThanOrEqual(1);
  });

  it('never asks for the impossible', { timeout: 60_000 }, () => {
    for (const n of [1, 5, 12, 25, 60]) for (const seed of [1, 2, 3, 4]) expect(cleanKicks(survivalStage(n, seed), 5), `${n} goals, seed ${seed}`).toBeGreaterThanOrEqual(5);
  });
});
