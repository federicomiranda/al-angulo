import { clamp, makeRng, pick, type Rng } from '../core/math';
import type { Kit } from './data/teams';
import { TEAMS } from './data/teams';

export interface Rival {
  id: string;
  name: string;
  short: string;
  strength: number;
  kit: Kit;
}

export interface Division {
  name: string;
  short: string;
  /** 0..1 AI level for keepers, kickers and defenders. */
  level: number;
  /** Goals the rival tends to score without you on the pitch. */
  threat: number;
  win: number;
  rivals: readonly Rival[];
}

const kit = (pattern: Kit['pattern'], base: string, second: string, shorts: string, number = '#ffffff'): Kit => ({
  pattern,
  base,
  second,
  shorts,
  socks: base,
  number,
});
const r = (id: string, name: string, short: string, strength: number, k: Kit): Rival => ({ id, name, short, strength, kit: k });
const fromTeams = (ids: readonly string[]): Rival[] =>
  ids.map((id) => {
    const t = TEAMS.find((x) => x.id === id)!;
    return r(t.id, t.name, t.short, t.rating, t.kit);
  });

export const DIVISIONS: readonly Division[] = [
  {
    name: 'Liga del Barrio',
    short: 'Barrio',
    level: 0.12,
    threat: 0.8,
    win: 30,
    rivals: [
      r('placita', 'Atlético Placita', 'PLA', 2, kit('stripes', '#3aa86b', '#ffffff', '#20232c', '#20232c')),
      r('kiosco', 'Defensores del Kiosco', 'KIO', 2, kit('band', '#ff9a3d', '#ffffff', '#20232c', '#20232c')),
      r('esquina', 'Los de la Esquina', 'ESQ', 1, kit('solid', '#9b6bff', '#ffffff', '#ffffff')),
      r('siesta', 'Sportivo Siesta', 'SIE', 1, kit('hoops', '#6fc7c0', '#ffffff', '#16324f', '#16324f')),
      r('vereda', 'Unión Vereda', 'VER', 3, kit('halves', '#e3242f', '#20232c', '#20232c')),
    ],
  },
  {
    name: 'Primera C',
    short: 'La C',
    level: 0.3,
    threat: 1.05,
    win: 45,
    rivals: [
      ...fromTeams(['calamar', 'taladro', 'globo']),
      r('asado', 'Deportivo Asado', 'ASA', 2, kit('chevron', '#8a3b2a', '#ffd02e', '#20232c')),
      r('terminal', 'Ferro Terminal', 'TER', 3, kit('stripes', '#20232c', '#ffd02e', '#20232c')),
    ],
  },
  {
    name: 'Primera Nacional',
    short: 'Nacional',
    level: 0.46,
    threat: 1.25,
    win: 65,
    rivals: fromTeams(['bichos', 'lobos', 'leprosos', 'canallas', 'pirata']),
  },
  {
    name: 'Primera División',
    short: 'Primera',
    level: 0.62,
    threat: 1.45,
    win: 90,
    rivals: fromTeams(['ribera', 'sable', 'diablos', 'academia', 'gauchos']),
  },
  {
    name: 'Copa del Continente',
    short: 'Continente',
    level: 0.78,
    threat: 1.6,
    win: 130,
    rivals: [
      r('carioca', 'Carioca FC', 'CAR', 5, kit('hoops', '#e3242f', '#20232c', '#ffffff')),
      r('aurinegro', 'Aurinegro del Plata', 'AUR', 4, kit('stripes', '#ffd21f', '#20232c', '#20232c', '#ffffff')),
      r('condores', 'Cóndores de Santiago', 'CON', 4, kit('solid', '#ffffff', '#20232c', '#20232c', '#20232c')),
      r('cafetero', 'Cafeteros Unidos', 'CAF', 4, kit('halves', '#1f8a4c', '#ffffff', '#ffffff', '#20232c')),
      r('paulista', 'Paulista Real', 'PAU', 5, kit('rays', '#2447b8', '#5b84ff', '#ffffff')),
    ],
  },
];

export interface Row {
  id: string;
  pts: number;
  gf: number;
  ga: number;
  played: number;
}

export interface CareerState {
  club: string;
  division: number;
  /** Highest division reached: unlocks the locker room. */
  best: number;
  season: number;
  round: number;
  seed: number;
  rep: number;
  table: Row[];
  titles: number;
}

export const ME = 'me';
export const ROUNDS = 5;

const freshTable = (division: number): Row[] =>
  [ME, ...DIVISIONS[division]!.rivals.map((x) => x.id)].map((id) => ({ id, pts: 0, gf: 0, ga: 0, played: 0 }));

export function createCareer(club: string, seed: number): CareerState {
  return { club, division: 0, best: 0, season: 1, round: 0, seed, rep: 0, table: freshTable(0), titles: 0 };
}

export const divisionOf = (c: CareerState): Division => DIVISIONS[c.division]!;
export const nextRival = (c: CareerState): Rival => divisionOf(c).rivals[c.round % ROUNDS]!;

