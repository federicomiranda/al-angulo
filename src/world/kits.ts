import type { Texture } from 'three';
import type { Kit } from '../game/data/teams';
import { GRAPHICS } from '../core/profile';
import { canvas, toTexture } from './textures';

type Ctx = CanvasRenderingContext2D;

/** Shirts are painted on a grid: 20 cells across the chest and 24 from collar to hem. */
export const CHEST = { w: 20, h: 24 };
const SIDE = 12;
const SLEEVE = { w: 6, h: 9 };

/** Where each face of the toy finds its cloth, in cells: x, y, width, height. */
export const ATLAS = {
  w: 64,
  h: 48,
  front: [0, 0, CHEST.w, CHEST.h],
  left: [20, 0, SIDE, CHEST.h],
  back: [32, 0, CHEST.w, CHEST.h],
  right: [52, 0, SIDE, CHEST.h],
  sleeve: [0, 28, SLEEVE.w, SLEEVE.h],
  white: [44, 32, 16, 12],
} as const;
export type Region = readonly [number, number, number, number];

const channels = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const isLight = (hex: string): boolean => {
  const [r, g, b] = channels(hex);
  return r * 0.3 + g * 0.59 + b * 0.11 > 140;
};
const contrast = (hex: string): string => (isLight(hex) ? '#1c2434' : '#ffffff');
const darker = (hex: string, k: number): string => `rgb(${channels(hex).map((v) => Math.round(v * k)).join(',')})`;

/** Bands of the striped shirt, the same on both halves: two and a half blues to each side of the badge. */
const CHEST_BANDS = [2, 3, 3, 4, 3, 3, 2];
const SIDE_BANDS = [1, 3, 4, 3, 1];
const SLEEVE_BANDS = [0, 2, 2, 2];
const band = (list: readonly number[], x: number): boolean => {
  let at = 0;
  for (let i = 0; i < list.length; i++) {
    at += list[i]!;
    if (x < at) return i % 2 === 1;
  }
  return false;
};

type Panel = 'front' | 'back' | 'side' | 'sleeve';

/** Colour of one cell of the shirt. Everything on it is made of whole cells. */
export function kitCell(kit: Kit, x: number, y: number, panel: Panel): string {
  const { base, second, pattern } = kit;
  const chest = panel === 'front' || panel === 'back';
  const mid = Math.abs(x - 9.5);
  switch (pattern) {
    case 'stripes':
      return band(chest ? CHEST_BANDS : panel === 'side' ? SIDE_BANDS : SLEEVE_BANDS, x) ? second : base;
    case 'pinstripes':
      return x % 4 === 2 ? second : base;
    case 'hoops':
      return Math.floor(y / 3) % 2 ? second : base;
    case 'checks': {
      const n = panel === 'sleeve' ? 3 : 4;
      return (Math.floor(x / n) + Math.floor(y / n)) % 2 ? second : base;
    }
    case 'band':
      return panel !== 'sleeve' && y >= 9 && y < 14 ? second : base;
    case 'halves':
      return chest && x >= 10 !== (panel === 'back') ? second : base;
    case 'sash':
      return chest && Math.abs((panel === 'back' ? 19 - x : x) - (y * 0.86 - 0.4)) < 3 ? second : base;
    case 'chevron': {
      const d = y - (11 - Math.floor(mid * 0.6));
      return panel === 'front' && ((d >= 0 && d < 3) || (d >= 5 && d < 6)) ? second : base;
    }
    case 'rays':
      return chest && Math.floor(((Math.atan2(y - 15.3, x - 9.4) + Math.PI) / (Math.PI * 2)) * 16) % 2 ? second : base;
    case 'flag': {
      const d = y - (9 - Math.floor(mid / 3));
      return panel === 'front' && kit.ribbons && d >= 0 && d < 6 ? kit.ribbons[d >> 1]! : base;
    }
    case 'tape':
      return panel !== 'sleeve' && kit.ribbons && y >= 7 && y < 12 ? kit.ribbons[y === 7 ? 0 : y === 11 ? 2 : 1] : base;
    case 'scales':
      return (y + Math.abs((x % 6) - 2.5 | 0)) % 4 < 2 ? second : base;
    case 'solid':
      return base;
  }
}

/** Which bars of a digit are on: top, right up, right down, bottom, left down, left up, middle. */
const BARS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];

/** Cells of a figure. Big ones are 5x10 with strokes of two cells, small ones 3x5. */
function digitCells(n: string, big: boolean): { cells: [number, number][]; w: number; h: number } {
  const [w, h, s] = big ? [5, 10, 2] : [3, 5, 1];
  const half = (h - s) / 2;
  const cells: [number, number][] = [];
  let at = 0;
  for (const ch of n) {
    const on = [...BARS[Number(ch)]!].map((c) => c === '1');
    // A one is just its stem: no empty column to its left.
    const wide = ch === '1' ? s : w;
    const boxes: [number, number, number, number][] = [
      [0, 0, w, s],
      [w - s, 0, s, half + s],
      [w - s, half, s, half + s],
      [0, h - s, w, s],
      [0, half, s, half + s],
      [0, 0, s, half + s],
      [0, half, w, s],
    ];
    boxes.forEach(([bx, by, bw, bh], i) => {
      if (!on[i]) return;
      for (let x = bx; x < bx + bw; x++) for (let y = by; y < by + bh; y++) cells.push([at + x - (w - wide), y]);
    });
    at += wide + 1;
  }
  return { cells, w: at - 1, h };
}

const patterned = (kit: Kit): boolean => !['solid', 'rays', 'flag', 'tape', 'scales'].includes(kit.pattern);

