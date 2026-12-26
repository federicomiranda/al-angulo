import type { Texture } from 'three';
import type { BallDesign } from '../game/data/shop';
import { TAU, clamp } from '../core/math';
import { canvas, toTexture } from './textures';

type Rgb = [number, number, number];
type Dir = readonly [number, number, number];
/** A panel centre with two directions along the surface, to draw shapes around it. */
interface Spot {
  c: Dir;
  u: Dir;
  v: Dir;
}

const unit = ([x, y, z]: Dir): Dir => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const cross = (a: Dir, b: Dir): Dir => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const spot = (c: Dir): Spot => {
  const n = unit(c);
  const u = unit(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n));
  return { c: n, u, v: cross(n, u) };
};

const PHI = (1 + Math.sqrt(5)) / 2;
const both = [-1, 1];
/** The twelve pentagons of the ball everybody draws. */
const PENTAGONS: readonly Spot[] = both.flatMap((a) => both.flatMap((b) => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]] as Dir[])).map(spot);
/** Its twenty hexagons. */
const HEXAGONS: readonly Spot[] = [
  ...both.flatMap((a) => both.flatMap((b) => both.map((c): Dir => [a, b, c]))),
  ...both.flatMap((a) => both.flatMap((b) => [[0, b * PHI, a / PHI], [b * PHI, a / PHI, 0], [a / PHI, 0, b * PHI]] as Dir[])),
].map(spot);
/** Distance from the centre of the ball to each kind of panel, for a seam of length one. */
const PENT_D = 2.32744;
const HEX_D = 2.26728;

/** Six panels, one per side, each one turned with respect to its neighbours. */
const SIDES: readonly Spot[] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Dir[]).flatMap((c, i) =>
  both.map((s): Spot => {
    const u: Dir = [[0, 1, 0], [0, 0, 1], [1, 0, 0]][i] as unknown as Dir;
    const n: Dir = [c[0] * s, c[1] * s, c[2] * s];
    return { c: n, u, v: cross(n, u) };
  }),
);
/** Four panels, as far from each other as they can be. */
const CORNERS: readonly Spot[] = ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as Dir[]).map(spot);

const dot = (a: Dir, x: number, y: number, z: number): number => a[0] * x + a[1] * y + a[2] * z;
const angle = (cos: number): number => Math.acos(clamp(cos, -1, 1));
/** 1 inside, 0 outside, with an edge as wide as a texel. */
const inside = (d: number, aa: number): number => clamp(0.5 - d / aa);
/** A line of half width `w` along d = 0. */
const line = (d: number, w: number, aa: number): number => inside(Math.abs(d) - w, aa);

const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function nearest(list: readonly Spot[], x: number, y: number, z: number): { s: Spot; i: number; cos: number } {
  let i = 0;
  let cos = -2;
  for (let k = 0; k < list.length; k++) {
    const d = dot(list[k]!.c, x, y, z);
    if (d > cos) {
      cos = d;
      i = k;
    }
  }
  return { s: list[i]!, i, cos };
}

/** Panel of the classic ball under a point, and how far the closest seam is, in radians. */
export function panelAt(x: number, y: number, z: number): { pentagon: boolean; seam: number } {
  let best = -9;
  let second = -9;
  let pentagon = false;
  const see = (list: readonly Spot[], d: number, five: boolean): void => {
    for (const s of list) {
      const k = dot(s.c, x, y, z) / d;
      if (k > best) {
        second = best;
        best = k;
        pentagon = five;
      } else if (k > second) second = k;
    }
  };
  see(PENTAGONS, PENT_D, true);
  see(HEXAGONS, HEX_D, false);
  return { pentagon, seam: (best - second) / 0.3 };
}

const GROOVE: Rgb = [92, 104, 112];

/**
 * Colour of the ball in a direction. Everything the game draws of a ball comes
 * from here: the one on the pitch, its close-up and the icons.
 */
