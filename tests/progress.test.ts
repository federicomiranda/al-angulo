import { describe, expect, it } from 'vitest';
import { DIVISIONS, ME, ROUNDS, createCareer, finishMatch, finishSeason, nextRival, planMatch, restoreCareer, rivalsOf, sorted } from '../src/game/career';
import { createCup, cupLevel, finishRound, myMatch, rivalOf } from '../src/game/cup';
import { LEVELS } from '../src/game/data/levels';
import { CLIMAX, SITUATIONS, mirrored } from '../src/game/data/situations';
import { TEAMS, keeperKit, kitGap, rivalKit } from '../src/game/data/teams';
import { drawTells } from '../src/game/plays/defend';
import { fresh, sanitize } from '../src/game/save';

describe('cup', () => {
  it('is played by the sixteen national teams', () => {
    const names = TEAMS.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Argentina', 'Brasil', 'Uruguay', 'Colombia', 'Francia', 'España', 'Inglaterra', 'Alemania',
        'Italia', 'Portugal', 'Croacia', 'Países Bajos', 'Japón', 'Marruecos', 'México', 'Estados Unidos',
      ]),
    );
    expect(TEAMS).toHaveLength(16);
    for (const { id } of TEAMS) {
      const ids = createCup(id, 42).rounds[0]!.flatMap((m) => [m.a, m.b]);
      expect(new Set(ids)).toEqual(new Set(TEAMS.map((t) => t.id)));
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
    let c = createCareer('arg', 11);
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
    let c = { ...createCareer('arg', 5), division: 0 };
    for (let i = 0; i < ROUNDS; i++) c = finishMatch(c, 0, 5);
    expect(finishSeason(c).career.division).toBe(0);
    const top = { ...createCareer('arg', 5), division: DIVISIONS.length - 1, best: DIVISIONS.length - 1 };
    expect(finishSeason(top).career.division).toBe(DIVISIONS.length - 1);
  });

  it('never sends your own country as the rival', () => {
    for (const t of TEAMS)
      DIVISIONS.forEach((_, d) => {
        const rivals = rivalsOf(t.id, d);
        expect(rivals).toHaveLength(ROUNDS);
        expect(rivals.map((r) => r.id)).not.toContain(t.id);
      });
  });

  it('plans plays in order and ends in stoppage time', () => {
    for (let seed = 0; seed < 200; seed++) {
      const plan = planMatch({ ...createCareer('arg', seed), division: seed % DIVISIONS.length });
      const minutes = plan.plays.map((p) => p.minute);
      expect([...minutes].sort((a, b) => a - b)).toEqual(minutes);
      expect(minutes.at(-1)).toBeGreaterThanOrEqual(90);
      expect(CLIMAX.map((s) => s.id)).toContain(plan.plays.at(-1)!.situation.id);
      expect(plan.rivalGoals.length).toBeLessThanOrEqual(4);
    }
  });

  it('does not repeat a pass within a season', () => {
    for (let seed = 0; seed < 60; seed++) {
      let c = { ...createCareer('arg', seed), division: 1 + (seed % (DIVISIONS.length - 1)) };
      const passes: string[] = [];
      for (let i = 0; i < ROUNDS; i++) {
        passes.push(...planMatch(c).plays.filter((p) => p.situation.play.kind === 'pase').map((p) => p.situation.id));
        c = finishMatch(c, 1, 0);
      }
      expect(passes).toHaveLength(ROUNDS * 2);
      expect(new Set(passes).size).toBeGreaterThanOrEqual(Math.min(ROUNDS * 2, SITUATIONS.filter((s) => s.play.kind === 'pase' && s.tier <= c.division).length));
    }
  });
});

