import type { ShotStats } from '../input/kick';

/** What coins can improve in the player. */
export type SkillId = 'potencia' | 'rosca' | 'control' | 'reflejos';
export type Skills = Record<SkillId, number>;

export const SKILL_MAX = 5;
/** Coins for each level. */
export const SKILL_PRICES: readonly number[] = [80, 160, 280, 440, 650];

export interface Skill {
  id: SkillId;
  name: string;
  blurb: string;
  /** What the level gives, in words. */
  gain(level: number): string;
}

const pct = (v: number): string => `+${Math.round(v * 100)} %`;

const POWER_STEP = 0.022;
const CURL_STEP = 0.05;
const STEADY_STEP = 0.28;
const REACH_STEP = 0.032;

export const SKILLS: readonly Skill[] = [
  { id: 'potencia', name: 'Potencia', blurb: 'Más velocidad cuando cargás a fondo.', gain: (n) => `${pct(n * POWER_STEP)} de velocidad` },
  { id: 'rosca', name: 'Rosca', blurb: 'Más comba para rodear la barrera.', gain: (n) => `${pct(n * CURL_STEP)} de comba` },
  { id: 'control', name: 'Control', blurb: 'Menos temblor entre 90 y 100.', gain: (n) => `${Math.round((1 - 1 / (1 + n * STEADY_STEP)) * 100)} % menos de temblor` },
  { id: 'reflejos', name: 'Reflejos', blurb: 'Llegás más lejos cuando atajás.', gain: (n) => `${pct(n * REACH_STEP)} de alcance` },
];

export const noSkills = (): Skills => ({ potencia: 0, rosca: 0, control: 0, reflejos: 0 });

/** Boots and training add up, with a ceiling: nobody buys goals here. */
export function playerStats(boots: ShotStats, s: Skills): ShotStats {
  return {
    power: Math.min(1.15, boots.power + s.potencia * POWER_STEP),
    curl: Math.min(1.35, boots.curl + s.rosca * CURL_STEP),
    precision: Math.min(2.8, boots.precision + s.control * STEADY_STEP),
  };
}

/** How much wider the player dives. 1 is somebody who never trained. */
export const reachOf = (s: Skills): number => 1 + s.reflejos * REACH_STEP;
