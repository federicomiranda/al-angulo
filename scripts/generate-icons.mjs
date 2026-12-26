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
const INK = hex('#16324f');
const WHITE = [255, 255, 255];
const SOL = hex('#ffd02e');
const clamp = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const segment = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
};

const PHI = (1 + Math.sqrt(5)) / 2;
const SPOTS = [
  [0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI], [1, PHI, 0], [-1, PHI, 0],
  [1, -PHI, 0], [-1, -PHI, 0], [PHI, 0, 1], [-PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, -1],
].map((v) => {
  const l = Math.hypot(...v);
  // Tilted a little so it does not look like a clip-art ball.
  const [x, y, z] = v.map((c) => c / l);
  const a = 0.38;
  const b = -0.3;
  const y1 = y * Math.cos(a) - z * Math.sin(a);
  const z1 = y * Math.sin(a) + z * Math.cos(a);
  return [x * Math.cos(b) + z1 * Math.sin(b), y1, -x * Math.sin(b) + z1 * Math.cos(b)];
});

/** Colour at a point, with x and y in 0..1. A ball tucked in the top corner. */
function paint(x, y, zoom) {
  const u = (x - 0.5) / zoom + 0.5;
  const v = (y - 0.5) / zoom + 0.5;
  let c = mix(hex('#2f9bf0'), hex('#8ad6ff'), clamp(y * 1.3));
  if (v > 0.8) c = Math.floor((u + 2) * 5) % 2 ? hex('#6fc544') : hex('#55b03a');

  // Net
  if (u > 0.2 && v > 0.2 && v < 0.8) {
    const g = 0.085;
    const near = (t) => Math.abs((((t - 0.2) % g) + g) % g - g / 2);
    if (near(u + v * 0.12) < 0.0065 || near(v) < 0.0065) c = mix(c, WHITE, 0.62);
  }
  // Post and crossbar, outlined
  const frame = Math.min(segment(u, v, 0.2, 0.2, 0.2, 0.83), segment(u, v, 0.2, 0.2, 1.6, 0.2));
  if (frame < 0.066) c = INK;
  if (frame < 0.043) c = WHITE;

  // Curved trail
  const t = clamp((0.98 - v) / 0.5);
  const cx = 0.93 - 0.3 * t - 0.25 * t * (1 - t);
  const w = 0.012 + 0.085 * t;
  if (v > 0.5 && v < 1 && Math.abs(u - cx) < w) c = SOL;

  // Ball
  const bx = (u - 0.56) / 0.27;
  const by = (v - 0.51) / 0.27;
  const r = Math.hypot(bx, by);
  if (r < 1.1) c = INK;
  if (r < 1) {
    const n = [bx, -by, Math.sqrt(1 - r * r)];
    let first = -1;
    let second = -1;
    for (const s of SPOTS) {
      const k = n[0] * s[0] + n[1] * s[1] + n[2] * s[2];
      if (k > first) [first, second] = [k, first];
      else if (k > second) second = k;
    }
    const light = 0.8 + 0.25 * clamp(n[0] * -0.4 + n[1] * 0.7 + n[2] * 0.5);
    c = first > 0.925 || first - second < 0.028 ? INK : WHITE.map((k) => Math.min(255, k * light));
  }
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
