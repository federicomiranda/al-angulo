import { clamp, makeRng, shuffle, type Rng } from '../core/math';
import { TEAMS, teamById } from './data/teams';

export const ROUND_NAMES = ['Octavos', 'Cuartos', 'Semifinal', 'Final'] as const;

export interface CupMatch {
  a: string;
  b: string;
  /** Penalty score once played. */
  score?: [number, number];
}

export interface CupState {
  team: string;
  seed: number;
  round: number;
  rounds: CupMatch[][];
  status: 'on' | 'out' | 'champion';
}

export function createCup(team: string, seed: number): CupState {
  const rng = makeRng(seed);
  const kind = teamById(team).kind;
  const others = shuffle(
    TEAMS.filter((t) => t.kind === kind && t.id !== team).map((t) => t.id),
    rng,
  ).slice(0, 15);
  const slots = [...others];
  slots.splice(Math.floor(rng() * 16), 0, team);
  const first: CupMatch[] = [];
  for (let i = 0; i < 16; i += 2) first.push({ a: slots[i]!, b: slots[i + 1]! });
  return { team, seed, round: 0, rounds: [first], status: 'on' };
}

export function myMatch(cup: CupState, round = cup.round): CupMatch | undefined {
  return cup.rounds[round]?.find((m) => m.a === cup.team || m.b === cup.team);
}

export function rivalOf(cup: CupState, round = cup.round): string {
  const m = myMatch(cup, round);
  if (!m) return cup.team;
  return m.a === cup.team ? m.b : m.a;
}

export const winnerOf = (m: CupMatch): string => (m.score && m.score[1] > m.score[0] ? m.b : m.a);

/** Believable shootout score between two AI teams. */
export function simulate(m: CupMatch, rng: Rng): [number, number] {
  const edge = (teamById(m.a).rating - teamById(m.b).rating) * 0.11;
  const aWins = rng() < clamp(0.5 + edge, 0.12, 0.88);
  const win = 3 + Math.floor(rng() * 3);
  const lose = Math.max(1, win - 1 - Math.floor(rng() * 2));
  return aWins ? [win, lose] : [lose, win];
}

/** Records my result, plays the other ties and draws the next round. */
export function finishRound(cup: CupState, mine: number, rival: number): CupState {
  const rng = makeRng(cup.seed + cup.round * 977 + 13);
  const played = cup.rounds[cup.round]!.map((m): CupMatch => {
    if (m.a === cup.team) return { ...m, score: [mine, rival] };
    if (m.b === cup.team) return { ...m, score: [rival, mine] };
    return { ...m, score: simulate(m, rng) };
  });
  const rounds = [...cup.rounds.slice(0, cup.round), played];
  const won = mine > rival;
  if (played.length === 1) return { ...cup, rounds, status: won ? 'champion' : 'out' };
  const next: CupMatch[] = [];
  for (let i = 0; i < played.length; i += 2) next.push({ a: winnerOf(played[i]!), b: winnerOf(played[i + 1]!) });
  rounds.push(next);
  return { ...cup, rounds, round: won ? cup.round + 1 : cup.round, status: won ? 'on' : 'out' };
}

/** AI level for a tie: climbs every round, nudged by the rival's rating. */
export function cupLevel(round: number, rating: number): number {
  return clamp(0.16 + round * 0.2 + (rating - 3) * 0.045, 0.08, 0.92);
}

export const CUP_PRIZES = [40, 70, 110, 250] as const;