describe('situations', () => {
  const all = [...SITUATIONS, ...CLIMAX];
  it('has at least 20 different ones, spread over the divisions', () => {
    expect(all.length).toBeGreaterThanOrEqual(20);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.name)).size).toBe(all.length);
    const passes = SITUATIONS.filter((s) => s.play.kind === 'pase');
    expect(passes.length).toBeGreaterThanOrEqual(15);
    for (let d = 0; d < 4; d++) expect(all.some((s) => s.tier === d)).toBe(true);
    const finishes = new Set(passes.map((s) => s.play.kind === 'pase' && s.play.finish));
    expect(finishes).toEqual(new Set(['control', 'primera', 'cabeza', 'pared']));
  });

  it('stays on the pitch, and its mirror image too', () => {
    for (const s of all.flatMap((x) => [x, mirrored(x)])) {
      if (s.play.kind === 'atajar') continue;
      const spots = s.play.kind === 'tiro' ? [s.play.ball] : [s.play.ball, s.play.runner.from, ...s.play.runner.path, ...s.play.guards];
      for (const p of spots) {
        expect(Math.abs(p.x), s.id).toBeLessThan(27.5);
        expect(p.z, s.id).toBeGreaterThan(0.5);
        expect(p.z, s.id).toBeLessThan(75);
      }
    }
  });

  it('shows who is coming for the ball in every pass of open play, and nobody in dead balls', () => {
    for (const s of all) {
      if (s.play.kind !== 'pase') continue;
      const always = s.play.guards.filter((g) => g.role === 'presiona' && g.from === undefined).length;
      expect(always, s.id).toBe(s.play.still ? 0 : 1);
    }
  });

  it('covers the five plays: wing cross, through ball, overlap, cutback and wall pass', () => {
    const passes = new Map(all.flatMap((s) => (s.play.kind === 'pase' ? [[s.id, s.play] as const] : [])));
    expect(passes.get('segundopalo')).toMatchObject({ finish: 'cabeza' });
    expect(Math.abs(passes.get('segundopalo')!.ball.x)).toBeGreaterThan(12);
    expect(passes.get('filtrado')).toMatchObject({ finish: 'control' });
    // The one who overlaps starts behind the ball and ends up ahead of it, further out.
    const lap = passes.get('lateral')!;
    expect(lap.runner.from.z).toBeGreaterThan(lap.ball.z);
    expect(lap.runner.path.at(-1)!.z).toBeLessThan(lap.ball.z);
    expect(lap.runner.path[0]!.x).toBeGreaterThan(lap.ball.x);
    // A cutback goes away from the goal line.
    const back = passes.get('centroatras')!;
    expect(back.runner.path.at(-1)!.z).toBeGreaterThan(back.ball.z);
    expect(passes.get('pared')).toMatchObject({ finish: 'pared' });
    expect(passes.get('pared')!.back).toBeDefined();
  });
});

describe('kits', () => {
  it('never dresses both teams, or the keeper, alike', () => {
    for (const a of TEAMS)
      for (const b of TEAMS) {
        const away = rivalKit(a.kit, b);
        expect(kitGap(a.kit, away), `${a.id} ${b.id}`).toBeGreaterThan(100);
        const keeper = keeperKit(a.kit, away);
        expect(kitGap(keeper, a.kit), `${a.id} ${b.id}`).toBeGreaterThan(60);
        expect(kitGap(keeper, away), `${a.id} ${b.id}`).toBeGreaterThan(60);
      }
  });
});

describe('body language of the rival kicker', () => {
  const N = 6000;
  const share = (level: number, read: (t: ReturnType<typeof drawTells>) => number): { right: number; shown: number } => {
    let right = 0;
    let shown = 0;
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1;
      const v = read(drawTells(level, side, false));
      if (v !== 0) shown++;
      if (v === side) right++;
    }
    return { right: right / shown, shown: shown / N };
  };

  it('is a hint in the first round and never a sure thing', () => {
    const glance = share(0.16, (t) => t.glance);
    expect(glance.right).toBeGreaterThan(0.55);
    expect(glance.right).toBeLessThan(0.8);
    expect(glance.shown).toBeLessThan(0.8);
    expect(share(0.16, (t) => t.hips).right).toBeLessThan(0.92);
  });

  it('lies with the eyes in the final', () => {
    expect(share(0.85, (t) => t.glance).right).toBeLessThan(0.5);
    expect(share(0.85, (t) => t.hips).right).toBeLessThan(0.75);
  });
});