export function paintBall(d: BallDesign, aa: number): (x: number, y: number, z: number, out: Rgb) => void {
  const base = rgb(d.base);
  const mark = rgb(d.mark);
  const extra = rgb(d.extra);
  const over = (out: Rgb, c: Rgb, k: number): void => {
    if (k <= 0) return;
    for (let i = 0; i < 3; i++) out[i] = out[i]! + (c[i]! - out[i]!) * k;
  };
  const start = (out: Rgb): void => {
    out[0] = base[0];
    out[1] = base[1];
    out[2] = base[2];
  };
  const JABU: Rgb[] = [mark, extra, rgb('#2f9e5b'), rgb('#d8433b')];
  switch (d.style) {
    case 'classic':
      return (x, y, z, out) => {
        start(out);
        const { pentagon, seam } = panelAt(x, y, z);
        if (pentagon) over(out, mark, inside(-seam / 2, aa));
        else {
          over(out, mark, inside(seam / 2, aa) * 0.2);
          over(out, GROOVE, line(seam / 2, 0.006, aa) * 0.75);
        }
      };
    case 'tango':
    case 'azteca':
      return (x, y, z, out) => {
        start(out);
        // Twelve white circles; what is left between them makes the famous triads.
        const a = angle(nearest(PENTAGONS, x, y, z).cos);
        if (d.style === 'tango') {
          over(out, mark, inside(0.492 - a, aa));
          over(out, base, line(a - 0.539, 0.011, aa));
          return;
        }
        over(out, mark, inside(0.478 - a, aa));
        over(out, base, line(a - 0.506, 0.008, aa));
        if (a < 0.522) return;
        // Steps carved in the triad, like the frets of a temple.
        const { s } = nearest(HEXAGONS, x, y, z);
        const turn = Math.atan2(dot(s.v, x, y, z), dot(s.u, x, y, z)) / TAU + 1;
        const step = Math.floor((a - 0.522) / 0.034) + Math.floor(turn * 18);
        if (step % 2) over(out, extra, 1);
      };
    case 'teamgeist':
      return (x, y, z, out) => {
        start(out);
        const { s, cos } = nearest(SIDES, x, y, z);
        const u = Math.abs(Math.atan2(dot(s.u, x, y, z), cos));
        const v = Math.abs(Math.atan2(dot(s.v, x, y, z), cos));
        // A propeller: a waist and two round blades.
        const wide = 0.1 + 0.2 * Math.sin(clamp(u / 0.66) * Math.PI * 0.62);
        const f = Math.max(v - wide, Math.hypot(Math.max(0, u - 0.44), v) - 0.29 + (u < 0.44 ? 1e-3 : 0));
        over(out, GROOVE, line(f - 0.19, 0.005, aa) * 0.6);
        over(out, extra, inside(f - 0.035, aa));
        over(out, mark, inside(f, aa));
        over(out, base, line(v, 0.012, aa) * inside(u - 0.3, aa));
      };
    case 'jabulani':
      return (x, y, z, out) => {
        start(out);
        const { s, i, cos } = nearest(CORNERS, x, y, z);
        const a = angle(cos);
        const phi = Math.atan2(dot(s.v, x, y, z), dot(s.u, x, y, z));
        const r = 0.66 + 0.13 * Math.cos(phi * 3);
        // Each corner turns with its own colour, inside a dark outline.
        const blade = (((phi * 3) / TAU + a * 0.9) % 1 + 1) % 1;
        over(out, JABU[i]!, inside(a - r * 0.93, aa) * inside(r * 0.66 - a, aa) * inside(Math.abs(blade - 0.5) - 0.36, aa * 2));
        over(out, [32, 35, 44], line(a - r, 0.022, aa));
        over(out, GROOVE, line(a - r * 0.52, 0.005, aa) * 0.55);
      };
    case 'star':
      return (x, y, z, out) => {
        start(out);
        const { s, cos } = nearest(PENTAGONS, x, y, z);
        const a = angle(cos);
        const phi = Math.atan2(dot(s.v, x, y, z), dot(s.u, x, y, z));
        const wedge = TAU / 10;
        const psi = Math.abs(((((phi % (wedge * 2)) + wedge * 2) % (wedge * 2)) - wedge));
        const [ro, ri] = [0.47, 0.2];
        const edge = (ro * ri * Math.sin(wedge)) / (ri * Math.sin(psi) + ro * Math.sin(wedge - psi));
        over(out, extra, inside(a - edge - 0.05, aa));
        over(out, mark, inside(a - edge, aa));
      };
    case 'swirl':
      return (x, y, z, out) => {
        start(out);
        const turn = Math.atan2(z, x) / TAU + 1;
        const k = (((turn + y * 0.22) * 3) % 1) - 0.5;
        const round = Math.max(0.2, Math.sqrt(1 - y * y));
        over(out, mark, inside(Math.abs(k) * 2 * round - 0.3, aa * 3));
        over(out, extra, inside((Math.abs(Math.abs(k) - 0.36) - 0.06) * 2 * round, aa * 3));
      };
    case 'beach':
      return (x, y, z, out) => {
        start(out);
        const turn = (Math.atan2(z, x) / TAU + 1) * 6;
        const slice = Math.floor(turn) % 6;
        const round = Math.sqrt(1 - y * y);
        const edge = Math.min(turn % 1, 1 - (turn % 1)) * round;
        if (slice % 2 === 0) over(out, [mark, extra, rgb('#ffd02e')][slice / 2]!, inside(-edge, aa * 2));
        over(out, base, inside(round - 0.3, aa));
      };
  }
}

