import { restoreCareer, type CareerState } from './career';
import type { CupState } from './cup';
import { freshDaily, restoreDaily, type DailyState } from './daily';
import { BALLS, BOOTS, EXTRAS, KITS, STADIUM_ITEMS } from './data/shop';
import { LEVELS, STAR_PASS, starCount } from './data/levels';
import { isTeam } from './data/teams';
import { FEAT_IDS, type FeatId } from './feats';
import { SKILL_MAX, noSkills, type SkillId, type Skills } from './skills';

export type Slot = 'kit' | 'boots' | 'ball' | 'stadium';

export interface LevelSave {
  /** Which of the three stars are won: see `STAR_*` in the levels. */
  mask: number;
  best: number;
}

export interface SaveData {
  v: 1;
  muted: boolean;
  coins: number;
  seen: { shoot: boolean; keep: boolean; pass: boolean; head: boolean; tutorial: boolean; orbit: boolean; guide: boolean };
  /** How the player dives: six panels, or the exact spot of the goal that is tapped. */
  keeper: 'zonas' | 'libre';
  equipped: Record<Slot, string>;
  owned: Record<Slot, string[]>;
  levels: LevelSave[];
  /** "Guía de tiro" and "Rebobinar" left to use. */
  guides: number;
  rewinds: number;
  /** Every kick starts with its guide on, for as long as they last. */
  autoGuide: boolean;
  skills: Skills;
  team: string;
  cup: CupState | null;
  cups: number;
  career: CareerState | null;
  daily: DailyState;
  survival: { best: number };
  /** Longest run of goals and saves. */
  streak: number;
  feats: Record<FeatId, number>;
  stats: { goals: number; corners: number; saves: number };
}

/** Older than the name of the game: changing it would wipe everyone's progress. */
const KEY = 'golazo-party';

const noFeats = (): Record<FeatId, number> => Object.fromEntries(FEAT_IDS.map((f) => [f, 0])) as Record<FeatId, number>;

export const fresh = (): SaveData => ({
  v: 1,
  muted: false,
  coins: 0,
  seen: { shoot: false, keep: false, pass: false, head: false, tutorial: false, orbit: false, guide: false },
  keeper: 'zonas',
  equipped: { kit: 'debut', boots: 'lona', ball: 'clasica', stadium: 'potrero' },
  owned: { kit: ['debut'], boots: ['lona'], ball: ['clasica'], stadium: ['potrero'] },
  levels: LEVELS.map(() => ({ mask: 0, best: 0 })),
  guides: EXTRAS.guides.gift,
  rewinds: EXTRAS.rewinds.gift,
  autoGuide: false,
  skills: noSkills(),
  team: 'arg',
  cup: null,
  cups: 0,
  career: null,
  daily: freshDaily(),
  survival: { best: 0 },
  streak: 0,
  feats: noFeats(),
  stats: { goals: 0, corners: 0, saves: 0 },
});

function validCup(cup: unknown): cup is CupState {
  if (typeof cup !== 'object' || cup === null) return false;
  const c = cup as CupState;
  return isTeam(c.team) && Array.isArray(c.rounds) && c.rounds.length > 0 && c.rounds.every((r) => Array.isArray(r) && r.every((m) => isTeam(m?.a) && isTeam(m?.b)));
}

/** A whole number from 0 up to `max`, whatever was stored. */
const count = (v: unknown, max = Number.MAX_SAFE_INTEGER, otherwise = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : otherwise);

/** Older saves only knew how many stars: the first ones are the easiest to have. */
function restoreLevel(raw: unknown): LevelSave {
  const l = (raw ?? {}) as Partial<LevelSave> & { stars?: number };
  const mask = typeof l.mask === 'number' ? count(l.mask) & 7 : [0, 1, 3, 7][count(l.stars, 3)]!;
  // No star counts without passing the level.
  return { mask: mask & STAR_PASS ? mask : 0, best: count(l.best) };
}

/** Accepts anything that was stored and returns something the game can trust. */
export function sanitize(raw: unknown): SaveData {
  const base = fresh();
  if (typeof raw !== 'object' || raw === null || (raw as SaveData).v !== 1) return base;
  // The guides used to be called "Ojo de Halcón", and `eyes` in here.
  const d = raw as Partial<SaveData> & { eyes?: number };
  const catalogue: Record<Slot, readonly { id: string }[]> = { kit: KITS, boots: BOOTS, ball: BALLS, stadium: STADIUM_ITEMS };
  const out: SaveData = {
    ...base,
    muted: d.muted === true,
    coins: count(d.coins),
    seen: { ...base.seen, ...d.seen },
    // Clubs are gone: whatever was tied to one goes back to a national team.
    team: isTeam(d.team) ? d.team : base.team,
    keeper: d.keeper === 'libre' ? 'libre' : 'zonas',
    levels: base.levels.map((_, i) => restoreLevel(d.levels?.[i])),
    guides: count(d.guides, undefined, count(d.eyes, undefined, base.guides)),
    rewinds: count(d.rewinds, undefined, base.rewinds),
    autoGuide: d.autoGuide === true,
    cups: count(d.cups),
    daily: restoreDaily(d.daily),
    survival: { best: count(d.survival?.best) },
    streak: count(d.streak),
    stats: { goals: count(d.stats?.goals), corners: count(d.stats?.corners), saves: count(d.stats?.saves) },
    cup: validCup(d.cup) ? d.cup : null,
    career: restoreCareer(d.career),
  };
  for (const id of Object.keys(out.skills) as SkillId[]) out.skills[id] = count(d.skills?.[id], SKILL_MAX);
  for (const id of FEAT_IDS) out.feats[id] = count(d.feats?.[id]);
  for (const slot of Object.keys(catalogue) as Slot[]) {
    const valid = (id: unknown): id is string => catalogue[slot].some((x) => x.id === id);
    const owned = Array.isArray(d.owned?.[slot]) ? d.owned[slot].filter(valid) : [];
    out.owned[slot] = [...new Set([...base.owned[slot], ...owned])];
    const eq = d.equipped?.[slot];
    out.equipped[slot] = valid(eq) && out.owned[slot].includes(eq) ? eq : base.equipped[slot];
  }
  return out;
}

export class Save {
  data: SaveData;

  constructor() {
    let raw: unknown = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      // Corrupt or blocked storage: start clean and keep playing.
    }
    this.data = sanitize(raw);
  }

  write(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Private mode or full storage: progress lasts for this session only.
    }
  }

  update(change: (d: SaveData) => void): void {
    change(this.data);
    this.write();
  }

  /** Stars of all the levels. They open the best things of the locker room. */
  get stars(): number {
    return this.data.levels.reduce((a, l) => a + starCount(l.mask), 0);
  }

  get levelsOpen(): number {
    const i = this.data.levels.findIndex((l) => !(l.mask & STAR_PASS));
    return i === -1 ? LEVELS.length : i + 1;
  }
}
