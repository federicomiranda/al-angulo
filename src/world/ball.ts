import { Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { V3 } from '../core/math';
import type { BallDesign } from '../game/data/shop';
import { BALL_R } from '../physics/constants';
import { ballTexture } from './ballSkin';

const axis = new Vector3();
const dq = new Quaternion();

/** The only round thing in a world of cubes: smooth, so the eye can follow its spin. */
export class BallMesh {
  readonly mesh = new Mesh(new SphereGeometry(1, 48, 32), new MeshStandardMaterial({ roughness: 0.42 }));

  constructor() {
    this.mesh.scale.setScalar(BALL_R);
    this.mesh.castShadow = true;
  }

  setDesign(d: BallDesign): void {
    dress(this.mesh.material, d);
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

/** Leather for a white ball, metal for the golden one. */
export function dress(m: MeshStandardMaterial, d: BallDesign): void {
  m.map = ballTexture(d);
  m.metalness = d.shiny ? 0.55 : 0;
  m.roughness = d.shiny ? 0.26 : 0.42;
  m.envMapIntensity = d.shiny ? 1.7 : 0.95;
  m.needsUpdate = true;
}
