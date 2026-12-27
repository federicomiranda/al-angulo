import { describe, expect, it } from 'vitest';
import { Adaptive } from '../src/core/adaptive';

const run = (a: Adaptive, dt: number | ((i: number) => number), n: number): number[] => {
  const changes: number[] = [];
  for (let i = 0; i < n; i++) if (a.frame(typeof dt === 'number' ? dt : dt(i))) changes.push(i);
  return changes;
};

describe('calidad adaptativa', () => {
  it('no toca nada a 60 cuadros por segundo', () => {
    const a = new Adaptive(4, 0);
    expect(run(a, 1 / 60, 2000)).toEqual([]);
    expect(a.level).toBe(0);
  });

  it('baja un escalón dentro de los 45 cuadros de caer por debajo de 50', () => {
    const a = new Adaptive(4, 0);
    run(a, 1 / 60, 200);
    // 40 por segundo.
    const [first] = run(a, 1 / 40, 60);
    expect(first).toBeLessThan(45);
    expect(a.level).toBe(1);
  });

  it('perdona un tirón suelto y una carga larga', () => {
    const a = new Adaptive(4, 0);
    run(a, 1 / 60, 100);
    expect(run(a, (i) => (i % 40 === 0 ? 0.1 : 1 / 60), 200)).toEqual([]);
    expect(run(a, (i) => (i === 0 ? 2 : 1 / 60), 100)).toEqual([]);
  });

  it('se queda donde el juego ya va bien', () => {
    const a = new Adaptive(4, 0);
    // Cada escalón ahorra tiempo de verdad: con dos alcanza.
    for (let i = 0; i < 400; i++) a.frame([1 / 38, 1 / 45, 1 / 60, 1 / 60, 1 / 60][a.level]!);
    expect(a.level).toBe(2);
  });

  it('con la pantalla limitada a 30, no sacrifica la imagen para nada', () => {
    const a = new Adaptive(4, 0);
    run(a, 1 / 30, 600);
    expect(a.level).toBe(1);
    expect(run(a, 1 / 30, 600)).toEqual([]);
  });

  it('da una segunda oportunidad, pero no para siempre', () => {
    const a = new Adaptive(4, 0);
    let ups = 0;
    let before = 0;
    for (let i = 0; i < 12000; i++) {
      if (!a.frame(a.level === 0 ? 1 / 40 : 1 / 60)) continue;
      if (a.level < before) ups++;
      before = a.level;
    }
    expect(ups).toBe(2);
    expect(a.level).toBe(1);
  });
});
