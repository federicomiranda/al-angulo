import { BASE_STATS, type ShotStats } from '../../input/kick';
import { STADIUMS } from '../../world/themes';
import { teamById, type Kit } from './teams';

export interface BallDesign {
  style: 'classic' | 'star' | 'swirl' | 'beach' | 'patches';
  base: string;
  mark: string;
  extra: string;
}

interface Item {
  id: string;
  name: string;
  blurb: string;
  price: number;
  /** Career division (0-based) you must have reached. */
  division: number;
}
export type KitItem = Item & { kit: Kit };
export type BootItem = Item & { color: string; stats: ShotStats };
export type BallItem = Item & { design: BallDesign };
export type StadiumItem = Item;

const k = (pattern: Kit['pattern'], base: string, second: string, shorts: string, socks: string, number: string, trim: string): Kit => ({
  pattern,
  base,
  second,
  shorts,
  socks,
  number,
  trim,
});

const HOME = 'debut';
const AWAY = 'celeste';

/** The first two follow the player's national team. The rest are special editions. */
export const KITS: readonly KitItem[] = [
  { id: HOME, name: 'Titular', blurb: 'La primera de tu selección.', price: 0, division: 0, kit: teamById('arg').kit },
  { id: AWAY, name: 'Suplente', blurb: 'La alternativa, para salir de visitante.', price: 120, division: 0, kit: teamById('arg').away },
  { id: 'girasol', name: 'Girasol', blurb: 'Se ve desde la otra tribuna.', price: 220, division: 1, kit: k('rays', '#f6c22f', '#eeb01f', '#5a3a1c', '#f6c22f', '#5a3a1c', '#5a3a1c') },
  { id: 'damero', name: 'Damero', blurb: 'Jaque al arquero.', price: 320, division: 1, kit: k('checks', '#f3f0ea', '#2c2f3a', '#2c2f3a', '#f3f0ea', '#d8433b', '#d8433b') },
  { id: 'menta', name: 'Menta granizada', blurb: 'La más fresca del vestuario.', price: 420, division: 2, kit: k('hoops', '#4cc7a8', '#f3fbf7', '#124a48', '#4cc7a8', '#124a48', '#124a48') },
  { id: 'relampago', name: 'Relámpago', blurb: 'Pega primero y pega fuerte.', price: 600, division: 3, kit: k('sash', '#3b2f8c', '#f4cf4a', '#241c5a', '#3b2f8c', '#ffffff', '#f4cf4a') },
  { id: 'dorada', name: 'La Dorada', blurb: 'Para los que ya ganaron todo.', price: 1200, division: 4, kit: k('pinstripes', '#d9aa3c', '#b98a24', '#1c1d22', '#1c1d22', '#1c1d22', '#1c1d22') },
];

/** Shirt behind a locker item, for whoever plays with that national team. */
export function lockerKit(id: string, team: string): Kit {
  const t = teamById(team);
  if (id === HOME) return t.kit;
  if (id === AWAY) return t.away;
  return (KITS.find((x) => x.id === id) ?? KITS[0]!).kit;
}

export const BOOTS: readonly BootItem[] = [
  { id: 'lona', name: 'De lona', blurb: 'Un clásico del recreo.', price: 0, division: 0, color: '#ffffff', stats: BASE_STATS },
  { id: 'chanfle', name: 'Chanfle', blurb: 'Más comba en cada rosca.', price: 260, division: 0, color: '#39b6ff', stats: { power: 1, curl: 1.18, precision: 1 } },
  { id: 'canon', name: 'Cañón', blurb: 'Más potencia, menos perdón.', price: 380, division: 1, color: '#ff4d4d', stats: { power: 1.08, curl: 1, precision: 0.96 } },
  { id: 'guante', name: 'Guante', blurb: 'La pelota va donde decís.', price: 520, division: 2, color: '#b9ff4a', stats: { power: 1, curl: 1.05, precision: 1.35 } },
  { id: 'magia', name: 'Mágicos', blurb: 'Un poco de todo.', price: 950, division: 3, color: '#b65cff', stats: { power: 1.06, curl: 1.2, precision: 1.25 } },
];

export const BALLS: readonly BallItem[] = [
  { id: 'clasica', name: 'Clásica', blurb: 'Blanca y negra. No falla.', price: 0, division: 0, design: { style: 'classic', base: '#ffffff', mark: '#20232c', extra: '#ffffff' } },
  { id: 'playera', name: 'Playera', blurb: 'Olor a protector solar.', price: 140, division: 0, design: { style: 'beach', base: '#ffffff', mark: '#ff5a4d', extra: '#39b6ff' } },
  { id: 'naranja', name: 'Naranja', blurb: 'Para cuando no se ve nada.', price: 240, division: 1, design: { style: 'classic', base: '#ff8a1f', mark: '#20232c', extra: '#ffffff' } },
  { id: 'estrella', name: 'Estrella', blurb: 'Noches de copa.', price: 360, division: 2, design: { style: 'star', base: '#ffffff', mark: '#2447d8', extra: '#8fd0ff' } },
  { id: 'caramelo', name: 'Caramelo', blurb: 'Dan ganas de morderla.', price: 480, division: 2, design: { style: 'swirl', base: '#ffffff', mark: '#ff6fa8', extra: '#5fe0c0' } },
  { id: 'oro', name: 'De oro', blurb: 'La que se guarda en la vitrina.', price: 1000, division: 4, design: { style: 'patches', base: '#ffcf3a', mark: '#a8650c', extra: '#fff0b0' } },
];

const STADIUM_PRICES: Record<string, [number, number]> = {
  sol: [0, 0],
  potrero: [150, 0],
  atardecer: [450, 1],
  noche: [800, 2],
};

export const STADIUM_ITEMS: readonly StadiumItem[] = STADIUMS.map((s) => ({
  id: s.id,
  name: s.name,
  blurb: s.blurb,
  price: STADIUM_PRICES[s.id]?.[0] ?? 0,
  division: STADIUM_PRICES[s.id]?.[1] ?? 0,
}));
