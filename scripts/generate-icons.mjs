// Draws the app icons from scratch (no image assets) and writes them as PNG.
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};
const png = (w, h, rgba) => {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const INK = hex('#1d2f38');
const WHITE = [255, 255, 255];
const SOL = hex('#f4c23c');
const clamp = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** The classic ball: twelve pentagons and twenty hexagons, as the game paints it. */
const PHI = (1 + Math.sqrt(5)) / 2;
const both = [-1, 1];
const unit = (v) => v.map((q) => q / Math.hypot(...v));
const PENTAGONS = both.flatMap((a) => both.flatMap((b) => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]])).map(unit);
const HEXAGONS = [...both.flatMap((a) => both.flatMap((b) => both.map((c) => [a, b, c]))), ...both.flatMap((a) => both.flatMap((b) => [[0, b * PHI, a / PHI], [b * PHI, a / PHI, 0], [a / PHI, 0, b * PHI]]))].map(unit);
const PANELS = [...PENTAGONS.map((n) => ({ n, d: 2.32744, five: true })), ...HEXAGONS.map((n) => ({ n, d: 2.26728, five: false }))];
/** Leaning a little, so that a pentagon looks almost at the player. */
const TURN = [0.44, -0.24];
function ballColour(x, y) {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const [ca, sa, cb, sb] = [Math.cos(TURN[0]), Math.sin(TURN[0]), Math.cos(TURN[1]), Math.sin(TURN[1])];
  const [x1, z1] = [x * ca + z * sa, z * ca - x * sa];
  const p = [x1, y * cb - z1 * sb, z1 * cb + y * sb];
  let [best, second, five] = [-9, -9, false];
  for (const f of PANELS) {
    const k = (f.n[0] * p[0] + f.n[1] * p[1] + f.n[2] * p[2]) / f.d;
    if (k > best) [second, best, five] = [best, k, f.five];
    else if (k > second) second = k;
  }
  const seam = !five && best - second < 0.008;
  const light = 0.7 + 0.36 * clamp(-0.42 * x + 0.62 * y + 0.66 * z);
  return (five ? hex('#24333f') : seam ? hex('#aab4ba') : [252, 253, 253]).map((q) => Math.min(255, q * light));
}
/** Middle and radius of the ball on the icon. */
const BALL = { x: 0.56, y: 0.54, r: 0.275 };

/** Colour at a point, with x and y in 0..1. A ball tucked in the top corner. */
function paint(x, y, zoom) {
  const u = (x - 0.5) / zoom + 0.5;
  const v = (y - 0.5) / zoom + 0.5;
  // Sky and grass in flat steps
  let c = mix(hex('#5f9fc4'), hex('#a4c6d6'), clamp(Math.floor(y * 8) / 6));
  if (v > 0.84) c = Math.floor((u + 2) * 6) % 2 ? hex('#2f8a4d') : hex('#287d44');

  // Net
  if (u > 0.2 && v > 0.2 && v < 0.84) {
    const g = 0.104;
    const line = (t) => (((t - 0.13) % g) + g) % g < 0.013;
    if (line(u) || line(v)) c = mix(c, WHITE, 0.5);
  }
  // Post and crossbar: square beams with an outline
  const beam = (grow) => (u > 0.115 - grow && u < 0.2 + grow && v > 0.115 - grow && v < 0.84 + (grow ? 0.02 : 0)) || (v > 0.115 - grow && v < 0.2 + grow && u > 0.115 - grow);
  if (beam(0.024)) c = INK;
  if (beam(0)) c = v > 0.175 && u > 0.2 ? hex('#d5dde0') : u > 0.175 && v > 0.2 ? hex('#d5dde0') : WHITE;

  // Trail: blocks that climb to the ball
  for (const [tx, ty, size] of [[0.9, 0.93, 0.05], [0.845, 0.85, 0.07], [0.775, 0.765, 0.095]]) if (Math.max(Math.abs(u - tx), Math.abs(v - ty)) < size / 2 + 0.012) c = SOL;

  // Ball
  const d = Math.hypot(u - BALL.x, v - BALL.y);
  if (d < BALL.r + 0.026) c = d < BALL.r ? ballColour((u - BALL.x) / BALL.r, (BALL.y - v) / BALL.r) : INK;
  return c;
}

function draw(size, { zoom = 1, radius = 0 } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const SS = size >= 512 ? 3 : 4; // Big icons need less supersampling.
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0, 0];
      for (let i = 0; i < SS; i++)
        for (let j = 0; j < SS; j++) {
          const u = (x + (i + 0.5) / SS) / size;
          const v = (y + (j + 0.5) / SS) / size;
          const dx = Math.max(0, Math.abs(u - 0.5) - 0.5 + radius);
          const dy = Math.max(0, Math.abs(v - 0.5) - 0.5 + radius);
          if (radius && Math.hypot(dx, dy) > radius) continue;
          const c = paint(u, v, zoom);
          for (let k = 0; k < 3; k++) sum[k] += c[k];
          sum[3]++;
        }
      const o = (y * size + x) * 4;
      if (!sum[3]) continue;
      for (let k = 0; k < 3; k++) buf[o + k] = sum[k] / sum[3];
      buf[o + 3] = (sum[3] / (SS * SS)) * 255;
    }
  return png(size, size, buf);
}

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const files = {
  'icon-192.png': () => draw(192, { radius: 0.22 }),
  'icon-512.png': () => draw(512, { radius: 0.22 }),
  // Maskable icons keep the drawing inside the central safe zone.
  'icon-maskable-192.png': () => draw(192, { zoom: 0.8 }),
  'icon-maskable-512.png': () => draw(512, { zoom: 0.8 }),
  'apple-touch-icon.png': () => draw(180),
  'favicon-48.png': () => draw(48, { radius: 0.2 }),
};
// Only redraws what is older than this script; `--force` redraws everything.
const made = statSync(new URL(import.meta.url)).mtimeMs;
const stale = Object.keys(files).filter((name) => {
  const target = new URL(name, out);
  return process.argv.includes('--force') || !existsSync(target) || statSync(target).mtimeMs < made;
});
for (const name of stale) writeFileSync(new URL(name, out), files[name]());
console.log(stale.length ? `Íconos: ${stale.join(', ')}` : 'Íconos al día');
