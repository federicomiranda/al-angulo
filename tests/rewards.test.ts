import { describe, expect, it } from 'vitest';
import { BASE_COINS, FEATS, MAX_MULT, coinsFor, goalFeats, multOf, readMiss, saveFeats, type GoalFacts, type MissFacts } from '../src/game/feats';
import { SKILL_MAX, SKILL_PRICES, noSkills, playerStats, reachOf } from '../src/game/skills';
import { FIRE_AT, Streak } from '../src/game/streak';
import { BALLS, BOOTS, KITS, STADIUM_ITEMS } from '../src/game/data/shop';
import { LEVELS } from '../src/game/data/levels';
import { BASE_STATS, kickSpeed, launchKick, tremble } from '../src/input/kick';

const plain: GoalFacts = { at: { x: 0.6, y: 1 }, wood: false, penalty: false, power: 0.8, strike: { x: 0, y: -0.2 }, wall: null };

describe('excellent goals', () => {
  it('leaves a plain goal as a plain goal', () => {
    expect(goalFeats(plain)).toEqual([]);
    expect(coinsFor([], false)).toBe(BASE_COINS);
  });

  it('knows the top corners, off the frame and in, and around the wall', () => {
    expect(goalFeats({ ...plain, at: { x: 3.1, y: 2 } })).toEqual(['angulo']);
    expect(goalFeats({ ...plain, at: { x: -3.1, y: 2 } })).toEqual(['angulo']);
    expect(goalFeats({ ...plain, at: { x: 3.1, y: 0.5 } })).toEqual([]);
    expect(goalFeats({ ...plain, wood: true })).toEqual(['palo']);
    // Out by the right end and back to the left.
    expect(goalFeats({ ...plain, wall: { outside: 0.3, side: 1, bend: -2 } })).toEqual(['rosca']);
    expect(goalFeats({ ...plain, wall: { outside: 0.3, side: 1, bend: 2 } })).toEqual([]);
    expect(goalFeats({ ...plain, wall: { outside: -0.4, side: 1, bend: -2 } })).toEqual([]);
    expect(goalFeats({ ...plain, wall: { outside: 0.3, side: 1, bend: -0.5 } })).toEqual([]);
  });

  it('only calls it a Panenka from the spot, soft, lofted and down the middle', () => {
    const chip: GoalFacts = { ...plain, penalty: true, power: 0.45, strike: { x: 0, y: -0.8 }, at: { x: 0.2, y: 1.4 } };
    expect(goalFeats(chip)).toEqual(['picada']);
    for (const no of [{ penalty: false }, { power: 0.8 }, { strike: { x: 0, y: 0 } }, { at: { x: 2.8, y: 1.4 } }]) expect(goalFeats({ ...chip, ...no })).toEqual([]);
  });

  it('pays what the brief says, and twice that on fire', () => {
    expect([FEATS.angulo.mult, FEATS.palo.mult, FEATS.rosca.mult, FEATS.picada.mult, FEATS.atajadon.mult]).toEqual([2, 3, 2, 2, 2]);
    expect(coinsFor(['palo'], false)).toBe(BASE_COINS * 3);
    expect(coinsFor(['palo'], true)).toBe(BASE_COINS * 6);
    expect(multOf(['palo', 'angulo', 'rosca'])).toBe(MAX_MULT);
  });

  it('keeps the great save for fingertips next to a post', () => {
    const save = { stretch: 0.9, hands: true, target: { x: 2.9, y: 1.8 } };
    expect(saveFeats(save)).toEqual(['atajadon']);
    expect(saveFeats({ ...save, stretch: 0.2 })).toEqual([]);
    expect(saveFeats({ ...save, target: { x: 0.5, y: 1 } })).toEqual([]);
  });
});

describe('En Llamas', () => {
  it('lights up at the third in a row, once, and goes out with a miss', () => {
    const s = new Streak();
    expect([s.hit(), s.hit()]).toEqual([false, false]);
    expect(s.fire).toBe(false);
    expect(s.hit()).toBe(true);
    expect(s.fire).toBe(true);
    expect(s.hit()).toBe(false);
    expect(s.count).toBe(FIRE_AT + 1);
    expect(s.miss()).toBe(true);
    expect(s.fire).toBe(false);
    expect(s.miss()).toBe(false);
  });
});

