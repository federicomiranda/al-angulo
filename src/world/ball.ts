import { BufferGeometry, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { V3 } from '../core/math';
import { Voxels, blend, quadsGeometry } from '../core/voxel';
import type { BallDesign } from '../game/data/shop';
import { BALL_R } from '../physics/constants';

/** Cells across the ball. Even, so every side ends in the same flat square. */
const CELLS = 12;
const HALF = CELLS / 2;

/** Centres of the dark panels: the six sides and the eight corners. */
const SIDES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
].map(([x, y, z]) => new Vector3(x, y, z));
const CORNERS = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3(x, y, z).normalize())));

function panelColor(d: BallDesign, n: Vector3): string {
  const side = Math.max(...SIDES.map((s) => s.dot(n)));
  const corner = Math.max(...CORNERS.map((s) => s.dot(n)));
  const turn = (Math.atan2(n.z, n.x) / (Math.PI * 2) + 1) % 1;
  switch (d.style) {
    case 'classic':
      return side > 0.93 || corner > 0.965 ? d.mark : d.base;
    case 'star':
      return side > 0.95 ? d.mark : side > 0.87 ? d.extra : corner > 0.975 ? d.mark : d.base;
    case 'swirl': {
      const k = (turn + n.y * 0.22 + 1) % (1 / 3);
      return k < 0.09 ? d.mark : k > 0.17 && k < 0.23 ? d.extra : d.base;
    }
    case 'beach': {
      if (Math.abs(n.y) > 0.93) return d.base;
      const k = Math.floor(turn * 6);
      return k % 2 ? d.base : k % 4 ? d.extra : d.mark;
    }
    case 'patches':
      return side > 0.93 ? d.mark : corner > 0.95 ? d.extra : d.base;
  }
}

/** A ball of cubes with radius 1. */
export function ballGeometry(d: BallDesign): BufferGeometry {
  const v = new Voxels();
  const n = new Vector3();
  for (let x = 0; x < CELLS; x++)
    for (let y = 0; y < CELLS; y++)
      for (let z = 0; z < CELLS; z++) {
        n.set(x - HALF + 0.5, y - HALF + 0.5, z - HALF + 0.5);
        const r = n.length();
        // The core is never seen: a single colour lets its faces vanish.
        if (r > HALF + 0.08) continue;
        const color = panelColor(d, n.normalize());
        // A faint two-tone grain, so the cubes read up close.
        v.set(x, y, z, (x + y + z) % 2 ? color : blend(color, '#6f7f8c', 0.07));
      }
  const g = quadsGeometry(v.quads(1 / HALF, [-1, -1, -1]));
  // Normals lean towards the round ball: soft light over square steps.
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const face = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    face.set(nor.getX(i), nor.getY(i), nor.getZ(i)).lerp(n, 0.45).normalize();
    nor.setXYZ(i, face.x, face.y, face.z);
  }
  return g;
}

const axis = new Vector3();
const dq = new Quaternion();

export class BallMesh {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;

  constructor() {
    this.mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.9 }));
    this.mesh.scale.setScalar(BALL_R);
    this.mesh.castShadow = true;
  }

  setDesign(d: BallDesign): void {
    this.mesh.geometry.dispose();
    this.mesh.geometry = ballGeometry(d);
  }

  /** Spins the mesh with the simulated angular velocity. */
  update(p: V3, w: V3, dt: number): void {
    this.mesh.position.set(p.x, p.y, p.z);
    const s = Math.hypot(w.x, w.y, w.z);
    if (s < 1e-4 || dt <= 0) return;
    // Visual spin is capped: a real 70 rad/s only looks like flicker.
    const k = Math.min(s, 26) / s;
    axis.set(w.x / s, w.y / s, w.z / s);
    dq.setFromAxisAngle(axis, s * k * dt);
    this.mesh.quaternion.premultiply(dq).normalize();
  }
}
