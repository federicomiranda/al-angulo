import { describe, expect, it } from 'vitest';
import { zoneOfKey } from '../src/input/keys';
import { zoneCenter, zoneOf } from '../src/game/plays/defend';
import { fresh, sanitize } from '../src/game/save';
import type { ZoneId } from '../src/ui/hud';

const ZONES: ZoneId[] = [0, 1, 2, 3, 4, 5];

describe('the six zones', () => {
  it('sends each panel to its own part of the goal', () => {
    for (const z of ZONES) {
      const c = zoneCenter(z);
      expect(zoneOf(c.x, c.y), `zona ${z}`).toBe(z);
    }
  });

  it('is seen from behind the net: the left of the screen is world +x', () => {
    expect(zoneCenter(0).x).toBeGreaterThan(2);
    expect(zoneCenter(2).x).toBeLessThan(-2);
    expect(zoneCenter(1).x).toBeCloseTo(0);
    expect(zoneCenter(0).y).toBeGreaterThan(zoneCenter(3).y + 1);
  });

  it('answers to 1-6 and to QWE/ASD in the same order', () => {
    expect(['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].map(zoneOfKey)).toEqual(ZONES);
    expect(['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD'].map(zoneOfKey)).toEqual(ZONES);
    expect(zoneOfKey('KeyZ')).toBeNull();
  });
});

describe('the choice between panels and free taps', () => {
  it('starts with the panels, is remembered, and survives nonsense', () => {
    expect(fresh().keeper).toBe('zonas');
    expect(sanitize({ v: 1, keeper: 'libre' }).keeper).toBe('libre');
    expect(sanitize({ v: 1, keeper: 'otra' }).keeper).toBe('zonas');
    // Saves from before the option existed.
    expect(sanitize({ v: 1, coins: 10 }).keeper).toBe('zonas');
  });
});
