import { describe, expect, it } from 'vitest';
import { readSwipe, type SwipePoint } from '../src/input/curve';

const REF = 260;
/** Parabolic swipe going up `len` goal-lengths with a sideways bulge. */
const swipe = (len: number, seconds: number, bulge = 0, dx = 0, n = 24): SwipePoint[] =>
  Array.from({ length: n }, (_, i) => {
    const k = i / (n - 1);
    return {
      x: 200 + dx * k + bulge * len * REF * 4 * k * (1 - k),
      y: 700 - len * REF * k,
      t: seconds * k,
    };
  });

describe('swipe reader', () => {
  it('ignores taps and swipes towards the player', () => {
    expect(readSwipe(swipe(0.05, 0.1), REF).valid).toBe(false);
    expect(readSwipe(swipe(-0.8, 0.2), REF).valid).toBe(false);
  });

  it('gives more power to faster swipes', () => {
    const slow = readSwipe(swipe(1, 1), REF).power;
    const mid = readSwipe(swipe(1, 0.42), REF).power;
    const fast = readSwipe(swipe(1, 0.18), REF).power;
    expect(slow).toBeLessThan(0.25);
    expect(mid).toBeGreaterThan(0.45);
    expect(mid).toBeLessThan(0.75);
    expect(fast).toBeGreaterThan(0.9);
  });

  it('reads the bend direction and amount', () => {
    expect(readSwipe(swipe(1, 0.4), REF).curl).toBeCloseTo(0, 5);
    const right = readSwipe(swipe(1, 0.4, 0.12), REF).curl;
    const left = readSwipe(swipe(1, 0.4, -0.12), REF).curl;
    expect(right).toBeGreaterThan(0.3);
    expect(left).toBeCloseTo(-right, 5);
    expect(readSwipe(swipe(1, 0.4, 0.3), REF).curl).toBeGreaterThan(right);
  });

  it('reads the same shot at 60 Hz and 120 Hz', () => {
    const a = readSwipe(swipe(1, 0.4, 0.15, 60, 24), REF);
    const b = readSwipe(swipe(1, 0.4, 0.15, 60, 48), REF);
    expect(a.curl).toBeCloseTo(b.curl, 1);
    expect(a.power).toBeCloseTo(b.power, 1);
  });

  it('does not lose power when the finger rests before lifting', () => {
    const pts = swipe(1, 0.3);
    const last = pts[pts.length - 1]!;
    const held = [...pts, { ...last, t: last.t + 0.5 }];
    expect(readSwipe(held, REF).power).toBeCloseTo(readSwipe(pts, REF).power, 2);
  });
});
