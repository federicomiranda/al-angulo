import { restoreCareer, type CareerState } from './career';
import type { CupState } from './cup';
import { BALLS, BOOTS, KITS, STADIUM_ITEMS } from './data/shop';
import { LEVELS } from './data/levels';
import { isTeam } from './data/teams';

export type Slot = 'kit' | 'boots' | 'ball' | 'stadium';

export interface SaveData {
  v: 1;
  muted: boolean;
  coins: number;
  seen: { shoot: boolean; keep: boolean; pass: boolean; head: boolean; tutorial: boolean };
  /** How the player dives: six panels, or the exact spot of the goal that is tapped. */
  keeper: 'zonas' | 'libre';
  equipped: Record<Slot, string>;
  owned: Record<Slot, string[]>;
  levels: { stars: number; best: number }[];
  team: string;
  cup: CupState | null;
  cups: number;
  career: CareerState | null;
  stats: { goals: number; corners: number; saves: number };
}

/** Older than the name of the game: changing it would wipe everyone's progress. */
const KEY = 'golazo-party';

export const fresh = (): SaveData => ({
  v: 1,
  muted: false,
  coins: 0,
  seen: { shoot: false, keep: false, pass: false, head: false, tutorial: false },
  keeper: 'zonas',
  equipped: { kit: 'debut', boots: 'lona', ball: 'clasica', stadium: 'sol' },
  owned: { kit: ['debut'], boots: ['lona'], ball: ['clasica'], stadium: ['sol'] },
  levels: LEVELS.map(() => ({ stars: 0, best: 0 })),
  team: 'arg',
  cup: null,
  cups: 0,
  career: null,
  stats: { goals: 0, corners: 0, saves: 0 },
});

function validCup(cup: unknown): cup is CupState {
  if (typeof cup !== 'object' || cup === null) return false;
  const c = cup as CupState;
  return isTeam(c.team) && Array.isArray(c.rounds) && c.rounds.length > 0 && c.rounds.every((r) => Array.isArray(r) && r.every((m) => isTeam(m?.a) && isTeam(m?.b)));
}

/** Accepts anything that was stored and returns something the game can trust. */
export function sanitize(raw: unknown): SaveData {
  const base = fresh();
  if (typeof raw !== 'object' || raw === null || (raw as SaveData).v !== 1) return base;
  const d = raw as Partial<SaveData>;
  const catalogue: Record<Slot, readonly { id: string }[]> = { kit: KITS, boots: BOOTS, ball: BALLS, stadium: STADIUM_ITEMS };
  const out: SaveData = {
    ...base,
    ...d,
    seen: { ...base.seen, ...d.seen },
    stats: { ...base.stats, ...d.stats },
    owned: { ...base.owned },
    equipped: { ...base.equipped },
    levels: base.levels.map((l, i) => ({ ...l, ...d.levels?.[i] })),
    career: null,
    cup: null,
  };
  out.coins = Number.isFinite(d.coins) ? Math.max(0, Math.floor(d.coins!)) : 0;
  for (const slot of Object.keys(catalogue) as Slot[]) {
    const valid = (id: unknown): id is string => catalogue[slot].some((x) => x.id === id);
    const owned = Array.isArray(d.owned?.[slot]) ? d.owned[slot].filter(valid) : [];
    out.owned[slot] = [...new Set([...base.owned[slot], ...owned])];
    const eq = d.equipped?.[slot];
    out.equipped[slot] = valid(eq) && out.owned[slot].includes(eq) ? eq : base.equipped[slot];
  }
  // Clubs are gone: whatever was tied to one goes back to a national team.
  if (!isTeam(out.team)) out.team = base.team;
  if (out.keeper !== 'libre') out.keeper = base.keeper;
  out.cup = validCup(d.cup) ? d.cup : null;
  out.career = restoreCareer(d.career);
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

  /** Highest division reached, used to unlock shop items. */
  get division(): number {
    return this.data.career?.best ?? 0;
  }

  get levelsOpen(): number {
    const i = this.data.levels.findIndex((l) => l.stars === 0);
    return i === -1 ? LEVELS.length : i + 1;
  }
}
