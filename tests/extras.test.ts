import { describe, expect, it } from 'vitest';
import { EXTRAS } from '../src/game/data/shop';
import { fresh, type Save, type SaveData } from '../src/game/save';
import { guideStock, stockOf } from '../src/game/stock';
import { Streak } from '../src/game/streak';
import { rewindTime } from '../src/game/tape';

/** A save that lives in memory only. */
const book = (change: Partial<SaveData> = {}): Save => {
  const data = { ...fresh(), ...change };
  return { data, update: (f: (d: SaveData) => void) => f(data) } as unknown as Save;
};

describe('what gets used up', () => {
  it('has a pack that is worth it, and something to try for free', () => {
    for (const { price, pack, gift } of Object.values(EXTRAS)) {
      expect(pack.price).toBeLessThan(price * pack.n);
      expect(gift).toBeGreaterThan(0);
    }
    expect(EXTRAS.rewinds).toMatchObject({ price: 30, pack: { n: 5, price: 120 }, gift: 1 });
  });

  it('buys one at a time, and says how far it is when it cannot', () => {
    const save = book({ coins: 45, rewinds: 0 });
    const stock = stockOf(save, 'rewinds');
    expect(stock.buy()).toBe(0);
    expect(save.data).toMatchObject({ coins: 15, rewinds: 1 });
    expect(stock.buy()).toBe(15);
    expect(save.data).toMatchObject({ coins: 15, rewinds: 1 });
  });

  it('never owes anything', () => {
    const save = book({ rewinds: 1 });
    const stock = stockOf(save, 'rewinds');
    stock.spend();
    stock.spend();
    expect(stock.count()).toBe(0);
    stock.refund();
    expect(stock.count()).toBe(1);
  });
});

describe('Guía de tiro', () => {
  it('stays automatic until the last one, and does not touch the ones bought later', () => {
    const save = book({ guides: 2 });
    const g = guideStock(save);
    expect(g.auto()).toBe(false);
    g.setAuto(true);
    g.spend();
    expect(g.auto()).toBe(true);
    g.spend();
    expect(save.data).toMatchObject({ guides: 0, autoGuide: false });
    save.data.coins = 100;
    g.buy();
    expect(g.auto()).toBe(false);
  });

  it('gives back the guide of a kick that is rewound, and the automatic mode with it', () => {
    const save = book({ guides: 1, autoGuide: true });
    const g = guideStock(save);
    g.spend();
    expect(save.data).toMatchObject({ guides: 0, autoGuide: false });
    g.refund();
    expect(save.data).toMatchObject({ guides: 1, autoGuide: true });
    // Switched off by hand, it does not come back.
    g.spend();
    g.setAuto(false);
    g.refund();
    expect(save.data).toMatchObject({ guides: 1, autoGuide: false });
  });

  it('introduces itself once, and only with something to offer', () => {
    const save = book({ guides: 0 });
    const g = guideStock(save);
    expect(g.isNew()).toBe(false);
    save.data.guides = 1;
    expect(g.isNew()).toBe(true);
    g.notice();
    expect(g.isNew()).toBe(false);
  });
});

describe('Rebobinar', () => {
  it('brings a streak back to where it was', () => {
    const s = new Streak();
    for (let i = 0; i < 4; i++) s.hit();
    const { count } = s;
    expect(s.miss()).toBe(true);
    s.restore(count);
    expect(s.fire).toBe(true);
    // Already burning: it does not catch fire twice.
    expect(s.hit()).toBe(false);
  });

  it('is quick, however long the kick was', () => {
    expect(rewindTime(10)).toBeGreaterThan(0.5);
    expect(rewindTime(300)).toBeLessThan(1.3);
  });
});
