import { describe, expect, it } from 'vitest';
import { Shootout } from '../src/game/shootout';

const play = (s: Shootout, kicks: string): Shootout => {
  for (const k of kicks) s.add(k === 'o');
  return s;
};

describe('shootout', () => {
  it('alternates kicks', () => {
    const s = new Shootout('me');
    expect(s.turn).toBe('me');
    s.add(true);
    expect(s.turn).toBe('rival');
    s.add(false);
    expect(s.turn).toBe('me');
  });

  it('ends early when it cannot be caught', () => {
    const s = play(new Shootout('me'), 'oxoxo');
    expect(s.winner).toBeNull();
    s.add(false);
    expect(s.winner).toBe('me');
  });

  it('goes to sudden death and needs a full round', () => {
    const s = play(new Shootout('rival'), 'oooooooooo');
    expect(s.suddenDeath).toBe(true);
    s.add(false);
    expect(s.winner).toBeNull();
    expect(s.stake).toBe('win');
    s.add(true);
    expect(s.winner).toBe('me');
    expect(s.score('me')).toBe(6);
  });

  it('knows when a miss loses the tie', () => {
    const s = play(new Shootout('rival'), 'ooooooooo');
    expect(s.turn).toBe('me');
    expect(s.stake).toBe('survive');
  });
});
