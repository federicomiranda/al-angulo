import { BufferAttribute, BufferGeometry } from 'three';
import { clamp, lerp, smooth, TAU } from '../core/math';

/** One slice of a lofted shape: a rounded rectangle seen from above. */
export interface Slice {
  y: number;
  rx: number;
  rz: number;
  /** Shifts the slice forward or back. */
  z?: number;
  x?: number;
}

const superPoint = (a: number, rx: number, rz: number, n: number): [number, number] => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * rx, Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * rz];
};

/** Smooth closed body that goes through every slice, from bottom to top. */
export function loft(slices: readonly Slice[], o: { around?: number; between?: number; power?: number } = {}): BufferGeometry {
  const around = o.around ?? 24;
  const between = o.between ?? 3;
  const n = o.power ?? 2.4;
  const rows: Slice[] = [];
  const at = (i: number): Slice => slices[clamp(i, 0, slices.length - 1)]!;
  const spline = (a: number, b: number, c: number, d: number, t: number): number =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < slices.length - 1; i++) {
    for (let k = 0; k < between; k++) {
      const t = k / between;
      const f = (g: (s: Slice) => number): number => spline(g(at(i - 1)), g(at(i)), g(at(i + 1)), g(at(i + 2)), t);
      rows.push({ y: lerp(at(i).y, at(i + 1).y, t), rx: Math.max(0.001, f((s) => s.rx)), rz: Math.max(0.001, f((s) => s.rz)), z: f((s) => s.z ?? 0), x: f((s) => s.x ?? 0) });
    }
  }
  rows.push(at(slices.length - 1));

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const w = around + 1;
  rows.forEach((r, j) => {
    for (let i = 0; i <= around; i++) {
      const [x, z] = superPoint((i / around) * TAU, r.rx, r.rz, n);
      pos.push(x + (r.x ?? 0), r.y, z + (r.z ?? 0));
      uv.push(i / around, j / (rows.length - 1));
    }
  });
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < around; i++) {
      const a = j * w + i;
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  for (const top of [false, true]) {
    const r = top ? rows[rows.length - 1]! : rows[0]!;
    const c = pos.length / 3;
    pos.push(r.x ?? 0, r.y, r.z ?? 0);
    uv.push(0.5, top ? 1 : 0);
    const row = top ? (rows.length - 1) * w : 0;
    for (let i = 0; i < around; i++) idx.push(...(top ? [row + i, c, row + i + 1] : [row + i, row + i + 1, c]));
  }
  return finish(pos, uv, idx, w, rows.length);
}

