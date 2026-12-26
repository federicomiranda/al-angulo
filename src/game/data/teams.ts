export type Pattern =
  | 'solid'
  | 'stripes'
  | 'pinstripes'
  | 'hoops'
  | 'sash'
  | 'band'
  | 'halves'
  | 'checks'
  | 'chevron'
  | 'rays'
  | 'scales'
  | 'tape'
  | 'flag';

export interface Kit {
  pattern: Pattern;
  base: string;
  second: string;
  shorts: string;
  socks: string;
  number: string;
  /** Collar, cuffs and the turnover of the socks. */
  trim: string;
  /** Three ribbons across the chest: `flag` bends them, `tape` lays them flat. */
  ribbons?: readonly [string, string, string];
}

export interface Team {
  id: string;
  name: string;
  short: string;
  /** 1..5: only matters for the bracket and the AI. */
  rating: number;
  kit: Kit;
  away: Kit;
}

const kit = (pattern: Pattern, base: string, second: string, shorts: string, socks: string, number: string, trim: string, ribbons?: Kit['ribbons']): Kit => ({
  pattern,
  base,
  second,
  shorts,
  socks,
  number,
  trim,
  ...(ribbons ? { ribbons } : {}),
});
/** One-colour shirt, the usual thing for a change kit. */
const plain = (base: string, trim: string, shorts: string, socks: string, number: string): Kit => kit('solid', base, base, shorts, socks, number, trim);

const team = (id: string, name: string, short: string, rating: number, home: Kit, away: Kit): Team => ({ id, name, short, rating, kit: home, away });

const BLACK = '#17181d';
const WHITE = '#ffffff';

/** Sixteen national teams, dressed as anyone would draw them from memory. */
export const TEAMS: readonly Team[] = [
  team('arg', 'Argentina', 'ARG', 5, kit('stripes', WHITE, '#6fbbe8', BLACK, WHITE, BLACK, WHITE), plain('#1f2558', '#6fbbe8', '#1f2558', '#1f2558', WHITE)),
  team('bra', 'Brasil', 'BRA', 5, plain('#ffd91f', '#0d8f47', '#2350b8', WHITE, '#0c7a3d'), plain('#2350b8', '#ffd91f', WHITE, '#2350b8', WHITE)),
  team('uru', 'Uruguay', 'URU', 4, plain('#58b2e4', WHITE, BLACK, BLACK, BLACK), plain(WHITE, '#58b2e4', WHITE, WHITE, BLACK)),
  team('col', 'Colombia', 'COL', 4, plain('#fbcf1c', '#c8102e', '#1d3a8a', '#c8102e', '#1d2f6f'), plain('#1b2a5e', '#fbcf1c', '#1b2a5e', '#1b2a5e', '#fbcf1c')),
  team('fra', 'Francia', 'FRA', 5, plain('#223474', '#e3303a', WHITE, '#d3222a', WHITE), plain(WHITE, '#223474', '#223474', WHITE, '#223474')),
  team('esp', 'España', 'ESP', 5, plain('#c8142b', '#f7c325', '#1b2a55', '#1b2a55', '#f7c325'), plain('#f3ecc4', '#c8142b', '#f3ecc4', '#f3ecc4', '#a31024')),
  team('ing', 'Inglaterra', 'ING', 5, plain(WHITE, '#1c2c5b', '#1c2c5b', WHITE, '#1c2c5b'), plain('#c3202f', WHITE, WHITE, '#c3202f', WHITE)),
  team('ale', 'Alemania', 'ALE', 4, kit('flag', WHITE, BLACK, BLACK, WHITE, BLACK, BLACK, [BLACK, '#d3222a', '#f3c019']), plain('#24252b', '#d3222a', '#24252b', '#24252b', '#f3c019')),
  team('ita', 'Italia', 'ITA', 4, plain('#1a5fc2', WHITE, WHITE, '#1a5fc2', WHITE), plain(WHITE, '#1a5fc2', '#1a5fc2', WHITE, '#1a5fc2')),
  team('por', 'Portugal', 'POR', 4, plain('#c01f2f', '#0b6b3a', '#0b6b3a', '#c01f2f', '#f5d469'), plain(WHITE, '#0b6b3a', WHITE, WHITE, '#c01f2f')),
  team('cro', 'Croacia', 'CRO', 4, kit('checks', WHITE, '#d8232f', WHITE, '#1d4fb0', '#1d4fb0', '#1d4fb0'), kit('checks', '#1b2a55', '#26397a', '#1b2a55', '#1b2a55', WHITE, '#d8232f')),
  team('hol', 'Países Bajos', 'PBA', 4, plain('#f36b21', BLACK, WHITE, '#f36b21', BLACK), plain('#1f56b5', '#f36b21', '#1f56b5', '#1f56b5', WHITE)),
  team('jap', 'Japón', 'JAP', 3, kit('rays', '#1f349b', '#2843b4', WHITE, '#1f349b', WHITE, WHITE), plain(WHITE, '#d3222a', '#1f349b', WHITE, '#1f349b')),
  team('mar', 'Marruecos', 'MAR', 4, plain('#c1272d', '#0a7a48', '#0a7a48', '#c1272d', WHITE), plain(WHITE, '#0a7a48', WHITE, WHITE, '#c1272d')),
  team('mex', 'México', 'MEX', 3, plain('#0b7a4b', WHITE, WHITE, '#c8102e', WHITE), plain('#f1eadb', '#7c1f2d', '#7c1f2d', '#f1eadb', '#7c1f2d')),
  team('usa', 'Estados Unidos', 'EEUU', 3, kit('hoops', WHITE, '#c8283c', '#1d2b57', WHITE, '#1d2b57', '#1d2b57'), plain('#1d2b57', '#c8283c', '#1d2b57', '#1d2b57', WHITE)),
];

