import { describe, expect, it } from 'vitest';
import { headBall, intoGoal, LATE, swipeTarget } from '../src/game/plays/header';
import { BAR_Y, POST_X } from '../src/physics/constants';

const corner = { x: 2.6, y: 1.9 };

describe('the header', () => {
  it('goes exactly where it was aimed when it is timed right', () => {
    for (const t of [-0.07, 0, 0.07]) {
      const s = headBall(corner, t, 0.5);
      expect(s.target).toEqual(corner);
      expect(s.quality).toBe(1);
    }
  });

  it('climbs when it is early, falls short when it is late, and loses pace both ways', () => {
    const clean = headBall(corner, 0, 0.5);
    const early = headBall(corner, -0.3, 0.5);
    const late = headBall(corner, LATE - 0.02, 0.5);
    expect(early.target.y).toBeGreaterThan(BAR_Y);
    expect(late.target.y).toBeLessThan(1);
    expect(early.speed).toBeLessThan(clean.speed);
    expect(late.speed).toBeLessThan(clean.speed);
    for (const s of [early, late]) expect(Math.abs(s.target.x)).toBeLessThan(corner.x);
  });

  it('has no luck in it', () => {
    expect(headBall(corner, 0.12, 0.7)).toEqual(headBall(corner, 0.12, 0.7));
  });

  it('is hit harder after a good cross', () => {
    expect(headBall(corner, 0, 1).speed).toBeGreaterThan(headBall(corner, 0, 0).speed);
  });

  it('turns a swipe into a corner of the goal', () => {
    expect(swipeTarget(80, -60)).toMatchObject({ y: 1.95 });
    expect(swipeTarget(80, -60).x).toBeGreaterThan(2.5);
    expect(swipeTarget(-80, 10).x).toBeLessThan(-2.5);
    expect(swipeTarget(-80, 10).y).toBeLessThan(0.6);
    expect(swipeTarget(5, -90).x).toBe(0);
  });

  it('keeps every aim inside the posts', () => {
    for (const p of [{ x: 9, y: 9 }, { x: -9, y: -1 }]) {
      const q = intoGoal(p);
      expect(Math.abs(q.x)).toBeLessThan(POST_X);
      expect(q.y).toBeGreaterThan(0);
      expect(q.y).toBeLessThan(BAR_Y);
    }
  });
});
