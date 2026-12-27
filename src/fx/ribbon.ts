import type { V3 } from '../core/math';

/** Writes point `i` of a ribbon: its two edges, `w` to each side of `p`, and their colour. */
export function edges(pos: Float32Array, col: Float32Array, i: number, p: V3, side: V3, w: number, r: number, g: number, b: number, a: number): void {
  for (let s = 0; s < 2; s++) {
    const m = s ? -w : w;
    const k = i * 6 + s * 3;
    pos[k] = p.x + side.x * m;
    pos[k + 1] = p.y + side.y * m;
    pos[k + 2] = p.z + side.z * m;
    const c = i * 8 + s * 4;
    col[c] = r;
    col[c + 1] = g;
    col[c + 2] = b;
    col[c + 3] = a;
  }
}
