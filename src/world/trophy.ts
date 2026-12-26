import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { Voxels, quadsGeometry } from '../core/voxel';

const CELL = 0.036;
const GOLD = '#f7bd2b';
const PALE = '#ffdc6e';
const DEEP = '#d18f16';
const WOOD = '#6a3b26';

/** Half width of every layer of the cup, in cells, from the foot up. */
const LAYERS: readonly (readonly [number, string])[] = [
  [5, WOOD],
  [5, WOOD],
  [5, WOOD],
  [4, DEEP],
  [2, DEEP],
  [1, GOLD],
  [1, GOLD],
  [2, DEEP],
  [3, GOLD],
  [4, GOLD],
  [5, GOLD],
  [5, GOLD],
  [5, GOLD],
  [5, GOLD],
  [6, PALE],
];

/** Two-handled cup made of gold cubes. The origin sits under the plinth. */
export class Trophy {
  readonly group = new Group();
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;

  constructor() {
    const v = new Voxels();
    LAYERS.forEach(([r, color], y) => {
      for (let x = -r; x <= r; x++)
        for (let z = -r; z <= r; z++) {
          // Square layers with the corners bitten off.
          if (r > 2 && Math.abs(x) + Math.abs(z) > r * 2 - (r > 4 ? 2 : 1)) continue;
          // Hollow at the top, so it reads as a cup from above.
          if (y >= 13 && Math.max(Math.abs(x), Math.abs(z)) < r - 1) continue;
          v.set(x, y, z, color);
        }
    });
    v.fill([-1, 1, 5], [1, 1, 5], PALE);
    // A star on the belly and two square handles.
    v.fill([-1, 11, 5], [1, 11, 5], PALE);
    v.fill([0, 10, 5], [0, 12, 5], PALE);
    for (const s of [-1, 1]) {
      const arm = (x0: number, x1: number, y0: number, y1: number): void =>
        v.fill([Math.min(s * x0, s * x1), y0, 0], [Math.max(s * x0, s * x1), y1, 0], DEEP);
      arm(6, 7, 12, 12);
      arm(8, 8, 9, 12);
      arm(5, 7, 9, 9);
    }
    this.mesh = new Mesh(
      quadsGeometry(v.quads(CELL, [-CELL / 2, 0, -CELL / 2])),
      new MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.35, envMapIntensity: 1.5, emissive: '#6b4300', emissiveIntensity: 0.25 }),
    );
    this.mesh.castShadow = true;
    this.group.add(this.mesh);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