/** Digits centred on a cell. Busy shirts get a rim of one cell so that the number can be read. */
function drawNumber(put: (x: number, y: number, c: string) => void, n: string, cx: number, top: number, big: boolean, kit: Kit): void {
  const { cells, w } = digitCells(n, big);
  const left = Math.round(cx - w / 2);
  if (patterned(kit)) {
    const rim = isLight(kit.number) ? '#1c2434' : '#ffffff';
    for (const [x, y] of cells) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put(left + x + i, top + y + j, rim);
  }
  for (const [x, y] of cells) put(left + x, top + y, kit.number);
}

const hemOf = (kit: Kit): string => (kit.trim === kit.base ? darker(kit.base, 0.88) : kit.trim);

/** One face of the shirt with its collar, hem, badge and number. */
function paintPanel(ctx: Ctx, ox: number, oy: number, u: number, panel: Panel, kit: Kit, number: string): void {
  const w = panel === 'side' ? SIDE : CHEST.w;
  const put = (x: number, y: number, c: string): void => {
    if (x < 0 || y < 0 || x >= w || y >= CHEST.h) return;
    ctx.fillStyle = c;
    ctx.fillRect((ox + x) * u, (oy + y) * u, u, u);
  };
  for (let y = 0; y < CHEST.h; y++) for (let x = 0; x < w; x++) put(x, y, y === CHEST.h - 1 ? hemOf(kit) : kitCell(kit, x, y, panel));
  if (panel === 'side') return;
  for (let x = 6; x < 14; x++) put(x, 0, hemOf(kit));
  if (panel === 'back') {
    drawNumber(put, number, 10, 6, true, kit);
    return;
  }
  for (let x = 8; x < 12; x++) put(x, 1, hemOf(kit));
  const crest: [number, number, string][] = [[14, 5, kit.number], [15, 5, kit.number], [14, 6, kit.number], [15, 6, contrast(kit.number)], [14, 7, kit.number], [15, 7, kit.number]];
  for (const [x, y, c] of crest) put(x, y, c);
  if (kit.pattern !== 'flag' && kit.pattern !== 'tape') drawNumber(put, number, 10, 10, false, kit);
}

/** The cloth of one player. Cells are drawn large, so their edges stay sharp up close. */
export function kitTexture(kit: Kit, number: number, hero: boolean): Texture {
  const u = hero ? GRAPHICS.cloth.hero : GRAPHICS.cloth.rest;
  const { el, ctx } = canvas(ATLAS.w * u, ATLAS.h * u);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, el.width, el.height);
  const n = String(number);
  paintPanel(ctx, ATLAS.front[0], 0, u, 'front', kit, n);
  paintPanel(ctx, ATLAS.left[0], 0, u, 'side', kit, n);
  paintPanel(ctx, ATLAS.back[0], 0, u, 'back', kit, n);
  paintPanel(ctx, ATLAS.right[0], 0, u, 'side', kit, n);
  const [sx, sy] = ATLAS.sleeve;
  for (let y = -2; y < SLEEVE.h; y++)
    for (let x = 0; x < SLEEVE.w + 1; x++) {
      ctx.fillStyle = y === SLEEVE.h - 1 ? hemOf(kit) : kitCell(kit, Math.min(x, SLEEVE.w - 1), Math.max(0, y), 'sleeve');
      ctx.fillRect((sx + x) * u, (sy + y) * u, u, u);
    }
  return toTexture(el, false, 8);
}

const jerseyCache = new Map<string, string>();

/** Little blocky shirt for buttons, brackets and the locker room. */
export function jerseyIcon(kit: Kit, number?: number): string {
  const key = JSON.stringify(kit) + (number ?? '');
  const hit = jerseyCache.get(key);
  if (hit) return hit;
  const [W, H, u] = [32, 28, 5];
  const { el, ctx } = canvas(W * u, H * u);
  const cells = new Map<string, string>();
  const put = (x: number, y: number, c: string): void => void cells.set(`${x},${y}`, c);
  const [bx, by] = [6, 2];
  for (let y = 0; y < CHEST.h; y++) for (let x = 0; x < CHEST.w; x++) if (y > 1 || x < 7 || x > 12) put(bx + x, by + y, y === CHEST.h - 1 ? hemOf(kit) : kitCell(kit, x, y, 'front'));
  for (let x = 6; x < 14; x++) put(bx + x, by + 2, hemOf(kit));
  for (const x of [6, 13]) for (const y of [0, 1]) put(bx + x, by + y, hemOf(kit));
  for (let y = 1; y < 10; y++)
    for (let x = 0; x < 5; x++) {
      const c = y === 9 ? hemOf(kit) : kitCell(kit, x, y, 'sleeve');
      put(1 + x, by + y, c);
      put(W - 2 - x, by + y, c);
    }
  if (number !== undefined) drawNumber((x, y, c) => put(bx + x, by + y, c), String(number), 10, 7, true, kit);
  ctx.fillStyle = '#1d2f38';
  for (const k of cells.keys()) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    ctx.fillRect((x - 1) * u, (y - 1) * u, u * 3, u * 3);
  }
  for (const [k, c] of cells) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    ctx.fillStyle = c;
    ctx.fillRect(x * u, y * u, u, u);
    // A sliver of shade where the sleeves meet the body.
    if ((x === bx || x === bx + CHEST.w - 1) && y > by + 9) {
      ctx.fillStyle = 'rgba(10,20,30,.13)';
      ctx.fillRect(x * u, y * u, u, u);
    }
  }
  const url = el.toDataURL();
  jerseyCache.set(key, url);
  return url;
}
