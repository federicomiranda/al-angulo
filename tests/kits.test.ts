import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/game/data/teams';
import { CHEST, kitCell } from '../src/world/kits';

describe('shirts painted by the cell', () => {
  it('gives Argentina clean stripes from collar to hem, the same on both halves', () => {
    const kit = TEAMS.find((t) => t.id === 'arg')!.kit;
    const row = Array.from({ length: CHEST.w }, (_, x) => kitCell(kit, x, 0, 'front'));
    expect(row).toEqual([...row].reverse());
    expect(new Set(row)).toEqual(new Set([kit.base, kit.second]));
    for (let y = 0; y < CHEST.h; y++) expect(row.every((c, x) => kitCell(kit, x, y, 'front') === c), `fila ${y}`).toBe(true);
    // No band narrower than two cells: they would shimmer from afar.
    const bands = row.join(' ').match(/(#\w+)( \1)*/g)!.map((b) => b.split(' ').length);
    expect(bands.length).toBeGreaterThanOrEqual(5);
    expect(Math.min(...bands)).toBeGreaterThanOrEqual(2);
  });

  it('only uses the colours of each kit', () => {
    for (const { id, kit } of TEAMS) {
      const palette = new Set([kit.base, kit.second, ...(kit.ribbons ?? [])]);
      for (const panel of ['front', 'back', 'side', 'sleeve'] as const)
        for (let y = 0; y < CHEST.h; y++) for (let x = 0; x < CHEST.w; x++) expect(palette.has(kitCell(kit, x, y, panel)), `${id} ${panel} ${x},${y}`).toBe(true);
    }
  });
});
