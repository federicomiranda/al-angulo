import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { makeRng, range } from '../core/math';
import type { Kit } from '../game/data/teams';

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

export function grassTexture(light: string, dark: string): Texture {
  const S = 1024;
  const { el, ctx } = canvas(S, S);
  const rng = makeRng(7);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, S, S / 2);
  // A second, softer pass of the mower crossing the first one.
  ctx.globalAlpha = 0.055;
  ctx.fillStyle = '#fbffd0';
  ctx.fillRect(0, 0, S / 2, S);
  ctx.globalAlpha = 1;
  for (let i = 0; i < 15000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const l = range(5, 15, rng);
    const lightBlade = rng() > 0.5;
    ctx.strokeStyle = lightBlade ? `rgba(214,255,140,${range(0.05, 0.2, rng)})` : `rgba(8,74,30,${range(0.05, 0.2, rng)})`;
    ctx.lineWidth = range(1, 2.4, rng);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + range(-3, 3, rng), y - l * 0.5, x + range(-5, 5, rng), y - l);
    ctx.stroke();
  }
  return toTexture(el, true, 16);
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
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.arc(cell * (i + 0.5), cell * (j + 0.5), 9, 0, 7);
      ctx.fill();
    }
  const t = toTexture(el, true, 8);
  t.repeat.set(1 / NET_TILE, 1 / NET_TILE);
  return t;
}

/** Paints a shirt pattern inside a rectangle. Used by the 3D kits and the UI icons. */
export function paintKit(ctx: Ctx, x: number, y: number, w: number, h: number, kit: Kit): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = kit.base;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = kit.second;
  switch (kit.pattern) {
    case 'stripes': {
      const n = 7;
      for (let i = 1; i < n; i += 2) ctx.fillRect(x + (w * i) / n, y, w / n, h);
      break;
    }
    case 'pinstripes':
      for (let i = 1; i < 10; i++) ctx.fillRect(x + (w * i) / 10 - w * 0.008, y, w * 0.016, h);
      break;
    case 'hoops':
      for (let i = 1; i < 7; i += 2) ctx.fillRect(x, y + (h * i) / 7, w, h / 7);
      break;
    case 'band':
      ctx.fillRect(x, y + h * 0.4, w, h * 0.24);
      break;
    case 'halves':
      ctx.fillRect(x + w / 2, y, w / 2, h);
      break;
    case 'sash':
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.02);
      ctx.lineTo(x + w * 0.27, y + h * 0.02);
      ctx.lineTo(x + w, y + h * 0.76);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w * 0.74, y + h);
      ctx.lineTo(x, y + h * 0.28);
      ctx.fill();
      break;
    case 'checks': {
      const n = 6;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) if ((i + j) % 2) ctx.fillRect(x + (w * i) / n, y + (h * j) / n, w / n + 0.5, h / n + 0.5);
      break;
    }
    case 'chevron':
      ctx.lineWidth = h * 0.11;
      ctx.strokeStyle = kit.second;
      for (const o of [0.34, 0.54]) {
        ctx.beginPath();
        ctx.moveTo(x - w * 0.05, y + h * (o - 0.2));
        ctx.lineTo(x + w / 2, y + h * (o + 0.12));
        ctx.lineTo(x + w * 1.05, y + h * (o - 0.2));
        ctx.stroke();
        ctx.lineWidth = h * 0.05;
      }
      break;
    case 'rays': {
      const cx = x + w / 2;
      const cy = y + h * 0.62;
      for (let i = 0; i < 16; i += 2) {
        const a = (i / 16) * Math.PI * 2;
        const b = ((i + 1) / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * w * 2, cy + Math.sin(a) * w * 2);
        ctx.lineTo(cx + Math.cos(b) * w * 2, cy + Math.sin(b) * w * 2);
        ctx.fill();
      }
      break;
    }
    case 'solid':
      break;
  }
  ctx.restore();
}

/**
 * Shirt atlas: front on the left half, back (with number) on the right, and a
 * white strip at the bottom for the vertex-coloured parts.
 */
