import { Color, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type Texture } from 'three';
import type { V3 } from '../core/math';
import type { BallDesign } from '../game/data/shop';
import { BALL_R } from '../physics/constants';
import { canvas, toTexture } from './textures';

const PHI = (1 + Math.sqrt(5)) / 2;
/** Twelve icosahedron directions: the pentagons of a classic ball. */
const SPOTS = [
  [0, 1, PHI],
  [0, -1, PHI],
  [0, 1, -PHI],
  [0, -1, -PHI],
  [1, PHI, 0],
  [-1, PHI, 0],
  [1, -PHI, 0],
  [-1, -PHI, 0],
  [PHI, 0, 1],
  [-PHI, 0, 1],
  [PHI, 0, -1],
  [-PHI, 0, -1],
].map(([x, y, z]) => new Vector3(x, y, z).normalize());

/** Paints the ball per pixel in sphere space, so there is no distortion at the poles. */
function ballTexture(d: BallDesign): Texture {
  // Big enough for the close-up of the strike.
  const W = 1024;
  const H = 512;
  const { el, ctx } = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const base = new Color(d.base).convertLinearToSRGB();
  const mark = new Color(d.mark).convertLinearToSRGB();
  const extra = new Color(d.extra).convertLinearToSRGB();
  const n = new Vector3();
  const c = new Color();
  for (let y = 0; y < H; y++) {
    const th = ((y + 0.5) / H) * Math.PI;
    for (let x = 0; x < W; x++) {
      const ph = ((x + 0.5) / W) * Math.PI * 2;
      n.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
      let first = -1;
      let second = -1;
      for (const s of SPOTS) {
        const k = n.dot(s);
        if (k > first) {
          second = first;
          first = k;
        } else if (k > second) second = k;
      }
      c.copy(base);
      if (d.style === 'classic') {
        if (first > 0.935) c.copy(mark);
        else if (first - second < 0.02 && first < 0.935) c.lerp(mark, 0.35);
      } else if (d.style === 'star') {
        if (first > 0.95) c.copy(mark);
        else if (first > 0.9) c.copy(extra);
      } else if (d.style === 'swirl') {
        const a = Math.sin(ph * 3 + Math.cos(th) * 5);
        if (a > 0.55) c.copy(mark);
        else if (a < -0.75) c.copy(extra);
      } else if (d.style === 'beach') {
        const k = Math.floor((ph / (Math.PI * 2)) * 6);
        if (k % 2 === 0) c.copy(k % 4 === 0 ? mark : extra);
        if (th < 0.3 || th > Math.PI - 0.3) c.copy(base);
      } else if (d.style === 'patches') {
        if (first > 0.93) c.copy(mark);
        else if (first - second < 0.05) c.copy(extra);
      }
      const i = (y * W + x) * 4;
      img.data[i] = c.r * 255;
      img.data[i + 1] = c.g * 255;
      img.data[i + 2] = c.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(el, false, 8);
}

const axis = new Vector3();
const dq = new Quaternion();

export class BallMesh {
  readonly mesh: Mesh<SphereGeometry, MeshStandardMaterial>;

  constructor() {
    this.mesh = new Mesh(new SphereGeometry(BALL_R, 32, 24), new MeshStandardMaterial({ roughness: 0.32, envMapIntensity: 0.9 }));
    this.mesh.castShadow = true;
  }

  setDesign(d: BallDesign): void {
    this.mesh.material.map?.dispose();
    this.mesh.material.map = ballTexture(d);
    this.mesh.material.needsUpdate = true;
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
