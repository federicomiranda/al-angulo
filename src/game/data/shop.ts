import { BASE_STATS, type ShotStats } from '../../input/kick';
import { STADIUMS } from '../../world/themes';
import { teamById, type Kit } from './teams';

export interface BallDesign {
  style: 'classic' | 'tango' | 'azteca' | 'teamgeist' | 'jabulani' | 'star' | 'swirl' | 'beach';
  base: string;
  mark: string;
  extra: string;
  /** Metal instead of leather. */
  shiny?: boolean;
}

interface Item {
  id: string;
  name: string;
  blurb: string;
  price: number;
  /** Stars of the free kick levels needed before it can be bought. */
  stars: number;
}
export type KitItem = Item & { kit: Kit };
export type BootItem = Item & { color: string; stats: ShotStats };
export type BallItem = Item & { design: BallDesign };
export type StadiumItem = Item;

const k = (pattern: Kit['pattern'], base: string, second: string, shorts: string, socks: string, number: string, trim: string, ribbons?: Kit['ribbons']): Kit => ({
  pattern,
  base,
  second,
  shorts,
  socks,
  number,
  trim,
  ...(ribbons ? { ribbons } : {}),
});

const HOME = 'debut';
const AWAY = 'celeste';

/** The first two follow the player's national team. Then come the shirts that made history, and the special editions. */
export const KITS: readonly KitItem[] = [
  { id: HOME, name: 'Titular', blurb: 'La primera de tu selección.', price: 0, stars: 0, kit: teamById('arg').kit },
  { id: AWAY, name: 'Suplente', blurb: 'La alternativa, para salir de visitante.', price: 100, stars: 0, kit: teamById('arg').away },
  { id: 'uru50', name: 'Uruguay 50', blurb: 'La que hizo callar al Maracaná.', price: 180, stars: 0, kit: k('solid', '#7cc4ea', '#7cc4ea', '#17181d', '#17181d', '#ffffff', '#ffffff') },
  { id: 'ing66', name: 'Inglaterra 66', blurb: 'Roja, de manga larga y campeona.', price: 180, stars: 0, kit: k('solid', '#c81f2f', '#c81f2f', '#ffffff', '#c81f2f', '#ffffff', '#c81f2f') },
  { id: 'per70', name: 'Perú 70', blurb: 'La banda roja más linda del fútbol.', price: 220, stars: 0, kit: k('sash', '#ffffff', '#d8232f', '#ffffff', '#ffffff', '#17181d', '#ffffff') },
  { id: 'bra70', name: 'Brasil 70', blurb: 'La canarinha que jugaba de memoria.', price: 260, stars: 0, kit: k('solid', '#fbd21a', '#fbd21a', '#3b74d1', '#ffffff', '#1a8a4c', '#1a8a4c') },
  { id: 'arg86', name: 'Argentina 86', blurb: 'La azul del barrilete cósmico.', price: 320, stars: 6, kit: k('stripes', '#2347a3', '#2f58bd', '#17181d', '#ffffff', '#dfe5ee', '#ffffff') },
  { id: 'din86', name: 'Dinamarca 86', blurb: 'Mitad y mitad, dinamita entera.', price: 260, stars: 0, kit: k('halves', '#d8232f', '#f7e9ea', '#ffffff', '#d8232f', '#17181d', '#ffffff') },
  { id: 'hol88', name: 'Países Bajos 88', blurb: 'La naranja con escamas.', price: 340, stars: 10, kit: k('scales', '#f4701f', '#fb9a4a', '#ffffff', '#f4701f', '#17181d', '#ffffff') },
  { id: 'ale90', name: 'Alemania 90', blurb: 'Tres colores que cruzan el pecho.', price: 300, stars: 0, kit: k('flag', '#ffffff', '#17181d', '#17181d', '#ffffff', '#17181d', '#17181d', ['#17181d', '#d3222a', '#f3c019']) },
  { id: 'cam90', name: 'Camerún 90', blurb: 'Para festejar bailando en el banderín.', price: 260, stars: 0, kit: k('solid', '#138a4e', '#138a4e', '#d3222a', '#f6cf2c', '#f6cf2c', '#d3222a') },
  { id: 'fra98', name: 'Francia 98', blurb: 'La del diez y los dos cabezazos.', price: 340, stars: 10, kit: k('tape', '#2440a0', '#d3222a', '#ffffff', '#d3222a', '#ffffff', '#ffffff', ['#ffffff', '#d3222a', '#ffffff']) },
  { id: 'cro98', name: 'Croacia 98', blurb: 'Goleador, debut y podio.', price: 300, stars: 0, kit: k('checks', '#ffffff', '#e0262f', '#ffffff', '#1d4fb0', '#1d4fb0', '#1d4fb0') },
  { id: 'girasol', name: 'Girasol', blurb: 'Se ve desde la otra tribuna.', price: 220, stars: 0, kit: k('rays', '#f6c22f', '#eeb01f', '#5a3a1c', '#f6c22f', '#5a3a1c', '#5a3a1c') },
  { id: 'damero', name: 'Damero', blurb: 'Jaque al arquero.', price: 260, stars: 0, kit: k('checks', '#f3f0ea', '#2c2f3a', '#2c2f3a', '#f3f0ea', '#d8433b', '#d8433b') },
  { id: 'menta', name: 'Menta granizada', blurb: 'La más fresca del vestuario.', price: 320, stars: 0, kit: k('hoops', '#4cc7a8', '#f3fbf7', '#124a48', '#4cc7a8', '#124a48', '#124a48') },
  { id: 'relampago', name: 'Relámpago', blurb: 'Pega primero y pega fuerte.', price: 480, stars: 15, kit: k('sash', '#3b2f8c', '#f4cf4a', '#241c5a', '#3b2f8c', '#ffffff', '#f4cf4a') },
  { id: 'dorada', name: 'La Dorada', blurb: 'Para los que ya ganaron todo.', price: 1200, stars: 45, kit: k('pinstripes', '#d9aa3c', '#b98a24', '#1c1d22', '#1c1d22', '#1c1d22', '#1c1d22') },
];

