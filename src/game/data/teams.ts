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
  | 'rays';

export interface Kit {
  pattern: Pattern;
  base: string;
  second: string;
  shorts: string;
  socks: string;
  number: string;
}

export interface Team {
  id: string;
  name: string;
  short: string;
  kind: 'seleccion' | 'club';
  /** 1..5: only matters for the bracket and the AI. */
  rating: number;
  kit: Kit;
}

const kit = (
  pattern: Pattern,
  base: string,
  second: string,
  shorts: string,
  socks: string,
  number = '#ffffff',
): Kit => ({ pattern, base, second, shorts, socks, number });

const nation = (id: string, name: string, short: string, rating: number, k: Kit): Team => ({
  id,
  name,
  short,
  kind: 'seleccion',
  rating,
  kit: k,
});
/** Clubs are invented, with barrio colours that any hincha will recognise. */
const club = (id: string, name: string, short: string, rating: number, k: Kit): Team => ({
  id,
  name,
  short,
  kind: 'club',
  rating,
  kit: k,
});

export const TEAMS: readonly Team[] = [
  nation('arg', 'Argentina', 'ARG', 5, kit('stripes', '#ffffff', '#6cc5f5', '#1c2a4a', '#ffffff', '#1c2a4a')),
  nation('uru', 'Uruguay', 'URU', 4, kit('solid', '#5cc0ee', '#ffffff', '#1a1c24', '#1a1c24', '#1a1c24')),
  nation('bra', 'Brasil', 'BRA', 5, kit('solid', '#ffd91a', '#12934a', '#1f5fd0', '#ffffff', '#12934a')),
  nation('fra', 'Francia', 'FRA', 5, kit('band', '#1d3fa8', '#e8323c', '#ffffff', '#e8323c')),
  nation('esp', 'España', 'ESP', 5, kit('pinstripes', '#e0202f', '#ffc21a', '#1b2d6b', '#1b2d6b', '#ffd23f')),
  nation('ing', 'Inglaterra', 'ING', 4, kit('solid', '#ffffff', '#d7263d', '#1b2d6b', '#ffffff', '#1b2d6b')),
  nation('ale', 'Alemania', 'ALE', 4, kit('chevron', '#ffffff', '#20232c', '#20232c', '#ffffff', '#20232c')),
  nation('ita', 'Italia', 'ITA', 4, kit('solid', '#1b62d8', '#ffffff', '#ffffff', '#1b62d8')),
  nation('por', 'Portugal', 'POR', 4, kit('halves', '#c9182b', '#0f7a45', '#0f7a45', '#c9182b', '#ffd23f')),
  nation('hol', 'Países Bajos', 'HOL', 4, kit('solid', '#ff7f1f', '#1b2d6b', '#ffffff', '#ff7f1f', '#1b2d6b')),
  nation('cro', 'Croacia', 'CRO', 4, kit('checks', '#ffffff', '#e8323c', '#ffffff', '#1f5fd0', '#1f5fd0')),
  nation('col', 'Colombia', 'COL', 3, kit('band', '#ffd91a', '#1f4fc4', '#1f4fc4', '#e8323c', '#1b2d6b')),
  nation('mex', 'México', 'MEX', 3, kit('rays', '#0f8a53', '#0b6b40', '#ffffff', '#e0202f')),
  nation('mar', 'Marruecos', 'MAR', 4, kit('band', '#d0202e', '#0f7a45', '#0f7a45', '#d0202e')),
  nation('jap', 'Japón', 'JAP', 3, kit('rays', '#2447b8', '#3a63dd', '#ffffff', '#2447b8')),
  nation('chi', 'Chile', 'CHI', 2, kit('solid', '#e3242f', '#ffffff', '#1f4fc4', '#ffffff')),

  club('ribera', 'La Ribera', 'RIB', 5, kit('band', '#143a9e', '#ffcf1f', '#143a9e', '#143a9e')),
  club('sable', 'Barrio Norte', 'BNO', 5, kit('sash', '#ffffff', '#e3242f', '#20232c', '#ffffff', '#20232c')),
  club('diablos', 'Rojos del Sur', 'RDS', 4, kit('solid', '#e3242f', '#ffffff', '#1c2a5c', '#e3242f')),
  club('academia', 'La Academia', 'ACA', 4, kit('stripes', '#ffffff', '#5cbcf0', '#1c2a4a', '#ffffff', '#1c2a4a')),
  club('gauchos', 'Gauchos FC', 'GAU', 4, kit('stripes', '#1c3f94', '#d3233b', '#ffffff', '#1c3f94')),
  club('leprosos', 'Parque Rosario', 'PRO', 3, kit('halves', '#20232c', '#e3242f', '#20232c', '#20232c')),
  club('canallas', 'Arroyito', 'ARR', 3, kit('stripes', '#ffd21f', '#1c4fb8', '#1c4fb8', '#ffd21f', '#1c2a4a')),
  club('fortin', 'El Fortín', 'FOR', 4, kit('chevron', '#ffffff', '#1f5fd0', '#ffffff', '#ffffff', '#1f5fd0')),
  club('pincha', 'Los Pinchas', 'PIN', 4, kit('stripes', '#ffffff', '#e3242f', '#20232c', '#ffffff', '#20232c')),
  club('lobos', 'Lobos del Bosque', 'LOB', 3, kit('band', '#ffffff', '#1c2f7a', '#1c2f7a', '#ffffff', '#1c2f7a')),
  club('bichos', 'Bichitos', 'BIC', 3, kit('solid', '#d3233b', '#ffffff', '#ffffff', '#d3233b')),
  club('pirata', 'Piratas de Alberdi', 'PIR', 3, kit('solid', '#6ccbf5', '#20232c', '#20232c', '#6ccbf5', '#20232c')),
  club('talleres', 'La Docta', 'DOC', 4, kit('stripes', '#1b2a5c', '#ffffff', '#1b2a5c', '#1b2a5c', '#ffd23f')),
  club('taladro', 'Taladro FC', 'TAL', 2, kit('stripes', '#0f8a4a', '#ffffff', '#ffffff', '#0f8a4a', '#20232c')),
  club('calamar', 'Calamares', 'CAL', 2, kit('band', '#ffffff', '#7a4a2b', '#7a4a2b', '#ffffff', '#4a2b18')),
  club('globo', 'El Globito', 'GLO', 3, kit('solid', '#ffffff', '#e3242f', '#ffffff', '#e3242f', '#e3242f')),
];