function raw(pos: number[], uv: number[], idx: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Builds the geometry and welds the normals along the seam of the grid. */
function finish(pos: number[], uv: number[], idx: number[], w: number, h: number): BufferGeometry {
  const g = raw(pos, uv, idx);
  const nor = g.getAttribute('normal');
  for (let j = 0; j < h; j++) {
    const a = j * w;
    const b = a + w - 1;
    const x = nor.getX(a) + nor.getX(b);
    const y = nor.getY(a) + nor.getY(b);
    const z = nor.getZ(a) + nor.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nor.setXYZ(a, x / l, y / l, z / l);
    nor.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

// Head ------------------------------------------------------------------------

/** Half sizes of the head and how square it is. */
export const HEAD = { a: 0.318, b: 0.315, c: 0.305, n: 2.45 } as const;

/** Narrower towards the chin, a touch fuller at the cheeks. */
const jaw = (y: number): number => 1 - 0.17 * smooth(clamp((-y - 0.02) / 0.3)) + 0.02 * smooth(clamp((y + 0.2) / 0.2));

export interface HeadSpot {
  /** Position on the skin, from the centre of the head. */
  x: number;
  y: number;
  z: number;
  /** Turn from the nose: 0 front, PI back. Positive is the character's left. */
  turn: number;
}

function headSpot(dx: number, dy: number, dz: number): HeadSpot {
  const { a, b, c, n } = HEAD;
  const r = Math.pow(Math.pow(Math.abs(dx) / a, n) + Math.pow(Math.abs(dy) / b, n) + Math.pow(Math.abs(dz) / c, n), -1 / n);
  const y = dy * r;
  const j = jaw(y);
  return { x: dx * r * j, y, z: dz * r * lerp(1, j, 0.6), turn: Math.atan2(dx, dz) };
}

/** Depth of the face at a point, so features sit flush on the skin. */
export function faceZ(x: number, y: number): number {
  const { a, b, c, n } = HEAD;
  const j = jaw(y);
  const k = 1 - Math.pow(Math.abs(x / j) / a, n) - Math.pow(Math.abs(y) / b, n);
  return c * Math.pow(Math.max(0, k), 1 / n) * lerp(1, j, 0.6);
}

/** The bare head. */
export function headShell(seg = 44): BufferGeometry {
  const rows = Math.round(seg * 0.68);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const w = seg + 1;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= seg; i++) {
      // The seam goes down the back of the head.
      const s = spotAt((i / seg) * TAU + Math.PI, (j / rows) * Math.PI);
      pos.push(s.x, s.y, s.z);
      uv.push(i / seg, 1 - j / rows);
    }
  }
  gridIndex(idx, rows, seg, true, true);
  return finish(pos, uv, idx, w, rows + 1);
}

const spotAt = (turn: number, th: number): HeadSpot => headSpot(Math.sin(th) * Math.sin(turn), Math.cos(th), Math.sin(th) * Math.cos(turn));

function gridIndex(idx: number[], rows: number, cols: number, northPole: boolean, southPole: boolean): void {
  const w = cols + 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * w + i;
      if (j > 0 || !northPole) idx.push(a, a + w, a + 1);
      if (j < rows - 1 || !southPole) idx.push(a + 1, a + w, a + w + 1);
    }
}

