import { describe, expect, it } from 'vitest';
import { describeStrike, pullLength, readPull, readStrike, sideLength, sideToAngle, STRIKE_REACH, styleOf } from '../src/input/kick';

const PHONE = { width: 390, height: 844 };
const LYING = { width: 844, height: 390 };
const from = { x: 200, y: 520 };
const to = (dx: number, dy: number) => ({ x: from.x + dx, y: from.y + dy });

describe('step 1: the pull', () => {
  it('reads 0 to 100 as the finger goes back', () => {
    const full = pullLength(PHONE, from.y);
    const at = (k: number): number => readPull(from, to(0, full * k), PHONE).power;
    expect(readPull(from, to(0, 4), PHONE).power).toBe(0);
    expect(at(0.5)).toBeGreaterThan(0.4);
    expect(at(0.5)).toBeLessThan(0.55);
    expect(at(1)).toBeCloseTo(1, 9);
    expect(at(1.6)).toBe(1);
  });

  it('reaches full power from anywhere in the lower half, on any screen', () => {
    for (const space of [PHONE, LYING, { width: 1366, height: 768 }]) {
      for (const k of [0.5, 0.6, 0.7]) {
        const start = { x: space.width / 2, y: space.height * k };
        const edge = { x: start.x, y: space.height - 4 };
        expect(readPull(start, edge, space).power, `${space.width} ${k}`).toBe(1);
      }
    }
  });

  it('mirrors the aim when pulled, and follows the finger when pushed', () => {
    const side = sideLength(PHONE);
    expect(readPull(from, to(side / 2, 100), PHONE).side).toBeCloseTo(-0.5, 5);
    expect(readPull(from, to(side / 2, -200), PHONE)).toMatchObject({ mode: 'push' });
    expect(readPull(from, to(side / 2, -200), PHONE).side).toBeCloseTo(0.5, 5);
  });

  it('keeps aim and power apart, and the mode it started with', () => {
    const a = readPull(from, to(0, 90), PHONE);
    const b = readPull(from, to(70, 90), PHONE);
    expect(b.power).toBe(a.power);
    expect(readPull(from, to(0, -60), PHONE, 'pull')).toMatchObject({ mode: 'pull', power: 0 });
  });

  it('is finer near the centre and reaches the limit at the edge', () => {
    expect(sideToAngle(1, 0.3)).toBeCloseTo(0.3, 9);
    expect(sideToAngle(-1, 0.3)).toBeCloseTo(-0.3, 9);
    expect(sideToAngle(0.2, 0.3)).toBeLessThan(0.2 * 0.3);
    expect(sideToAngle(0.2, 0.3)).toBeGreaterThan(0.04);
  });
});

describe('step 2: the spot on the ball', () => {
  const ball = { x: 100, y: 300, r: 80 };

  it('reads right and up as positive, and never leaves the ball', () => {
    const s = readStrike(140, 260, ball);
    expect(s.x).toBeCloseTo(0.5, 5);
    expect(s.y).toBeCloseTo(0.5, 5);
    const out = readStrike(100, 900, ball);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(STRIKE_REACH, 5);
    expect(out.y).toBeLessThan(0);
  });

  it('names the kick and picks a leg swing for it', () => {
    expect(describeStrike({ x: 0, y: 0 })).toBe('Seco');
    expect(describeStrike({ x: 0.6, y: -0.4 })).toContain('izquierda');
    expect(describeStrike({ x: -0.6, y: 0.8 })).toContain('derecha');
    expect(styleOf({ x: 0, y: -0.8 })).toBe('globo');
    expect(styleOf({ x: 0, y: 0.8 })).toBe('rasante');
    expect(styleOf({ x: 0.7, y: 0 })).toBe('colocado');
    expect(styleOf({ x: -0.7, y: 0 })).toBe('tresDedos');
  });
});