export const teamById = (id: string): Team => TEAMS.find((t) => t.id === id) ?? TEAMS[0]!;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const colourGap = (a: string, b: string): number => {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
};

const AWAY_LIGHT: Kit = kit('chevron', '#fff4dc', '#ff7a59', '#fff4dc', '#fff4dc', '#3a2440');
const AWAY_DARK: Kit = kit('chevron', '#3b2a6b', '#b58cff', '#3b2a6b', '#3b2a6b');

/** Away shirt when both kits would be hard to tell apart. */
export function rivalKit(mine: Kit, rival: Kit): Kit {
  if (colourGap(mine.base, rival.base) > 130) return rival;
  const [r, g, b] = rgb(mine.base);
  return r + g + b > 420 ? AWAY_DARK : AWAY_LIGHT;
}

const KEEPER_KITS: readonly Kit[] = [
  kit('chevron', '#ffb300', '#ff7a00', '#2a2140', '#ffb300', '#2a2140'),
  kit('chevron', '#19c39a', '#0e8f78', '#0e3b3a', '#19c39a'),
  kit('chevron', '#b65cff', '#7a2fd0', '#2a2140', '#b65cff'),
  kit('chevron', '#ff6fa8', '#d63a7c', '#4a1536', '#ff6fa8'),
];

/** Keeper shirt that stands out from both teams. */
export function keeperKit(own: Kit, other: Kit): Kit {
  let best = KEEPER_KITS[0]!;
  let bestGap = -1;
  for (const k of KEEPER_KITS) {
    const gap = Math.min(
      colourGap(k.base, own.base),
      colourGap(k.base, other.base),
      colourGap(k.base, other.second),
      colourGap(k.base, '#4fb84a'),
    );
    if (gap > bestGap) {
      bestGap = gap;
      best = k;
    }
  }
  return best;
}