/** Angle from the crown at which the skin reaches a given height, on one side of the head. */
function crownAngle(turn: number, y: number): number {
  let a = 0;
  let b = Math.PI;
  for (let i = 0; i < 22; i++) {
    const m = (a + b) / 2;
    if (spotAt(turn, m).y > y) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** Quarter round: how a moulded edge climbs from the skin to its full height. */
const bead = (d: number, w: number): number => {
  const k = 1 - clamp(d / w);
  return Math.sqrt(1 - k * k);
};

export interface Moulding {
  /** Height of the upper outline for each turn of the head; none means it covers the crown. */
  top?: (turn: number) => number;
  bottom: (turn: number) => number;
  /** Half width around the face, in turns; none means it goes all the way round. */
  half?: number;
  /** Metres above the skin. */
  lift: (s: HeadSpot) => number;
  /** Width of the rounded rim. */
  rim?: number;
  /** 1 fine, less for characters far away. */
  detail?: number;
}

/**
 * Hair, beards, bands and caps: pieces moulded over the head whose rows follow
 * their own outline, so every edge is a clean curve tucked under the skin.
 */
export function mould(m: Moulding): BufferGeometry {
  const detail = m.detail ?? 1;
  const rim = m.rim ?? 0.026;
  const turns = columns(m.half ?? Math.PI, detail);
  const inner = Math.max(4, Math.round((m.top ? 7 : 13) * detail));
  const edge = [1, 0.64, 0.34, 0.12, 0];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let rows = 0;
  const grid: HeadSpot[][] = turns.map((turn) => {
    const end = crownAngle(turn, m.bottom(turn));
    const start = m.top ? Math.min(end, crownAngle(turn, m.top(turn))) : 0;
    // Rows bunch up at the rims, where the surface turns.
    const span = end - start;
    const r = Math.min(rim / 0.31, span * (m.top ? 0.45 : 0.6));
    const from = m.top ? start + r : 0;
    const ths: number[] = [];
    if (m.top) for (let i = edge.length - 1; i > 0; i--) ths.push(start + r * edge[i]!);
    for (let i = 0; i <= inner; i++) ths.push(lerp(from, end - r, i / inner));
    for (let i = 1; i < edge.length; i++) ths.push(end - r * edge[i]!);
    rows = ths.length - 1;
    return ths.map((th) => {
      const s = spotAt(turn, th);
      const d = Math.min(end - th, m.top ? th - start : 9) * 0.31;
      const side = m.half ? (m.half - Math.abs(turn)) * 0.3 : 9;
      const rise = Math.min(bead(d, Math.min(rim, r * 0.31)), bead(side, rim));
      const k = 1 + (rise <= 0.001 ? -0.008 : m.lift(s) * rise) / (Math.hypot(s.x, s.y, s.z) || 1);
      return { ...s, x: s.x * k, y: s.y * k, z: s.z * k };
    });
  });
  const cols = turns.length - 1;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const v = grid[i]![j]!;
      pos.push(v.x, v.y, v.z);
      uv.push(i / cols, 1 - j / rows);
    }
  gridIndex(idx, rows, cols, !m.top, false);
  return m.half ? raw(pos, uv, idx) : finish(pos, uv, idx, cols + 1, rows + 1);
}

/** Turns of the head to sample: closer together at the temples, where outlines bend most. */
function columns(half: number, detail: number): number[] {
  const side: number[] = [0];
  const step = (t: number): number => (t > 0.82 && t < 1.38 ? 0.045 : t < 2.7 ? 0.1 : 0.15) / detail;
  for (let t = step(0); t < half - 0.02; t += step(t)) side.push(t);
  side.push(half);
  return [...side.slice(1).reverse().map((t) => -t), ...side];
}

// Hair --------------------------------------------------------------------------

export type HairStyle = 'corto' | 'jopo' | 'raya' | 'rulos' | 'largo' | 'cresta' | 'rodete' | 'rapado' | 'pelado' | 'gorra';
export type BeardStyle = 'barba' | 'chiva' | 'bigote' | 'sombra';

const bump = (v: number, at: number, width: number): number => Math.exp(-Math.pow((v - at) / width, 2));
const rise = (v: number, from: number, to: number): number => smooth(clamp((v - from) / (to - from)));

/** Height of the hairline for each turn of the head: forehead, temple, sideburn, nape. */
function hairline(turn: number, front = 0.168, side = -0.012, back = -0.165): number {
  const t = Math.abs(turn);
  const temple = front - 0.02;
  if (t < 0.94) return lerp(front, temple, smooth(t / 0.94));
  if (t < 1.16) return lerp(temple, side, smooth((t - 0.94) / 0.22));
  // Leaves the ear free.
  if (t < 1.95) return side + 0.075 * bump(t, 1.56, 0.17);
  return lerp(side, back, smooth((t - 1.95) / 0.55));
}

/** Where the band of a headband runs. */
const bandLine = (turn: number): number => 0.184 + 0.018 * Math.cos(turn);

/** Outline and thickness of each haircut. */
export function hairMould(style: HairStyle, band = false): Moulding | null {
  const cut = (lift: (s: HeadSpot) => number, line: (t: number) => number = hairline): Moulding => {
    if (!band) return { bottom: line, lift };
    // A band presses the hair under it.
    return { bottom: line, lift: (s) => lerp(lift(s), Math.min(lift(s), PRESSED), rise(0.066 - Math.abs(s.y - bandLine(s.turn)), 0, 0.028)) };
  };
  switch (style) {
    case 'pelado':
      return null;
    case 'rapado':
      return cut(() => 0.011, (t) => hairline(t, 0.178));
    case 'corto':
      return cut((s) => 0.034 + 0.02 * rise(s.y, 0.1, 0.3) + 0.012 * rise(s.z, 0, 0.2));
    case 'jopo':
      return cut((s) => 0.028 + (0.085 * rise(s.z, -0.14, 0.17) + 0.016) * rise(s.y, 0.12, 0.27) - 0.012 * bump(s.x, 0.09, 0.03) * rise(s.y, 0.2, 0.3), (t) => hairline(t, 0.174));
    case 'raya':
      return cut((s) => 0.03 + rise(s.y, 0.1, 0.27) * (0.018 + 0.05 * rise(s.x, -0.15, 0.08) - 0.024 * bump(s.x, -0.13, 0.028)), (t) => hairline(t, 0.162));
    case 'rulos':
      // Soft moulded waves, never loose balls.
      return cut((s) => 0.07 + 0.034 * rise(s.y, 0, 0.28) + 0.01 * Math.sin(s.turn * 6 + s.y * 18) * Math.cos(s.y * 24 - s.turn * 2) * rise(0.31 - Math.abs(s.y), 0.005, 0.09), (t) => hairline(t, 0.17, -0.03));
    case 'largo':
      return cut(
        (s) => 0.042 + 0.018 * rise(s.y, 0.1, 0.3) + 0.03 * rise(-s.y, -0.05, 0.25) * rise(Math.abs(s.turn), 1.3, 2.2),
        (t) => hairline(t, 0.165, -0.13, -0.262) - 0.075 * bump(Math.abs(t), 1.56, 0.17),
      );
    case 'cresta':
      return cut((s) => 0.009 + 0.092 * bump(s.x, 0, 0.062) * rise(s.y, -0.02, 0.2), (t) => hairline(t, 0.178));
    case 'rodete':
      return cut((s) => 0.026 + 0.012 * rise(s.y, 0.1, 0.3), (t) => hairline(t, 0.172));
    case 'gorra':
      return cut(() => 0.016);
  }
}

/** Thickness of the hair squeezed under a headband. */
const PRESSED = 0.03;

/** Smooth band around the head, over whatever hair there is. */
export function bandMould(style: HairStyle): Moulding {
  const lift = (style === 'pelado' || style === 'rapado' || style === 'cresta' ? 0.012 : PRESSED) + 0.013;
  return { top: (t) => bandLine(t) + 0.031, bottom: (t) => bandLine(t) - 0.031, lift: () => lift, rim: 0.012 };
}

export const CAP: Moulding = {
  bottom: (t) => 0.128 + 0.022 * Math.cos(t),
  lift: (s) => 0.034 + 0.02 * rise(s.y, 0.16, 0.3),
  rim: 0.018,
};

/** Facial hair pieces, always leaving the mouth free. */
export function beardMoulds(style: BeardStyle): Moulding[] {
  const tash = (half: number, thick: number): Moulding => ({
    half,
    top: (t) => -0.088 - 0.03 * Math.pow(Math.abs(t) / half, 2),
    bottom: (t) => -0.114 - 0.034 * Math.pow(Math.abs(t) / half, 2.4),
    lift: () => thick,
    rim: 0.012,
  });
  switch (style) {
    case 'sombra':
      return [];
    case 'bigote':
      return [tash(0.4, 0.026)];
    case 'chiva':
      return [tash(0.34, 0.018), { half: 0.4, top: (t) => -0.216 + 0.02 * Math.pow(Math.abs(t) / 0.4, 2), bottom: (t) => -0.309 + 0.02 * Math.pow(Math.abs(t) / 0.4, 2), lift: () => 0.026, rim: 0.02 }];
    case 'barba':
      return [
        tash(0.52, 0.02),
        {
          half: 1.3,
          // Under the lips, up past the corners of the mouth and into the sideburns.
          top: (t) => {
            const a = Math.abs(t);
            return a < 0.62 ? lerp(-0.218, -0.1, smooth(clamp((a - 0.24) / 0.38))) : lerp(-0.1, 0.055, smooth((a - 0.62) / 0.68));
          },
          bottom: (t) => lerp(-0.311, -0.05, Math.pow(Math.abs(t) / 1.3, 3)),
          lift: () => 0.024,
          rim: 0.02,
        },
      ];
  }
}

/** Shade of a shaved beard on the skin, 0..1, with no edges at all. */
export function stubble(x: number, y: number, z: number): number {
  const t = Math.abs(Math.atan2(x, z));
  const top = lerp(-0.11, 0.03, smooth(clamp((t - 0.35) / 0.8)));
  const mouth = rise(Math.hypot(x / 0.09, (y + 0.16) / 0.052), 0.9, 1.5);
  return rise(top - y, -0.02, 0.035) * rise(1.42 - t, 0, 0.3) * mouth;
}
