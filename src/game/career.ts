import { clamp, makeRng, pick, shuffle, type Rng } from '../core/math';
import { CLIMAX, SITUATIONS, type Situation } from './data/situations';
import { isTeam, teamById, type Team } from './data/teams';

export interface Division {
  name: string;
  short: string;
  /** 0..1 AI level for keepers, kickers and defenders. */
  level: number;
  /** Goals the rival tends to score without you on the pitch. */
  threat: number;
  win: number;
  /** Five rivals and a stand-in, for when one of them is the player's team. */
  rivals: readonly string[];
}

export const DIVISIONS: readonly Division[] = [
  { name: 'Gira de amistosos', short: 'Gira', level: 0.12, threat: 0.8, win: 30, rivals: ['usa', 'mex', 'jap', 'col', 'mar', 'uru'] },
  { name: 'Eliminatorias', short: 'Eliminatorias', level: 0.3, threat: 1.05, win: 45, rivals: ['uru', 'col', 'cro', 'mar', 'jap', 'mex'] },
  { name: 'Copa de Naciones', short: 'Naciones', level: 0.46, threat: 1.25, win: 65, rivals: ['cro', 'hol', 'ita', 'uru', 'por', 'ale'] },
  { name: 'Copa Continental', short: 'Continental', level: 0.62, threat: 1.45, win: 90, rivals: ['ale', 'ing', 'por', 'ita', 'hol', 'esp'] },
  { name: 'Mundial', short: 'Mundial', level: 0.78, threat: 1.6, win: 130, rivals: ['esp', 'ing', 'bra', 'fra', 'arg', 'ale'] },
];

export interface Row {
  id: string;
  pts: number;
  gf: number;
  ga: number;
  played: number;
}

export interface CareerState {
  /** National team of the player. */
  team: string;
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

/** The five rivals of a division for a given national team. */
export const rivalsOf = (team: string, division: number): Team[] =>
  DIVISIONS[division]!.rivals.filter((id) => id !== team).slice(0, ROUNDS).map(teamById);

const freshTable = (team: string, division: number): Row[] =>
  [ME, ...rivalsOf(team, division).map((x) => x.id)].map((id) => ({ id, pts: 0, gf: 0, ga: 0, played: 0 }));

export function createCareer(team: string, seed: number): CareerState {
  return { team, division: 0, best: 0, season: 1, round: 0, seed, rep: 0, table: freshTable(team, 0), titles: 0 };
}

const whole = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), lo, hi) : or);

/**
 * Rebuilds a stored career. The ones from before national teams keep division,
 * season, reputation and titles, and start the season over with a new table.
 */
export function restoreCareer(raw: unknown): CareerState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const c = raw as Partial<CareerState>;
  const team = isTeam(c.team) ? c.team : 'arg';
  const division = whole(c.division, 0, DIVISIONS.length - 1, 0);
  const base = freshTable(team, division);
  const same =
    isTeam(c.team) &&
    Array.isArray(c.table) &&
    c.table.length === base.length &&
    base.every((r) => c.table!.some((x) => x?.id === r.id && [x.pts, x.gf, x.ga, x.played].every((v) => Number.isFinite(v))));
  return {
    team,
    division,
    best: whole(c.best, division, DIVISIONS.length - 1, division),
    season: whole(c.season, 1, 9999, 1),
    round: same ? whole(c.round, 0, ROUNDS, 0) : 0,
    seed: whole(c.seed, 0, 1e9, 1),
    rep: whole(c.rep, 0, 1e9, 0),
    table: same ? c.table!.map((x) => ({ ...x })) : base,
    titles: whole(c.titles, 0, 9999, 0),
  };
}

export const divisionOf = (c: CareerState): Division => DIVISIONS[c.division]!;
export const nextRival = (c: CareerState): Team => rivalsOf(c.team, c.division)[c.round % ROUNDS]!;

export function sorted(table: readonly Row[]): Row[] {
  return [...table].sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || (a.id === ME ? -1 : 1));
}

export interface KeyPlay {
  minute: number;
  situation: Situation;
  /** Played from the other side of the pitch. */
  flip: boolean;
}
export interface MatchPlan {
  plays: KeyPlay[];
  /** Minutes at which goals happen away from the player. */
  rivalGoals: number[];
  mateGoals: number[];
}

/**
 * Deals the situations of a whole season from a shuffled bag, so no pass comes
 * back until every other one has been played.
 */
function deal(c: CareerState): { passes: Situation[]; others: Situation[] } {
  const rng = makeRng(c.seed + c.season * 7919 + c.division * 31);
  const open = SITUATIONS.filter((s) => s.tier <= c.division);
  return {
    passes: shuffle(open.filter((s) => s.play.kind === 'pase'), rng),
    others: shuffle(open.filter((s) => s.play.kind !== 'pase'), rng),
  };
}

export function planMatch(c: CareerState): MatchPlan {
  const rng = makeRng(c.seed + c.season * 7919 + c.round * 104729 + c.division * 31);
  const d = divisionOf(c);
  const rival = nextRival(c);
  const { passes, others } = deal(c);
  const slots = [12, 38, 66].map((m) => m + Math.floor(rng() * 14));
  const at = (list: Situation[], i: number): Situation => list[i % list.length]!;
  const picks = shuffle([at(passes, c.round * 2), at(passes, c.round * 2 + 1), at(others, c.round)], rng);
  const plays: KeyPlay[] = picks.map((situation, i) => ({ minute: slots[i]!, situation, flip: rng() < 0.5 }));
  // The last word is always yours, in stoppage time.
  const last = rng() < 0.7 ? pick(CLIMAX.filter((s) => s.id !== 'penalfinal'), rng) : CLIMAX.find((s) => s.id === 'penalfinal')!;
  plays.push({ minute: 90 + Math.floor(rng() * 4), situation: last, flip: rng() < 0.5 });

  const expected = d.threat + (rival.rating - 3) * 0.12;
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
  const rest = rivalsOf(c.team, c.division).filter((x) => x.id !== rival.id);
  // Rotates the pairings so everyone meets everyone over the season.
  const shift = c.round % 3;
  const [a, b, d, e] = [rest[0]!, rest[1 + shift]!, rest[1 + ((shift + 1) % 3)]!, rest[1 + ((shift + 2) % 3)]!];
  for (const [x, y] of [
    [a, b],
    [d, e],
  ] as const) {
    const gx = goals(rng, x.rating);
    const gy = goals(rng, y.rating);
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
      table: freshTable(c.team, division),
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
