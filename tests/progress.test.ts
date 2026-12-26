import { describe, expect, it } from 'vitest';
import { DIVISIONS, ME, ROUNDS, createCareer, finishMatch, finishSeason, nextRival, planMatch, sorted } from '../src/game/career';
import { createCup, cupLevel, finishRound, myMatch, rivalOf } from '../src/game/cup';
import { LEVELS, starsFor } from '../src/game/data/levels';
import { TEAMS, keeperKit, rivalKit } from '../src/game/data/teams';
import { fresh, sanitize } from '../src/game/save';

describe('cup', () => {
  it('draws 16 different teams of the same kind', () => {
    for (const team of ['arg', 'ribera']) {
      const cup = createCup(team, 42);
      const ids = cup.rounds[0]!.flatMap((m) => [m.a, m.b]);
      expect(new Set(ids).size).toBe(16);
      expect(ids).toContain(team);
      const kind = TEAMS.find((t) => t.id === team)!.kind;
      expect(ids.every((id) => TEAMS.find((t) => t.id === id)!.kind === kind)).toBe(true);
    }
  });

  it('takes four wins to lift it, with harder rivals each round', () => {
    let cup = createCup('arg', 7);
    const met = new Set<string>();
    for (let i = 0; i < 4; i++) {
      expect(cup.round).toBe(i);
      expect(cup.rounds[i]).toHaveLength(8 >> i);
      expect(myMatch(cup)).toBeDefined();
      met.add(rivalOf(cup));
      cup = finishRound(cup, 4, 3);
    }
    expect(met.size).toBe(4);
    expect(cup.status).toBe('champion');
    expect(cupLevel(3, 3)).toBeGreaterThan(cupLevel(0, 5));
  });

  it('ends when you lose, and shows who moved on', () => {
    const cup = finishRound(createCup('bra', 3), 2, 4);
    expect(cup.status).toBe('out');
    expect(cup.rounds[1]!.flatMap((m) => [m.a, m.b])).not.toContain('bra');
  });
});

describe('career', () => {
  it('plays a full season where everyone plays every round', () => {
    let c = createCareer('Test', 11);
    const rivals = new Set<string>();
    for (let i = 0; i < ROUNDS; i++) {
      rivals.add(nextRival(c).id);
      c = finishMatch(c, 2, 0);
      expect(c.table.every((r) => r.played === i + 1)).toBe(true);
    }
    expect(rivals.size).toBe(5);
    expect(sorted(c.table)[0]!.id).toBe(ME);
    const end = finishSeason(c);
    expect(end).toMatchObject({ place: 1, promoted: true, champion: true });
    expect(end.career).toMatchObject({ division: 1, best: 1, season: 2, round: 0 });
  });

  it('keeps you in the last division and never relegates', () => {
    let c = { ...createCareer('Test', 5), division: 0 };
    for (let i = 0; i < ROUNDS; i++) c = finishMatch(c, 0, 5);
    expect(finishSeason(c).career.division).toBe(0);
    const top = { ...createCareer('Test', 5), division: DIVISIONS.length - 1, best: DIVISIONS.length - 1 };
    expect(finishSeason(top).career.division).toBe(DIVISIONS.length - 1);
  });

  it('plans plays in order and ends in stoppage time', () => {
    for (let seed = 0; seed < 200; seed++) {
      const plan = planMatch(createCareer('Test', seed));
      const minutes = plan.plays.map((p) => p.minute);
      expect([...minutes].sort((a, b) => a - b)).toEqual(minutes);
      expect(minutes.at(-1)).toBeGreaterThanOrEqual(89);
      expect(['tirolibre', 'penal']).toContain(plan.plays.at(-1)!.type);
      expect(plan.rivalGoals.length).toBeLessThanOrEqual(4);
    }
  });
});

describe('levels and kits', () => {
  it('has 12 levels that can be beaten with the kicks given', () => {
    expect(LEVELS).toHaveLength(12);
    for (const l of LEVELS) {
      expect(l.kicks).toBeGreaterThanOrEqual(5);
      expect(l.kicks).toBeLessThanOrEqual(10);
      const best = l.goal.type === 'goles' ? l.kicks : l.kicks * (150 + Math.max(0, ...(l.rings ?? []).map((r) => r.points)));
      expect(best).toBeGreaterThan(l.goal.n * 1.4);
      expect(starsFor(l, l.goal.n, 0)).toBe(1);
      expect(starsFor(l, l.goal.n - 1, 5)).toBe(0);
    }
  });

  it('never dresses both teams, or the keeper, alike', () => {
    for (const a of TEAMS)
      for (const b of TEAMS) {
        const away = rivalKit(a.kit, b.kit);
        expect(away.base).not.toBe(a.kit.base);
        expect([a.kit.base, away.base]).not.toContain(keeperKit(a.kit, away).base);
      }
  });
});

describe('save', () => {
  it('survives garbage and unknown items', () => {
    expect(sanitize(null)).toEqual(fresh());
    expect(sanitize('x')).toEqual(fresh());
    const s = sanitize({ v: 1, coins: -5, owned: { kit: ['nope', 'dorada'] }, equipped: { kit: 'dorada', ball: 'oro' }, levels: [{ stars: 2 }] });
    expect(s.coins).toBe(0);
    expect(s.owned.kit).toEqual(['debut', 'dorada']);
    expect(s.equipped.kit).toBe('dorada');
    expect(s.equipped.ball).toBe('clasica');
    expect(s.levels[0]).toEqual({ stars: 2, best: 0 });
    expect(s.levels).toHaveLength(12);
  });
});