export function kitTexture(kit: Kit, number: number, hero: boolean): Texture {
  const H = hero ? 512 : 256;
  const { el, ctx } = canvas(H * 2, H);
  const body = H * 0.9;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, H * 2, H);
  paintKit(ctx, 0, 0, H, body, kit);
  paintKit(ctx, H, 0, H, body, kit);

  // Collar and hem.
  ctx.fillStyle = kit.pattern === 'solid' ? kit.second : kit.number;
  ctx.globalAlpha = 0.9;
  ctx.fillRect(0, body * 0.94, H * 2, body * 0.06);
  ctx.globalAlpha = 1;

  const text = (n: string, cx: number, cy: number, size: number): void => {
    ctx.font = `${size}px Chango, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = outlineFor(kit);
    ctx.strokeText(n, cx, cy);
    ctx.fillStyle = kit.number;
    ctx.fillText(n, cx, cy);
  };
  text(String(number), H * 1.5, body * 0.5, H * 0.46);
  text(String(number), H * 0.5 + H * 0.14, body * 0.34, H * 0.15);

  // Toy badge on the chest.
  ctx.fillStyle = kit.number;
  ctx.beginPath();
  ctx.arc(H * 0.5 - H * 0.15, body * 0.34, H * 0.055, 0, 7);
  ctx.fill();
  ctx.fillStyle = kit.base;
  ctx.beginPath();
  ctx.arc(H * 0.5 - H * 0.15, body * 0.34, H * 0.028, 0, 7);
  ctx.fill();
  return toTexture(el, false, 4);
}

const isLight = (hex: string): boolean => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 140;
};
const outlineFor = (kit: Kit): string => {
  if (isLight(kit.number)) return isLight(kit.base) ? '#1c2a4a' : kit.base;
  return isLight(kit.base) ? kit.base : '#ffffff';
};

export interface AdSpec {
  text: string;
  bg: string;
  fg: string;
  accent: string;
}

export const ADS: readonly AdSpec[] = [
  { text: 'YERBA LA GAMBETA', bg: '#0f8a4a', fg: '#fff4c9', accent: '#ffd02e' },
  { text: 'ALFAJORES RULO', bg: '#7b3fe4', fg: '#ffffff', accent: '#ffb84d' },
  { text: 'PIZZERÍA LA MUZZA', bg: '#e8323c', fg: '#ffffff', accent: '#ffd02e' },
  { text: 'GOLAZO PARTY', bg: '#ffd02e', fg: '#16324f', accent: '#ff4d4d' },
  { text: 'CHORI AL PASO', bg: '#ff7f1f', fg: '#ffffff', accent: '#16324f' },
  { text: 'KIOSCO EL TRÉBOL', bg: '#12a8e0', fg: '#ffffff', accent: '#c8ff5c' },
  { text: 'DULCE DE LECHE DOÑA PETA', bg: '#fff0d6', fg: '#8a4a1c', accent: '#e8323c' },
  { text: 'REMISES EL RAYO', bg: '#16324f', fg: '#ffffff', accent: '#ffd02e' },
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
    ctx.fillStyle = ad.accent;
    for (const s of [0, 1]) {
      ctx.beginPath();
      ctx.arc(s * W, y + row / 2, row * 0.62, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = ad.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = row * 0.62;
    ctx.font = `${size}px Chango, "Arial Black", sans-serif`;
    const max = W - row * 1.7;
    const w = ctx.measureText(ad.text).width;
    if (w > max) size *= max / w;
    ctx.font = `${size}px Chango, "Arial Black", sans-serif`;
    ctx.fillText(ad.text, W / 2, y + row * 0.53);
  });
  return toTexture(el, false, 8);
}

export const TRAPOS: readonly AdSpec[] = [
  { text: 'DEL POTRERO A LA GLORIA', bg: '#ffffff', fg: '#1f6fd0', accent: '#6cc5f5' },
  { text: 'ALENTAR O ALENTAR', bg: '#ffd02e', fg: '#16324f', accent: '#ff4d4d' },
  { text: 'LA 12 Y MEDIA', bg: '#e8323c', fg: '#ffffff', accent: '#ffd02e' },
  { text: 'BARRIO GOLAZO PRESENTE', bg: '#16324f', fg: '#ffffff', accent: '#39b6ff' },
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
    ctx.fillRect(0, y, W, row * 0.14);
    ctx.fillRect(0, y + row * 0.86, W, row * 0.14);
    let size = row * 0.4;
    ctx.font = `${size}px Chango, "Arial Black", sans-serif`;
    const w = ctx.measureText(t.text).width;
    if (w > W * 0.92) size *= (W * 0.92) / w;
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

const jerseyCache = new Map<string, string>();

/** Little shirt for buttons, brackets and the locker room. */
export function jerseyIcon(kit: Kit, number?: number): string {
  const key = JSON.stringify(kit) + (number ?? '');
  const hit = jerseyCache.get(key);
  if (hit) return hit;
  const S = 160;
  const { el, ctx } = canvas(S, S);
  const shape = new Path2D(
    'M52 16 L22 30 Q8 38 6 54 L4 70 Q4 76 10 77 L32 82 L36 74 L36 138 Q36 146 44 146 L116 146 Q124 146 124 138 L124 74 L128 82 L150 77 Q156 76 156 70 L154 54 Q152 38 138 30 L108 16 Q80 38 52 16 Z',
  );
  ctx.save();
  ctx.clip(shape);
  paintKit(ctx, 30, 14, 100, 134, kit);
  ctx.fillStyle = kit.pattern === 'solid' || kit.pattern === 'band' ? kit.base : kit.second;
  if (kit.pattern === 'sash' || kit.pattern === 'chevron') ctx.fillStyle = kit.base;
  ctx.fillRect(0, 0, 34, S);
  ctx.fillRect(126, 0, 34, S);
  ctx.fillStyle = 'rgba(0,0,0,.14)';
  ctx.fillRect(32, 40, 3, 110);
  ctx.fillRect(125, 40, 3, 110);
  ctx.restore();
  ctx.strokeStyle = '#16324f';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke(shape);
  if (number !== undefined) {
    ctx.font = '52px Chango, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 9;
    ctx.strokeStyle = outlineFor(kit);
    ctx.strokeText(String(number), 80, 92);
    ctx.fillStyle = kit.number;
    ctx.fillText(String(number), 80, 92);
  }
  const url = el.toDataURL();
  jerseyCache.set(key, url);
  return url;
}