const SKIN_W = 1024;
const skins = new Map<BallDesign, Texture>();

/** The whole ball unrolled on a rectangle, ready for a sphere. Made once per design. */
export function ballTexture(d: BallDesign): Texture {
  const made = skins.get(d);
  if (made) return made;
  const [w, h] = [SKIN_W, SKIN_W / 2];
  const { el, ctx } = canvas(w, h);
  const img = ctx.createImageData(w, h);
  const paint = paintBall(d, (Math.PI / h) * 1.5);
  const c: Rgb = [0, 0, 0];
  for (let j = 0, o = 0; j < h; j++) {
    const theta = ((j + 0.5) / h) * Math.PI;
    const s = Math.sin(theta);
    const y = Math.cos(theta);
    for (let i = 0; i < w; i++, o += 4) {
      const phi = ((i + 0.5) / w) * TAU;
      paint(-Math.cos(phi) * s, y, Math.sin(phi) * s, c);
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = toTexture(el, false, 8);
  skins.set(d, t);
  return t;
}

const icons = new Map<BallDesign, string>();

/** The ball seen from the front, with its light and its outline, for buttons and cards. */
export function ballIcon(d: BallDesign, size = 200): string {
  const made = icons.get(d);
  if (made) return made;
  const { el, ctx } = canvas(size, size);
  const img = ctx.createImageData(size, size);
  const r = size / 2 - 2;
  const rim = size * 0.045;
  const paint = paintBall(d, 2.4 / r);
  const c: Rgb = [0, 0, 0];
  // A quarter turn off the axis, so that no panel looks straight at the player.
  const [ca, sa, cb, sb] = [Math.cos(0.42), Math.sin(0.42), Math.cos(-0.3), Math.sin(-0.3)];
  for (let j = 0, o = 0; j < size; j++)
    for (let i = 0; i < size; i++, o += 4) {
      const px = i + 0.5 - size / 2;
      const py = size / 2 - j - 0.5;
      const dist = Math.hypot(px, py);
      // Under the outline the ball ends at its own edge.
      const fit = 1 / Math.max(r - rim, dist);
      const x = px * fit;
      const y = py * fit;
      const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      const x1 = x * ca + z * sa;
      const z1 = z * ca - x * sa;
      paint(x1, y * cb - z1 * sb, z1 * cb + y * sb, c);
      const light = 0.66 + 0.4 * clamp(-0.42 * x + 0.62 * y + 0.66 * z);
      const shine = Math.pow(clamp(-0.4 * x + 0.55 * y + 0.73 * z), 26) * 60;
      const ink = clamp(dist - (r - rim) + 0.5);
      for (let k = 0; k < 3; k++) img.data[o + k] = (c[k]! * light + shine) * (1 - ink) + [29, 47, 56][k]! * ink;
      img.data[o + 3] = clamp(r - dist + 0.5) * 255;
    }
  ctx.putImageData(img, 0, 0);
  const url = el.toDataURL();
  icons.set(d, url);
  return url;
}