export const isTeam = (id: unknown): id is string => TEAMS.some((t) => t.id === id);
export const teamById = (id: string): Team => TEAMS.find((t) => t.id === id) ?? TEAMS[0]!;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const gap = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The colour a shirt leaves in the eye from afar, pattern included. */
function tone(k: Kit): Rgb {
  const share = k.pattern === 'stripes' || k.pattern === 'checks' || k.pattern === 'hoops' || k.pattern === 'halves' ? 0.45 : 0;
  const a = rgb(k.base);
  const b = rgb(k.second);
  return [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * share) as Rgb;
}
export const kitGap = (a: Kit, b: Kit): number => gap(tone(a), tone(b));

const NEUTRAL: Kit = plain('#2e6f73', '#f1eadb', '#2e6f73', '#2e6f73', '#f1eadb');

/** What the rival wears: the first shirt that nobody could confuse with mine. */
export function rivalKit(mine: Kit, rival: Pick<Team, 'kit' | 'away'>): Kit {
  if (kitGap(mine, rival.kit) > 120) return rival.kit;
  return kitGap(mine, rival.away) > 120 ? rival.away : NEUTRAL;
}

const KEEPER_KITS: readonly Kit[] = [
  plain('#f0a02e', '#3a2a18', '#f0a02e', '#f0a02e', '#3a2a18'),
  plain('#8a5bd6', '#2c1c52', '#8a5bd6', '#8a5bd6', '#ffffff'),
  plain('#e4689f', '#4e1534', '#e4689f', '#e4689f', '#ffffff'),
  plain('#3dbfc4', '#0d4145', '#3dbfc4', '#3dbfc4', '#0d4145'),
  plain('#d7dbe0', '#33363f', '#d7dbe0', '#d7dbe0', '#33363f'),
];

/** Keeper shirt that stands out from both teams and from the grass. */
export function keeperKit(own: Kit, other: Kit): Kit {
  const grass: Rgb = [62, 140, 80];
  let best = KEEPER_KITS[0]!;
  let bestGap = -1;
  for (const k of KEEPER_KITS) {
    const t = tone(k);
    const g = Math.min(gap(t, tone(own)), gap(t, tone(other)), gap(t, grass));
    if (g > bestGap) {
      bestGap = g;
      best = k;
    }
  }
  return best;
}
