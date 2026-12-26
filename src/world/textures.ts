import { CanvasTexture, NearestFilter, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { makeRng, range } from '../core/math';

type Ctx = CanvasRenderingContext2D;

export function canvas(w: number, h: number): { el: HTMLCanvasElement; ctx: Ctx } {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const ctx = el.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  return { el, ctx };
}

export function toTexture(el: HTMLCanvasElement, repeat = false, anisotropy = 8): CanvasTexture {
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = anisotropy;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Side in metres of one grass tile: two mown bands. */
export const GRASS_TILE = 11;

/** Square cells across a tile: 12.5 cm each. */
const GRASS_CELLS = 88;

/** Two flat mown bands with a few slightly lighter and darker squares. */
export function grassTexture(light: string, dark: string): Texture {
  const S = GRASS_CELLS;
  const { el, ctx } = canvas(S, S);
  const rng = makeRng(7);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, S, S / 2);
  for (let i = 0; i < 900; i++) {
    const w = 1 + Math.floor(rng() * 3);
    const h = 1 + Math.floor(rng() * 2);
    ctx.fillStyle = rng() > 0.5 ? `rgba(206,232,150,${range(0.04, 0.1, rng)})` : `rgba(6,46,30,${range(0.04, 0.11, rng)})`;
    ctx.fillRect(Math.floor(rng() * S), Math.floor(rng() * S), w, h);
  }
  const t = toTexture(el, true, 16);
  t.magFilter = NearestFilter;
  return t;
}

/** One net tile is 3x3 cells. UVs are in metres, so the repeat sets the cell size. */
export const NET_TILE = 0.54;
export function netTexture(): Texture {
  const S = 256;
  const { el, ctx } = canvas(S, S);
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  const cell = S / 3;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const c = cell * (i + 0.5);
    ctx.moveTo(c, 0);
    ctx.lineTo(c, S);
    ctx.moveTo(0, c);
    ctx.lineTo(S, c);
  }
  ctx.stroke();
  const t = toTexture(el, true, 8);
  t.repeat.set(1 / NET_TILE, 1 / NET_TILE);
  return t;
}

export interface AdSpec {
  text: string;
  bg: string;
  fg: string;
  accent: string;
}

/** Quiet boards. The first one is blank: it goes right behind the goal. */
export const ADS: readonly AdSpec[] = [
  { text: '', bg: '#26343c', fg: '#a9b6b8', accent: '#26343c' },
  { text: 'YERBA LA GAMBETA', bg: '#24403a', fg: '#b7c7ba', accent: '#4d6d5f' },
  { text: 'ALFAJORES RULO', bg: '#353448', fg: '#bdbccb', accent: '#5b5a76' },
  { text: 'AL ÁNGULO', bg: '#26343c', fg: '#d9d3bd', accent: '#8a7d4f' },
  { text: 'CHORI AL PASO', bg: '#453a35', fg: '#cbbfb2', accent: '#7a6151' },
  { text: 'KIOSCO EL TRÉBOL', bg: '#28404a', fg: '#b4c5ca', accent: '#4f7079' },
  { text: 'PIZZERÍA LA MUZZA', bg: '#44333a', fg: '#cdbcbe', accent: '#75535c' },
  { text: 'REMISES EL RAYO', bg: '#2b3444', fg: '#b6bfcd', accent: '#54627c' },
];

/** Every ad takes one 1/8 strip of the atlas. */
export function adsTexture(): Texture {
  const W = 1536;
  const H = 1536;
  const row = H / ADS.length;
  const { el, ctx } = canvas(W, H);
  ADS.forEach((ad, i) => {
    const y = i * row;
    ctx.fillStyle = ad.bg;
    ctx.fillRect(0, y, W, row);
    if (!ad.text) return;
    ctx.fillStyle = ad.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${row * 0.44}px "Asap Variable", sans-serif`;
    ctx.letterSpacing = `${row * 0.05}px`;
    const w = ctx.measureText(ad.text).width;
    ctx.fillText(ad.text, W / 2, y + row * 0.53);
    ctx.fillStyle = ad.accent;
    for (const s of [-1, 1]) ctx.fillRect(W / 2 + s * (w / 2 + row * 0.62) - row * 0.28, y + row * 0.47, row * 0.56, row * 0.07);
  });
  return toTexture(el, false, 8);
}

export const TRAPOS: readonly AdSpec[] = [
  { text: 'DEL POTRERO A LA GLORIA', bg: '#cfd6d6', fg: '#46627a', accent: '#8fb0c2' },
  { text: 'ALENTAR O ALENTAR', bg: '#566a78', fg: '#d5dad6', accent: '#7f97a5' },
  { text: 'LA 12 Y MEDIA', bg: '#cfc8b6', fg: '#6a5146', accent: '#a8937c' },
  { text: 'EL ÁNGULO ES NUESTRO', bg: '#4c5b6b', fg: '#d5dad6', accent: '#8fb0c2' },
];

export function traposTexture(): Texture {
  const W = 1024;
  const H = 1024;
  const row = H / TRAPOS.length;
  const { el, ctx } = canvas(W, H);
  TRAPOS.forEach((t, i) => {
    const y = i * row;
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, y, W, row);
    ctx.fillStyle = t.accent;
    ctx.fillRect(0, y, W, row * 0.12);
    ctx.fillRect(0, y + row * 0.88, W, row * 0.12);
    let size = row * 0.34;
    ctx.font = `${size}px Chango, "Arial Black", sans-serif`;
    const w = ctx.measureText(t.text).width;
    if (w > W * 0.88) size *= (W * 0.88) / w;
    ctx.font = `${size}px Chango, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = t.fg;
    ctx.fillText(t.text, W / 2, y + row * 0.52);
  });
  return toTexture(el, false, 4);
}

export function softDot(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)'): Texture {
  const { el, ctx } = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return toTexture(el);
}