describe('save', () => {
  it('survives garbage and unknown items', () => {
    expect(sanitize(null)).toEqual(fresh());
    expect(sanitize('x')).toEqual(fresh());
    const s = sanitize({ v: 1, coins: -5, owned: { kit: ['nope', 'dorada'] }, equipped: { kit: 'dorada', ball: 'oro' }, levels: [{ stars: 2 }, { mask: 6 }, { mask: 5, best: 3 }], skills: { rosca: 99 }, eyes: -4, feats: { palo: 2.7 }, daily: { won: ['nada'], streak: 'x' } });
    expect(s.coins).toBe(0);
    expect(s.owned.kit).toEqual(['debut', 'dorada']);
    expect(s.equipped.kit).toBe('dorada');
    expect(s.equipped.ball).toBe('clasica');
    expect(s.levels[0]).toEqual({ mask: 3, best: 0 });
    // Stars without passing the level are not worth anything.
    expect(s.levels[1]!.mask).toBe(0);
    expect(s.levels[2]).toEqual({ mask: 5, best: 3 });
    expect(s.skills).toEqual({ potencia: 0, rosca: 5, control: 0, reflejos: 0 });
    expect(s.guides).toBe(0);
    expect(s.rewinds).toBe(fresh().rewinds);
    expect(s.autoGuide).toBe(false);
    expect(s.feats.palo).toBe(2);
    expect(s.daily).toEqual(fresh().daily);
    expect(s.levels).toHaveLength(LEVELS.length);
  });

  it('keeps the stars, coins and titles from the time of the clubs', () => {
    const old = {
      v: 1,
      coins: 340,
      team: 'ribera',
      cups: 2,
      cup: { team: 'ribera', seed: 1, round: 0, status: 'on', rounds: [[{ a: 'ribera', b: 'otro' }]] },
      levels: Array.from({ length: 12 }, () => ({ stars: 3, best: 4 })),
      career: { name: 'Fulano', division: 2, best: 2, season: 4, round: 3, seed: 9, rep: 210, titles: 1, table: [{ id: 'ribera', pts: 3, gf: 1, ga: 0, played: 1 }] },
    };
    const s = sanitize(old);
    expect(s).toMatchObject({ coins: 340, cups: 2, team: 'arg', cup: null });
    expect(s.levels.filter((l) => l.mask === 7)).toHaveLength(12);
    expect(s.levels).toHaveLength(30);
    expect(s.career).toMatchObject({ division: 2, best: 2, season: 4, round: 0, rep: 210, titles: 1 });
    expect(TEAMS.map((t) => t.id)).toContain(s.career!.team);
  });

  it('gives everything new to whoever comes back, and keeps what they were wearing', () => {
    const s = sanitize({ v: 1, coins: 50, owned: { stadium: ['sol', 'noche'], ball: ['clasica'] }, equipped: { stadium: 'noche' } });
    expect(s.equipped.stadium).toBe('noche');
    expect(s.owned.stadium).toEqual(['potrero', 'sol', 'noche']);
    expect(s.guides).toBe(3);
    expect(s.rewinds).toBe(1);
    expect(s.seen.guide).toBe(false);
    expect(s.survival.best).toBe(0);
    expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('turns every "Ojo de Halcón" into a "Guía de tiro"', () => {
    expect(sanitize({ v: 1, eyes: 11 }).guides).toBe(11);
    expect(sanitize({ v: 1, eyes: 0 }).guides).toBe(0);
    // Once it has been written with the new name, the old one says nothing.
    expect(sanitize({ v: 1, eyes: 11, guides: 2, rewinds: 0, autoGuide: true })).toMatchObject({ guides: 2, rewinds: 0, autoGuide: true });
    expect(sanitize({ v: 1, eyes: 11 })).not.toHaveProperty('eyes');
    expect(sanitize({ v: 1, guides: 'x', rewinds: -3 })).toMatchObject({ guides: 3, rewinds: 0 });
  });

  it('brings back a career in progress exactly as it was', () => {
    const c = finishMatch(createCareer('uru', 77), 2, 1);
    expect(restoreCareer(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
});