describe('misses', () => {
  const miss: MissFacts = { kind: 'afuera', at: { x: 0, y: 2.8 }, power: 0.7, strike: { x: 0, y: -0.5 } };
  it('says what happened and how close it was', () => {
    expect(readMiss({ ...miss, kind: 'travesano' }).title).toBe('¡Travesaño!');
    expect(readMiss({ ...miss, kind: 'atajada', finger: true }).title).toBe('Te la sacó con la yema');
    expect(readMiss({ ...miss, kind: 'barrera', height: 1.9, needed: 2.05 })).toMatchObject({ title: 'Faltó un toque de altura', note: 'La barrera la peinó por 15 cm', near: true });
    expect(readMiss({ ...miss, at: { x: 0, y: 2.79 } })).toMatchObject({ note: 'Se fue por 20 cm', near: true });
    expect(readMiss({ ...miss, at: { x: -4, y: 1 } }).note).toMatch(/a la izquierda$/);
    expect(readMiss({ ...miss, at: { x: 7, y: 1 } })).toMatchObject({ title: '¡Afuera!', near: false });
    expect(readMiss({ ...miss, at: null }).title).toBe('Se quedó corta');
  });

  it('always has a title and something to try next', () => {
    for (const kind of ['palo', 'travesano', 'atajada', 'barrera', 'afuera'] as const)
      for (const at of [null, { x: 0, y: 1 }, { x: 3.6, y: 0.4 }, { x: -5, y: 1 }, { x: 1, y: 6 }])
        for (const power of [0.3, 0.9])
          for (const finger of [true, false]) {
            const m = readMiss({ ...miss, kind, at, power, finger });
            expect(m.title.length).toBeGreaterThan(4);
            expect(m.note.length).toBeGreaterThan(4);
            expect(`${m.title}${m.note}`).not.toMatch(/NaN|undefined|Infinity/);
          }
  });
});

describe('training', () => {
  const top = { potencia: SKILL_MAX, rosca: SKILL_MAX, control: SKILL_MAX, reflejos: SKILL_MAX };

  it('starts from the boots and gets better with each level', () => {
    expect(playerStats(BASE_STATS, noSkills())).toEqual(BASE_STATS);
    expect(reachOf(noSkills())).toBe(1);
    let last = playerStats(BASE_STATS, noSkills());
    for (let n = 1; n <= SKILL_MAX; n++) {
      const now = playerStats(BASE_STATS, { potencia: n, rosca: n, control: n, reflejos: n });
      expect(now.power).toBeGreaterThan(last.power);
      expect(now.curl).toBeGreaterThan(last.curl);
      expect(now.precision).toBeGreaterThan(last.precision);
      last = now;
    }
  });

  it('shows on the ball: faster at the top, more curl, less trembling', () => {
    const best = playerStats(BASE_STATS, top);
    expect(kickSpeed(1, best)).toBeGreaterThan(kickSpeed(1, BASE_STATS) + 1);
    const side = (s: typeof best): number => Math.abs(launchKick({ power: 0.7, az: 0 }, { x: 0.8, y: -0.4 }, 0, s).spin.side);
    expect(side(best)).toBeGreaterThan(side(BASE_STATS) * 1.15);
    const swing = (s: typeof best): number => Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(tremble(0.98, i / 40, s))));
    expect(swing(best)).toBeLessThan(swing(BASE_STATS) * 0.6);
  });

  it('has a ceiling, even with the best boots of the shop', () => {
    for (const b of BOOTS) {
      const s = playerStats(b.stats, top);
      expect(s.power).toBeLessThanOrEqual(1.15);
      expect(s.curl).toBeLessThanOrEqual(1.35);
      expect(s.precision).toBeLessThanOrEqual(2.8);
    }
    expect(reachOf(top)).toBeLessThan(1.2);
  });

  it('costs more each time', () => {
    expect(SKILL_PRICES).toHaveLength(SKILL_MAX);
    expect([...SKILL_PRICES].sort((a, b) => a - b)).toEqual(SKILL_PRICES);
  });
});

describe('the locker room', () => {
  it('has the famous balls, and nothing out of reach', () => {
    const names = BALLS.map((b) => b.name).join();
    for (const n of ['Tango 78', 'Azteca', 'Teamgeist', 'Jabulani', 'Dorada']) expect(names).toContain(n);
    for (const list of [KITS, BOOTS, BALLS, STADIUM_ITEMS]) {
      expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
      expect(list.filter((i) => i.price === 0 && i.stars === 0)).toHaveLength(1);
      for (const i of list) expect(i.stars, i.name).toBeLessThanOrEqual(LEVELS.length * 3);
    }
  });
});
