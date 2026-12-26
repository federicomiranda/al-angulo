import { makeRng, shuffle } from '../core/math';
import { GOALS, label, type HistoricGoal, type Need } from './data/goals';
import type { FeatId } from './feats';

export type Medal = 'oro' | 'plata' | 'bronce';
export const MEDALS: readonly Medal[] = ['oro', 'plata', 'bronce'];
/** Kicks for the medal each day. */
export const TRIES = 3;
/** Coins on top of the goal itself. */
export const MEDAL_PRIZES: Record<Medal, number> = { oro: 60, plata: 35, bronce: 20 };

export interface DailyState {
  /** Day of the tries below. Days are counted on the player's own calendar. */
  day: number;
  tries: boolean[];
  /** What made the goal special, for the summary. */
  feats: FeatId[];
  medal: Medal | null;
  /** Last day with a medal, and how many in a row up to that one. */
  last: number;
  streak: number;
  best: number;
  medals: Record<Medal, number>;
  /** Goals of the collection that already have a medal. */
  won: string[];
}

export const freshDaily = (): DailyState => ({ day: 0, tries: [], feats: [], medal: null, last: 0, streak: 0, best: 0, medals: { oro: 0, plata: 0, bronce: 0 }, won: [] });

const isMedal = (v: unknown): v is Medal => MEDALS.includes(v as Medal);
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

export function restoreDaily(raw: unknown): DailyState {
  if (typeof raw !== 'object' || raw === null) return freshDaily();
  const d = raw as Partial<DailyState>;
  return {
    day: whole(d.day),
    tries: Array.isArray(d.tries) ? d.tries.slice(0, TRIES).map(Boolean) : [],
    feats: Array.isArray(d.feats) ? d.feats.filter((f) => typeof f === 'string') : [],
    medal: isMedal(d.medal) ? d.medal : null,
    last: whole(d.last),
    streak: whole(d.streak),
    best: whole(d.best),
    medals: { oro: whole(d.medals?.oro), plata: whole(d.medals?.plata), bronce: whole(d.medals?.bronce) },
    won: Array.isArray(d.won) ? [...new Set(d.won.filter((id) => GOALS.some((g) => g.id === id)))] : [],
  };
}

/** Number of the day on the player's own calendar: it changes at their midnight. */
export const dayOf = (d: Date): number => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

const orderOf = (cycle: number): readonly HistoricGoal[] => {
  const order = shuffle(GOALS, makeRng(0x60a1 + cycle * 7919));
  return order;
};

/** The goal of a day: the same for everybody, and all of them before any comes back. */
export function goalOf(day: number): HistoricGoal {
  const n = GOALS.length;
  const cycle = Math.floor(day / n);
  const order = [...orderOf(cycle)];
  // Two rounds in a row never meet with the same goal.
  const before = orderOf(cycle - 1);
  if (order[0] === before[n - 1]) [order[0], order[1]] = [order[1]!, order[0]!];
  return order[((day % n) + n) % n]!;
}

/** The state as it is today: the tries of another day do not count. */
export const today = (s: DailyState, day: number): DailyState => (s.day === day ? s : { ...s, day, tries: [], feats: [], medal: null });

export const isOver = (s: DailyState): boolean => s.medal !== null || s.tries.length >= TRIES;

/** Days in a row, still alive if the last medal was yesterday. */
export const streakOf = (s: DailyState, day: number): number => (s.last >= day - 1 ? s.streak : 0);

/** Gold is for the first try, or for putting it where it deserves. */
export function medalFor(tries: number, feats: readonly FeatId[]): Medal {
  if (tries === 1 || feats.includes('angulo')) return 'oro';
  return tries === 2 ? 'plata' : 'bronce';
}

/** One more kick at the goal of the day. */
export function attempt(s: DailyState, good: boolean, feats: readonly FeatId[]): DailyState {
  if (isOver(s)) return s;
  const tries = [...s.tries, good];
  if (!good) return { ...s, tries };
  const medal = medalFor(tries.length, feats);
  const streak = s.last === s.day - 1 ? s.streak + 1 : s.last === s.day ? s.streak : 1;
  const { id } = goalOf(s.day);
  return {
    ...s,
    tries,
    feats: [...feats],
    medal,
    last: s.day,
    streak,
    best: Math.max(s.best, streak),
    medals: { ...s.medals, [medal]: s.medals[medal] + 1 },
    won: s.won.includes(id) ? s.won : [...s.won, id],
  };
}

/** Whether a goal is the one that was asked for. */
export const fulfils = (need: Need, r: { goal: boolean; curl: number; feats: readonly FeatId[] }): boolean =>
  r.goal && (need === 'gol' || (need === 'rosca' ? Math.abs(r.curl) >= 0.45 : r.feats.includes('picada')));

export const NEED_TEXT: Record<Need, string> = {
  gol: 'Metela',
  rosca: 'Metela con mucha comba',
  picada: 'Metela picada, suave y al medio',
};

const FACE: Record<Medal, string> = { oro: '🥇 Oro', plata: '🥈 Plata', bronce: '🥉 Bronce' };
const CHEER: [FeatId, string][] = [
  ['angulo', '¡Al Ángulo!'],
  ['palo', '¡Palo y Adentro!'],
  ['rosca', '¡Rosca Pura!'],
  ['picada', '¡La picó!'],
];

/** What gets copied to brag about it. */
export function shareText(s: DailyState, url = ''): string {
  const lines = ['⚽ Al Ángulo — Gol del Día', label(goalOf(s.day))];
  if (s.medal) {
    const n = s.tries.length;
    const cheer = CHEER.find(([f]) => s.feats.includes(f))?.[1] ?? '¡Adentro!';
    lines.push(`${FACE[s.medal]} en ${n} ${n === 1 ? 'intento' : 'intentos'} | ${cheer}`);
    if (s.streak > 1) lines.push(`🔥 ${s.streak} días seguidos`);
  } else lines.push(`❌ Sin medalla en ${TRIES} intentos | Mañana hay revancha`);
  if (url) lines.push(url);
  return lines.join('\n');
}