export function sorted(table: readonly Row[]): Row[] {
  return [...table].sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || (a.id === ME ? -1 : 1));
}

export type PlayType = 'pase' | 'tirolibre' | 'penal' | 'atajar';
export interface KeyPlay {
  minute: number;
  type: PlayType;
}
export interface MatchPlan {
  plays: KeyPlay[];
  /** Minutes at which goals happen away from the player. */
  rivalGoals: number[];
  mateGoals: number[];
}

export function planMatch(c: CareerState): MatchPlan {
  const rng = makeRng(c.seed + c.season * 7919 + c.round * 104729 + c.division * 31);
  const d = divisionOf(c);
  const rival = nextRival(c);
  const slots = [12, 34, 57, 74].map((m) => m + Math.floor(rng() * 9));
  const bag: PlayType[] = ['pase', 'tirolibre', 'pase', rng() < 0.55 ? 'atajar' : 'penal'];
  const order = bag.map((t) => ({ t, k: rng() })).sort((a, b) => a.k - b.k);
  const plays: KeyPlay[] = order.slice(0, 3).map((o, i) => ({ minute: slots[i]!, type: o.t }));
  // The last word is always yours, in stoppage time.
  plays.push({ minute: 89 + Math.floor(rng() * 5), type: rng() < 0.72 ? 'tirolibre' : 'penal' });

  const expected = d.threat + (rival.strength - 3) * 0.12;
  let n = 0;
  for (let i = 0; i < 4; i++) if (rng() < expected / 4) n++;
  const rivalGoals = Array.from({ length: n }, () => 6 + Math.floor(rng() * 80)).sort((a, b) => a - b);
  const mateGoals = rng() < 0.22 ? [20 + Math.floor(rng() * 55)] : [];
  return { plays, rivalGoals, mateGoals };
}

function apply(rows: Row[], id: string, gf: number, ga: number): void {
  const row = rows.find((x) => x.id === id);
  if (!row) return;
  row.played++;
  row.gf += gf;
  row.ga += ga;
  row.pts += gf > ga ? 3 : gf === ga ? 1 : 0;
}

const goals = (rng: Rng, strength: number): number => {
  let g = 0;
  for (let i = 0; i < 5; i++) if (rng() < clamp(0.12 + strength * 0.05)) g++;
  return g;
};

/** Adds my result and plays the other two games of the day. */
export function finishMatch(c: CareerState, gf: number, ga: number): CareerState {
  const table = c.table.map((x) => ({ ...x }));
  const rng = makeRng(c.seed + c.season * 53 + c.round * 6151);
  const rival = nextRival(c);
  apply(table, ME, gf, ga);
  apply(table, rival.id, ga, gf);
  const rest = divisionOf(c).rivals.filter((x) => x.id !== rival.id);
  // Rotates the pairings so everyone meets everyone over the season.
  const shift = c.round % 3;
  const [a, b, d, e] = [rest[0]!, rest[1 + shift]!, rest[1 + ((shift + 1) % 3)]!, rest[1 + ((shift + 2) % 3)]!];
  for (const [x, y] of [
    [a, b],
    [d, e],
  ] as const) {
    const gx = goals(rng, x.strength);
    const gy = goals(rng, y.strength);
    apply(table, x.id, gx, gy);
    apply(table, y.id, gy, gx);
  }
  const rep = c.rep + (gf > ga ? 12 : gf === ga ? 5 : 2) * (c.division + 1) + gf * 2;
  return { ...c, table, rep, round: c.round + 1 };
}

export interface SeasonEnd {
  place: number;
  promoted: boolean;
  champion: boolean;
  career: CareerState;
}

/** Closes the season: the top two go up, and nobody goes down. */
export function finishSeason(c: CareerState): SeasonEnd {
  const place = sorted(c.table).findIndex((x) => x.id === ME) + 1;
  const top = c.division === DIVISIONS.length - 1;
  const promoted = place <= 2 && !top;
  const champion = place === 1;
  const division = promoted ? c.division + 1 : c.division;
  return {
    place,
    promoted,
    champion,
    career: {
      ...c,
      division,
      best: Math.max(c.best, division),
      season: c.season + 1,
      round: 0,
      table: freshTable(division),
      titles: c.titles + (champion ? 1 : 0),
      rep: c.rep + (champion ? 60 : promoted ? 35 : 0),
    },
  };
}

/** Reputation pays: every 100 points add 5 % to match coins, up to 50 %. */
export const repBonus = (rep: number): number => Math.min(0.5, Math.floor(rep / 100) * 0.05);

const FILLER = [
  'Se estudian en el medio.',
  'Centro pasado, sin dueño.',
  'La hinchada empuja.',
  'Se calienta el partido.',
  'Buena salida del arquero.',
  'Lateral largo y a dividir.',
  'Un caño que levanta a la tribuna.',
  'El técnico pide calma.',
  'Remate mordido, afuera.',
  'Se juega con pierna fuerte.',
] as const;
export const filler = (): string => pick(FILLER);
