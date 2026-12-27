import { describe, expect, it } from 'vitest';
import { graphicsFor, isMobile, STEPS } from '../src/core/profile';
import { Shelf } from '../src/core/shelf';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

describe('perfil gráfico', () => {
  it('reconoce teléfonos y tabletas, también el iPad que se presenta como Mac', () => {
    expect(isMobile({ userAgent: IPHONE, maxTouchPoints: 5 }, true)).toBe(true);
    expect(isMobile({ userAgent: IPHONE, maxTouchPoints: 5 }, false)).toBe(true);
    expect(isMobile({ userAgent: MAC, maxTouchPoints: 5 }, false)).toBe(true);
    expect(isMobile({ userAgent: MAC, maxTouchPoints: 0 }, false)).toBe(false);
  });

  it('en un iPhone arranca liviano', () => {
    const g = graphicsFor(true, 3);
    expect(g.antialias).toBe(false);
    expect(g.ratios[0]).toBe(1.5);
    expect(g.shadow.size).toBe(512);
    const desk = graphicsFor(false, 2);
    expect(g.crowd).toBeLessThan(desk.crowd);
    expect(g.tufts).toBeLessThan(desk.tufts);
  });

  it('en la computadora no cambia nada', () => {
    const g = graphicsFor(false, 2);
    expect(g).toMatchObject({ antialias: true, shadow: { size: 2048 }, crowd: 0.9, tufts: 2200 });
    expect(g.ratios[0]).toBe(2);
  });

  it('cada escalón cuesta menos que el anterior, o lo mismo', () => {
    for (const mobile of [true, false])
      for (const dpr of [1, 1.25, 2, 3]) {
        const { ratios } = graphicsFor(mobile, dpr);
        expect(ratios).toHaveLength(STEPS);
        ratios.forEach((r, i) => {
          expect(r).toBeGreaterThanOrEqual(1);
          if (i) expect(r).toBeLessThanOrEqual(ratios[i - 1]!);
        });
      }
  });
});

describe('estante', () => {
  it('no hace dos veces lo mismo y nunca tira lo que está en uso', () => {
    const dropped: string[] = [];
    let made = 0;
    const s = new Shelf<string>(2, (v) => dropped.push(v));
    const take = (k: string): string => s.take(k, () => `${k}${++made}`);
    expect(take('a')).toBe('a1');
    expect(take('a')).toBe('a1');
    take('b');
    take('c');
    s.giveBack('b');
    expect(dropped).toEqual(['b2']);
    s.giveBack('a');
    take('d');
    s.giveBack('c');
    // «a» sigue en manos de alguien.
    expect(dropped).toEqual(['b2', 'c3']);
    expect(take('a')).toBe('a1');
  });
});
