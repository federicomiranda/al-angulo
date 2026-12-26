import { BASE_STATS, type ShotStats } from '../../input/curve';
import { STADIUMS } from '../../world/themes';
import type { Kit } from './teams';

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

const k = (pattern: Kit['pattern'], base: string, second: string, shorts: string, socks: string, number = '#ffffff'): Kit => ({
  pattern,
  base,
  second,
  shorts,
  socks,
  number,
});

export const KITS: readonly KitItem[] = [
  { id: 'debut', name: 'Debut', blurb: 'La primera, la de siempre.', price: 0, division: 0, kit: k('sash', '#ffffff', '#ff5a4d', '#16324f', '#ffffff', '#16324f') },
  { id: 'celeste', name: 'Cielo de barrio', blurb: 'Bastones celestes, corazón grande.', price: 120, division: 0, kit: k('stripes', '#ffffff', '#5cc0f5', '#16324f', '#5cc0f5', '#16324f') },
  { id: 'girasol', name: 'Girasol', blurb: 'Se ve desde la otra tribuna.', price: 220, division: 1, kit: k('rays', '#ffd02e', '#ffb300', '#7a4a1c', '#ffd02e', '#7a4a1c') },
  { id: 'damero', name: 'Damero', blurb: 'Jaque al arquero.', price: 320, division: 1, kit: k('checks', '#ff6fa8', '#ffffff', '#4a1f5c', '#ff6fa8', '#4a1f5c') },
  { id: 'menta', name: 'Menta granizada', blurb: 'La más fresca del vestuario.', price: 420, division: 2, kit: k('hoops', '#3ddbb0', '#ffffff', '#0f4d4a', '#3ddbb0', '#0f4d4a') },
  { id: 'relampago', name: 'Relámpago', blurb: 'Pega primero y pega fuerte.', price: 600, division: 3, kit: k('chevron', '#5b3df0', '#ffe14d', '#2a1a7a', '#5b3df0', '#ffe14d') },
  { id: 'dorada', name: 'La Dorada', blurb: 'Para los que ya ganaron todo.', price: 1200, division: 4, kit: k('pinstripes', '#e8b53a', '#8a5a10', '#20232c', '#e8b53a', '#20232c') },
];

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
