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
  // Broad, very faint patches: a real pitch is never one flat colour.
  for (let i = 0; i < 26; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = range(90, 220, rng);
    const tone = rng() > 0.5 ? '210,230,150' : '6,46,30';
    for (const [ox, oy] of [
      [0, 0],
      [x > S / 2 ? -S : S, 0],
      [0, y > S / 2 ? -S : S],
    ] as const) {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(${tone},.045)`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
  }
  for (let i = 0; i < 15000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const l = range(5, 14, rng);
    const lightBlade = rng() > 0.5;
    ctx.strokeStyle = lightBlade ? `rgba(176,214,128,${range(0.03, 0.13, rng)})` : `rgba(6,42,26,${range(0.04, 0.15, rng)})`;
    ctx.lineWidth = range(1, 2.2, rng);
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
export function paintKit(ctx: Ctx, x: number, y: number, w: number, h: number, kit: Kit, back = false): void {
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
      for (let i = 1; i < 12; i++) ctx.fillRect(x + (w * i) / 12 - w * 0.007, y, w * 0.014, h);
      break;
    case 'hoops':
      for (let i = 1; i < 9; i += 2) ctx.fillRect(x, y + (h * i) / 9, w, h / 9);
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
        for (let j = 0; j < n + 1; j++) if ((i + j) % 2) ctx.fillRect(x + (w * i) / n, y + (h * j) / (n + 1), (w / n) * 1.01, (h / (n + 1)) * 1.01);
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
    case 'flag':
      // Three ribbons that dip in the middle of the chest.
      if (back || !kit.ribbons) break;
      kit.ribbons.forEach((c, i) => {
        const top = y + h * (0.32 + i * 0.065);
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(x, top - h * 0.05);
        ctx.lineTo(x + w / 2, top + h * 0.05);
        ctx.lineTo(x + w, top - h * 0.05);
        ctx.lineTo(x + w, top + h * 0.017);
        ctx.lineTo(x + w / 2, top + h * 0.117);
        ctx.lineTo(x, top + h * 0.017);
        ctx.fill();
      });
      break;
    case 'solid':
      break;
  }
  ctx.restore();
}

/** Vertical bands of the kit atlas, in texture coordinates. */
export const ATLAS = { white: 0.04, sleeve: [0.1, 0.36], shirt: [0.36, 1] } as const;
/** Real size of the shirt in metres: keeps numbers from stretching. */
const SHIRT = { w: 0.554, h: 0.62 };
const NUMBER_FONT = '900 100px "Asap Variable", "Arial Black", sans-serif';

/** Digits centred on a point. `size` is the height of the figures. */
function drawNumber(ctx: Ctx, n: string, x: number, y: number, size: number, ink: string, edge: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.font = NUMBER_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('0');
  const tall = m.actualBoundingBoxAscent || 70;
  const k = size / tall;
  ctx.scale(k * (n.length > 1 ? 0.92 : 1), k);
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = 13;
  ctx.strokeStyle = edge;
  ctx.strokeText(n, 0, tall / 2);
  ctx.fillStyle = ink;
  ctx.fillText(n, 0, tall / 2);
  ctx.restore();
}

/** Toy crest: nobody's badge in particular. */
function drawBadge(ctx: Ctx, x: number, y: number, r: number, kit: Kit): void {
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y - r);
  ctx.lineTo(x + r, y + r * 0.2);
  ctx.quadraticCurveTo(x + r * 0.9, y + r, x, y + r * 1.4);
  ctx.quadraticCurveTo(x - r * 0.9, y + r, x - r, y + r * 0.2);
  ctx.closePath();
  ctx.fillStyle = kit.number;
  ctx.fill();
  ctx.fillStyle = contrast(kit.number);
  ctx.beginPath();
  ctx.arc(x, y - r * 0.02, r * 0.42, 0, 7);
  ctx.fill();
}

/**
 * Shirt atlas: front on the left half, back on the right, the sleeves in a band
 * under them, and white at the bottom for the vertex-coloured parts.
 */
export function kitTexture(kit: Kit, number: number, hero: boolean): Texture {
  const H = hero ? 1024 : 512;
  const { el, ctx } = canvas(H * 2, H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, H * 2, H);

  const kx = H / SHIRT.w;
  const ky = (H * (ATLAS.shirt[1] - ATLAS.shirt[0])) / SHIRT.h;
  const edge = outlineFor(kit);
  for (const back of [false, true]) {
    // From here on everything is drawn in metres.
    ctx.setTransform(kx, 0, 0, ky, back ? H : 0, 0);
    paintKit(ctx, 0, 0, SHIRT.w, SHIRT.h, kit, back);
    ctx.fillStyle = kit.trim === kit.base ? tint(kit.base, -0.12) : kit.trim;
    ctx.fillRect(0, SHIRT.h - 0.022, SHIRT.w, 0.022);
    const mid = SHIRT.w / 2;
    if (back) drawNumber(ctx, String(number), mid, 0.31, 0.225, kit.number, edge);
    else {
      drawBadge(ctx, mid + 0.088, 0.2, 0.021, kit);
      if (kit.pattern !== 'flag') drawNumber(ctx, String(number), mid, 0.3, 0.085, kit.number, edge);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const top = H * (1 - ATLAS.sleeve[1]);
  const tall = H * (ATLAS.sleeve[1] - ATLAS.sleeve[0]);
  for (const x of [0, H]) {
    const wraps = kit.pattern === 'stripes' || kit.pattern === 'checks' || kit.pattern === 'pinstripes';
    if (wraps) paintKit(ctx, x, top, H, tall, kit);
    else {
      ctx.fillStyle = kit.base;
      ctx.fillRect(x, top, H, tall);
    }
  }
  return toTexture(el, false, 8);
}

const channels = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const isLight = (hex: string): boolean => {
  const [r, g, b] = channels(hex);
  return r * 0.3 + g * 0.59 + b * 0.11 > 140;
};
const contrast = (hex: string): string => (isLight(hex) ? '#1c2434' : '#ffffff');
const tint = (hex: string, k: number): string => `rgb(${channels(hex).map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)).join(',')})`;
const outlineFor = (kit: Kit): string => {
  // On plain shirts the outline melts into the cloth and leaves a clean figure.
  if (kit.pattern === 'solid' || kit.pattern === 'rays' || kit.pattern === 'flag') return kit.base;
  return isLight(kit.number) ? '#1c2434' : '#ffffff';
};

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

const jerseyCache = new Map<string, string>();

/** Little shirt for buttons, brackets and the locker room. */
export function jerseyIcon(kit: Kit, number?: number): string {
  const key = JSON.stringify(kit) + (number ?? '');
  const hit = jerseyCache.get(key);
  if (hit) return hit;
  const S = 160;
  const { el, ctx } = canvas(S, S);
  const body = 'M52 15 L36 23 L36 138 Q36 146 44 146 L116 146 Q124 146 124 138 L124 23 L108 15 Q80 36 52 15 Z';
  const sleeve = 'M40 21 L22 30 Q8 38 6 54 L4 70 Q4 76 10 77 L32 82 L40 66 Z';
  const shape = new Path2D(
    'M52 15 L22 30 Q8 38 6 54 L4 70 Q4 76 10 77 L32 82 L36 74 L36 138 Q36 146 44 146 L116 146 Q124 146 124 138 L124 74 L128 82 L150 77 Q156 76 156 70 L154 54 Q152 38 138 30 L108 15 Q80 36 52 15 Z',
  );
  const flipped = (d: () => void): void => {
    ctx.save();
    ctx.translate(S, 0);
    ctx.scale(-1, 1);
    d();
    ctx.restore();
  };
  const arm = (): void => {
    ctx.save();
    ctx.clip(new Path2D(sleeve));
    ctx.translate(38, 22);
    ctx.rotate(0.5);
    if (kit.pattern === 'stripes' || kit.pattern === 'checks') paintKit(ctx, -46, -14, 62, 90, kit);
    else {
      ctx.fillStyle = kit.base;
      ctx.fillRect(-60, -30, 120, 130);
    }
    ctx.restore();
    // Cuff.
    ctx.save();
    ctx.clip(new Path2D(sleeve));
    ctx.strokeStyle = kit.trim;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(0, 74);
    ctx.lineTo(40, 83);
    ctx.stroke();
    ctx.restore();
  };
  arm();
  flipped(arm);
  ctx.save();
  ctx.clip(new Path2D(body));
  paintKit(ctx, 36, 14, 88, 134, kit);
  ctx.fillStyle = 'rgba(10,20,30,.1)';
  ctx.fillRect(34, 70, 5, 80);
  ctx.fillRect(121, 70, 5, 80);
  ctx.strokeStyle = kit.trim;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(50, 13);
  ctx.quadraticCurveTo(80, 36, 110, 13);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#1d2f38';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke(shape);
  if (number !== undefined) drawNumber(ctx, String(number), 80, 92, 46, kit.number, outlineFor(kit));
  const url = el.toDataURL();
  jerseyCache.set(key, url);
  return url;
}
