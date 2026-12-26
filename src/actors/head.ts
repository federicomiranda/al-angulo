import { Voxels, blend, shade, type Quad } from '../core/voxel';

export type HairStyle = 'corto' | 'jopo' | 'raya' | 'rulos' | 'largo' | 'cresta' | 'rodete' | 'rapado' | 'pelado' | 'gorra';
export type BeardStyle = 'barba' | 'sombra' | 'chiva' | 'bigote';

/** Side of a cell in metres. */
export const CELL = 0.05;
/** Cells of a bare head: across, up and deep. Hair, beard and cap live one cell further out. */
const W = 12;
const H = 11;
const D = 11;
/** The face looks at +z from this plane, measured from the middle of the head. */
export const FACE_Z = (D / 2) * CELL;

export interface HeadSpec {
  skin: string;
  hair: string;
  style: HairStyle;
  beard: BeardStyle | null;
  headband: string | null;
  /** Colour of cap and hair tie. */
  trim: string;
}

/** Rows of the face, from the chin up. The fringe never goes under this one. */
const FRINGE = 8;

/**
 * A whole head on one grid: skin, ears, nose, hair, beard, band or cap. Every
 * cell holds a single thing, so nothing can cut through anything else.
 */
export function headQuads(o: HeadSpec, centre: number): Quad[] {
  const v = new Voxels();
  const { skin, hair, style } = o;
  const last = { x: W - 1, y: H - 1, z: D - 1 };
  v.fill([0, 0, 0], [last.x, last.y, last.z], skin);

  // Colour on the skin itself.
  const blush = blend(skin, '#f0685a', 0.34);
  for (const x of [1, last.x - 1]) v.set(x, 3, last.z, blush);
  if (o.beard === 'sombra') {
    const stubble = blend(skin, hair, 0.24);
    for (let y = 0; y <= 3; y++)
      for (let x = 0; x < W; x++)
        for (let z = 6; z < D; z++) {
          const edge = x === 0 || x === last.x || z === last.z || y === 0;
          const mouth = z === last.z && x > 3 && x < 8 && y === 2;
          const high = y === 3 && (z === last.z ? x > 0 && x < last.x : z > 7);
          if (edge && !mouth && !high) v.set(x, y, z, stubble);
        }
  }
  const close = blend(skin, hair, 0.62);
  if (style === 'rapado' || style === 'cresta') {
    for (let x = 0; x < W; x++)
      for (let z = 0; z < D; z++)
        for (let y = 3; y < H; y++) {
          const back = z <= 5 ? y >= 4 : y >= (z === last.z ? 9 : 7);
          if (back) v.set(x, y, z, close);
        }
  }

  // Hair as a shell around the skull: lower at the back, open over the face.
  const shell = (color: string, rows: { front: (x: number) => number; side: (z: number) => number; back: number }): void => {
    v.fill([-1, H, -1], [W, H, D], color);
    for (let y = -3; y < H; y++) {
      for (let x = -1; x <= W; x++) {
        if (y >= rows.back) v.set(x, y, -1, color);
        if (y >= rows.front(x)) v.set(x, y, D, color);
      }
      for (let z = 0; z < D; z++) if (y >= rows.side(z)) for (const x of [-1, W]) v.set(x, y, z, color);
    }
  };
  const sideburn = (z: number): number => (z <= 4 ? 3 : z <= 6 ? 5 : z <= 8 ? 8 : 9);
  const banded = !!o.headband && style !== 'gorra';
  const light = shade(hair, 1.22);
  switch (style) {
    case 'corto':
      shell(hair, { front: () => 9, side: sideburn, back: 2 });
      break;
    case 'jopo':
      // A quiff that stands up over the forehead.
      shell(hair, { front: () => 10, side: sideburn, back: 2 });
      v.fill([1, H + 1, 6], [W - 2, H + 1, D], hair);
      v.fill([2, H + 2, 8], [W - 3, H + 2, D], light);
      break;
    case 'raya':
      shell(hair, { front: (x) => (x > 7 ? 10 : x > 2 ? 9 : FRINGE), side: sideburn, back: 2 });
      v.fill([-1, H + 1, 1], [7, H + 1, D - 1], hair);
      break;
    case 'rulos':
      shell(hair, { front: () => 9, side: (z) => (z <= 7 ? 5 : 8), back: 3 });
      // Curls: a loose chequerboard of cells on top of the shell.
      for (let x = -1; x <= W; x++) for (let z = -1; z <= D; z++) if ((((x + 9) >> 1) + ((z + 9) >> 1)) % 2 === 0) v.set(x, H + 1, z, hair);
      for (let y = 6; y < H; y += 1)
        for (let z = 0; z < 8; z++) if ((((y + 2) >> 1) + ((z + 8) >> 1)) % 2 === 0) for (const x of [-2, W + 1]) v.set(x, y, z, hair);
      break;
    case 'largo':
      shell(hair, { front: (x) => (x < 1 || x > W - 2 ? 7 : 9), side: (z) => (z <= 6 ? 1 : z <= 8 ? 6 : 8), back: -2 });
      break;
    case 'cresta':
      v.fill([5, H, 0], [6, H + 1, last.z], hair);
      v.fill([5, H + 2, 3], [6, H + 2, last.z], light);
      v.fill([5, 5, -1], [6, H + 1, -1], hair);
      break;
    case 'rodete':
      shell(hair, { front: () => 10, side: sideburn, back: 2 });
      v.fill([4, H + 1, 0], [7, H + 1, 3], o.trim);
      v.fill([3, H + 2, -1], [8, H + 4, 4], hair);
      break;
    case 'gorra': {
      shell(o.trim, { front: () => FRINGE, side: () => FRINGE, back: FRINGE });
      const brim = shade(o.trim, 0.8);
      v.fill([1, FRINGE, D + 1], [W - 2, FRINGE, D + 4], brim);
      // What the cap leaves out: a little hair around the neck.
      for (let x = -1; x <= W; x++) for (let y = 4; y < FRINGE; y++) v.set(x, y, -1, hair);
      for (let z = 0; z <= 3; z++) for (let y = 5; y < FRINGE; y++) for (const x of [-1, W]) v.set(x, y, z, hair);
      break;
    }
    case 'rapado':
    case 'pelado':
      break;
  }

  if (o.beard === 'barba') {
    const c = shade(hair, 0.94);
    v.fill([0, -1, 5], [last.x, -1, D], c);
    for (let y = 0; y <= 3; y++) {
      for (let x = -1; x <= W; x++) {
        const mouth = y === 2 && x > 3 && x < 8;
        const cheek = y === 3 && x > 0 && x < last.x && !(x > 2 && x < 9);
        if (!mouth && !cheek) v.set(x, y, D, c);
      }
      for (let z = 6; z < D; z++) for (const x of [-1, W]) v.set(x, y, z, c);
    }
  } else if (o.beard === 'chiva') {
    v.fill([4, -1, D], [7, 0, D], hair);
  } else if (o.beard === 'bigote') {
    v.fill([3, 3, D], [8, 3, D], hair);
  }

  if (banded) {
    for (let x = -1; x <= W; x++) for (const z of [-1, D]) v.set(x, FRINGE, z, o.headband!);
    for (let z = 0; z < D; z++) for (const x of [-1, W]) v.set(x, FRINGE, z, o.headband!);
  }

  // Ears and nose go last: hair makes room for them.
  const ear = shade(skin, 0.93);
  for (const x of [-1, W]) v.fill([x, 4, 5], [x, 5, 6], ear);
  v.fill([5, 4, D], [6, 4, D], shade(skin, 0.94));
  return v.quads(CELL, [(-W / 2) * CELL, centre - (H / 2) * CELL, (-D / 2) * CELL]);
}