/** Shirt behind a locker item, for whoever plays with that national team. */
export function lockerKit(id: string, team: string): Kit {
  const t = teamById(team);
  if (id === HOME) return t.kit;
  if (id === AWAY) return t.away;
  return (KITS.find((x) => x.id === id) ?? KITS[0]!).kit;
}

export const BOOTS: readonly BootItem[] = [
  { id: 'lona', name: 'De lona', blurb: 'Un clásico del recreo.', price: 0, stars: 0, color: '#ffffff', stats: BASE_STATS },
  { id: 'chanfle', name: 'Chanfle', blurb: 'Más comba en cada rosca.', price: 260, stars: 0, color: '#39b6ff', stats: { power: 1, curl: 1.12, precision: 1 } },
  { id: 'canon', name: 'Cañón', blurb: 'Más potencia, menos perdón.', price: 340, stars: 0, color: '#ff4d4d', stats: { power: 1.05, curl: 1, precision: 0.9 } },
  { id: 'guante', name: 'Guante', blurb: 'La pelota va donde decís.', price: 460, stars: 8, color: '#b9ff4a', stats: { power: 1, curl: 1.05, precision: 1.35 } },
  { id: 'magia', name: 'Mágicos', blurb: 'Un poco de todo.', price: 950, stars: 30, color: '#b65cff', stats: { power: 1.04, curl: 1.12, precision: 1.25 } },
];

/** `oro` and `clasica` keep their old names inside: they are already in people's lockers. */
export const BALLS: readonly BallItem[] = [
  { id: 'clasica', name: 'Clásica', blurb: 'Blanca y negra. No falla.', price: 0, stars: 0, design: { style: 'classic', base: '#ffffff', mark: '#20232c', extra: '#ffffff' } },
  { id: 'tango', name: 'Tango 78', blurb: 'Triángulos negros y papelitos en el pasto.', price: 220, stars: 0, design: { style: 'tango', base: '#fbf8f0', mark: '#1f232c', extra: '#ffffff' } },
  { id: 'azteca', name: 'Azteca 86', blurb: 'La que pasó entre seis ingleses.', price: 280, stars: 0, design: { style: 'azteca', base: '#ffffff', mark: '#1c5a8e', extra: '#5fa8c9' } },
  { id: 'teamgeist', name: 'Teamgeist 06', blurb: 'Hélices negras y filo dorado.', price: 340, stars: 6, design: { style: 'teamgeist', base: '#ffffff', mark: '#23262e', extra: '#d9a441' } },
  { id: 'jabulani', name: 'Jabulani 10', blurb: 'La pesadilla de los arqueros.', price: 400, stars: 12, design: { style: 'jabulani', base: '#ffffff', mark: '#f0b429', extra: '#2f6fc0' } },
  { id: 'playera', name: 'Playera', blurb: 'Olor a protector solar.', price: 140, stars: 0, design: { style: 'beach', base: '#ffffff', mark: '#ff5a4d', extra: '#39b6ff' } },
  { id: 'naranja', name: 'Naranja', blurb: 'Para cuando no se ve nada.', price: 180, stars: 0, design: { style: 'classic', base: '#ff8a1f', mark: '#20232c', extra: '#ffffff' } },
  { id: 'estrella', name: 'Estrella', blurb: 'Noches de copa.', price: 320, stars: 0, design: { style: 'star', base: '#ffffff', mark: '#2447d8', extra: '#8fd0ff' } },
  { id: 'caramelo', name: 'Caramelo', blurb: 'Dan ganas de morderla.', price: 380, stars: 0, design: { style: 'swirl', base: '#ffffff', mark: '#ff6fa8', extra: '#5fe0c0' } },
  { id: 'oro', name: 'Dorada', blurb: 'La que se guarda en la vitrina.', price: 1000, stars: 40, design: { style: 'classic', base: '#f2bd3a', mark: '#9a6210', extra: '#fff0b0', shiny: true } },
];

/** What is bought to be used up. */
export type ExtraId = 'guides' | 'rewinds';
export interface ExtraItem {
  name: string;
  blurb: string;
  /** Coins for one, and for a handful. */
  price: number;
  pack: { n: number; price: number };
  /** A few to try, for whoever starts and for whoever comes back. */
  gift: number;
}
export const EXTRAS: Record<ExtraId, ExtraItem> = {
  guides: { name: 'Guía de tiro', blurb: 'Dibuja el vuelo exacto de la pelota, del botín al arco. Se gasta al patear.', price: 20, pack: { n: 6, price: 90 }, gift: 3 },
  rewinds: { name: 'Rebobinar', blurb: '¿Erraste, o te la metieron? Volvé atrás y jugala de nuevo, como si nada.', price: 30, pack: { n: 5, price: 120 }, gift: 1 },
};
export const EXTRA_IDS = Object.keys(EXTRAS) as ExtraId[];

/** Price in coins and stars needed. The first one is where everybody starts. */
const STADIUM_PRICES: Record<string, [number, number]> = {
  potrero: [0, 0],
  sol: [250, 0],
  atardecer: [450, 0],
  noche: [900, 20],
};

export const STADIUM_ITEMS: readonly StadiumItem[] = STADIUMS.map((s) => ({
  id: s.id,
  name: s.name,
  blurb: s.blurb,
  price: STADIUM_PRICES[s.id]?.[0] ?? 0,
  stars: STADIUM_PRICES[s.id]?.[1] ?? 0,
}));
