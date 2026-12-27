import { BufferAttribute, BufferGeometry, Color } from 'three';

/** One flat face: four corners, counter-clockwise from outside. */
export interface Quad {
  p: [number, number, number][];
  n: [number, number, number];
  color: string;
  /** Texture coordinates of the corners. Without them the face is plain colour. */
  uv?: [number, number][];
}

type T3 = [number, number, number];

/** The six faces of a box given by two opposite corners. Order: right, left, top, bottom, front, back. */
export function boxQuads(a: T3, b: T3, color: string): Quad[] {
  const [x0, y0, z0] = a;
  const [x1, y1, z1] = b;
  const q = (n: T3, ...p: T3[]): Quad => ({ p, n, color });
  return [
    q([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]),
    q([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]),
    q([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]),
    q([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]),
    q([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    q([0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]),
  ];
}

/** A box by its centre and size. */
export const block = (cx: number, cy: number, cz: number, w: number, h: number, d: number, color: string): Quad[] =>
  boxQuads([cx - w / 2, cy - h / 2, cz - d / 2], [cx + w / 2, cy + h / 2, cz + d / 2], color);

/** Cells per side of the grid, and where its zero is: from -10 to 21 on every axis. */
const SIDE = 32;
const ZERO = 10;

/** Cells of colour on a grid. Whatever shares a grid can never poke through its neighbour. */
export class Voxels {
  /** Number of the colour of each cell; 0 is air. */
  private readonly cells = new Uint8Array(SIDE ** 3);
  private readonly colors: string[] = [''];
  private readonly lo: T3 = [99, 99, 99];
  private readonly hi: T3 = [-99, -99, -99];

  private at(x: number, y: number, z: number): number {
    const [i, j, k] = [x + ZERO, y + ZERO, z + ZERO];
    return i < 0 || j < 0 || k < 0 || i >= SIDE || j >= SIDE || k >= SIDE ? -1 : (i * SIDE + j) * SIDE + k;
  }

  private ink(color: string): number {
    const i = this.colors.indexOf(color);
    return i > 0 ? i : this.colors.push(color) - 1;
  }

  private put(x: number, y: number, z: number, ink: number): void {
    const i = this.at(x, y, z);
    if (i < 0) throw new RangeError(`Celda fuera de la grilla: ${x}, ${y}, ${z}`);
    this.cells[i] = ink;
    const { lo, hi } = this;
    if (x < lo[0]) lo[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (x > hi[0]) hi[0] = x;
    if (y > hi[1]) hi[1] = y;
    if (z > hi[2]) hi[2] = z;
  }

  set(x: number, y: number, z: number, color: string): void {
    this.put(x, y, z, this.ink(color));
  }

  /** Fills a block of cells, both corners included. */
  fill(a: T3, b: T3, color: string): void {
    const ink = this.ink(color);
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) this.put(x, y, z, ink);
  }

  /** Only the faces that can be seen, joined into the largest rectangles of one colour. */
  quads(unit: number, origin: T3): Quad[] {
    const out: Quad[] = [];
    const { lo, hi, cells } = this;
    const c: T3 = [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const nu = hi[u]! - lo[u]! + 1;
      const nv = hi[v]! - lo[v]! + 1;
      const mask = new Uint8Array(nu * nv);
      for (const side of [1, -1])
        for (let s = lo[axis]!; s <= hi[axis]!; s++) {
          for (let j = 0; j < nv; j++)
            for (let i = 0; i < nu; i++) {
              c[axis] = s;
              c[u] = lo[u]! + i;
              c[v] = lo[v]! + j;
              const here = cells[this.at(c[0], c[1], c[2])]!;
              c[axis] = s + side;
              const next = this.at(c[0], c[1], c[2]);
              mask[j * nu + i] = here && (next < 0 || !cells[next]) ? here : 0;
            }
          for (let j = 0; j < nv; j++)
            for (let i = 0; i < nu; ) {
              const ink = mask[j * nu + i];
              if (!ink) {
                i++;
                continue;
              }
              let w = 1;
              while (i + w < nu && mask[j * nu + i + w] === ink) w++;
              let h = 1;
              grow: while (j + h < nv) {
                for (let k = 0; k < w; k++) if (mask[(j + h) * nu + i + k] !== ink) break grow;
                h++;
              }
              for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[(j + y) * nu + i + x] = 0;
              const at = (du: number, dv: number): T3 => {
                const p: T3 = [0, 0, 0];
                p[axis] = origin[axis]! + (s + (side > 0 ? 1 : 0)) * unit;
                p[u] = origin[u]! + (lo[u]! + i + du) * unit;
                p[v] = origin[v]! + (lo[v]! + j + dv) * unit;
                return p;
              };
              const n: T3 = [0, 0, 0];
              n[axis] = side;
              const p = [at(0, 0), at(w, 0), at(w, h), at(0, h)];
              if (side < 0) p.reverse();
              out.push({ p, n, color: this.colors[ink]! });
              i += w;
            }
        }
    }
    return out;
  }
}

export const shade = (hex: string, k: number): string => `#${new Color(hex).multiplyScalar(k).getHexString()}`;
export const blend = (a: string, b: string, k: number): string => `#${new Color(a).lerp(new Color(b), k).getHexString()}`;

/** Plain coloured geometry: positions, face normals and vertex colours. */
export function quadsGeometry(quads: readonly Quad[]): BufferGeometry {
  const pos: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new Color();
  for (const q of quads) {
    const first = pos.length / 3;
    c.set(q.color);
    for (const p of q.p) {
      pos.push(...p);
      normal.push(...q.n);
      color.push(c.r, c.g, c.b);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  return g;
}
