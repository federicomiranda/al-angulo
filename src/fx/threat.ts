import { BoxGeometry, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D } from 'three';
import { TAU, clamp } from '../core/math';

interface Ground {
  x: number;
  z: number;
}

const flat = (color: string, opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false });

/** A ring of little blocks lying on the grass. */
export class BoxRing {
  readonly mesh: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly o = new Object3D();
  constructor(
    color: string,
    private readonly n = 14,
    opacity = 0.95,
  ) {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 0.03, 1), flat(color, opacity), n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }

  place(x: number, z: number, radius: number, turn = 0, thick = 0.12): void {
    const long = ((TAU * radius) / this.n) * 0.62;
    for (let i = 0; i < this.n; i++) {
      const a = turn + (i / this.n) * TAU;
      this.o.position.set(x + Math.cos(a) * radius, 0.045, z + Math.sin(a) * radius);
      this.o.rotation.y = -a;
      this.o.scale.set(thick, 1, long);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const STEPS = 9;

/**
 * Tells who is about to steal the ball and when: a red ring that closes on the
 * ball, a trail of blocks running from the defender, and a mark over the head.
 */
export class Threat {
  readonly group = new Group();
  private readonly ring = new BoxRing('#ff3b30', 18);
  private readonly feet = new BoxRing('#ff3b30', 12, 0.9);
  private readonly trail: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly mark: Group;
  private readonly o = new Object3D();
  private t = 0;

  constructor() {
    this.trail = new InstancedMesh(new BoxGeometry(0.34, 0.03, 0.34), flat('#ff3b30', 0.85), STEPS);
    this.trail.frustumCulled = false;
    // An exclamation mark made of two blocks.
    const red = new MeshBasicMaterial({ color: '#ff3b30', fog: false, toneMapped: false });
    this.mark = new Group();
    const bar = new Mesh(new BoxGeometry(0.16, 0.36, 0.16), red);
    bar.position.y = 0.3;
    this.mark.add(bar, new Mesh(new BoxGeometry(0.16, 0.14, 0.16), red));
    // It stays a small sign when the defender runs past the camera.
    bar.onBeforeRender = (_r, _s, camera) => this.mark.scale.setScalar(clamp(camera.position.distanceTo(this.mark.position) / 9, 0.4, 1));
    this.group.add(this.ring.mesh, this.feet.mesh, this.trail, this.mark);
    this.group.visible = false;
  }

  /** `k` goes from 0 (far away) to 1 (the tackle). `real` keeps it lively in slow motion. */
  show(who: Ground, ball: Ground, k: number, real: number): void {
    this.t += real;
    const near = clamp(k);
    const beat = 0.5 + 0.5 * Math.sin(this.t * (6 + near * 12));
    this.group.visible = true;
    this.ring.place(ball.x, ball.z, 0.45 + (1 - near) * 1.75, this.t * 0.9, 0.09 + near * 0.08);
    this.ring.mesh.material.opacity = 0.5 + near * 0.3 + beat * 0.2;
    this.feet.place(who.x, who.z, 0.52 + beat * 0.08, -this.t * 1.4);
    this.mark.position.set(who.x, 2.1 + Math.abs(Math.sin(this.t * 5)) * 0.12, who.z);
    this.mark.rotation.y = this.t * 3;

    const dx = ball.x - who.x;
    const dz = ball.z - who.z;
    const d = Math.hypot(dx, dz);
    const from = 0.75;
    const free = Math.max(0, d - from - 0.6);
    let n = 0;
    for (let i = 0; i < STEPS && free > 0.3; i++) {
      // The blocks walk towards the ball and fade at both ends of the way.
      const s = ((i + ((this.t * 1.6) % 1)) / STEPS) * Math.max(free, 0.01);
      const edge = clamp(Math.min(s, free - s) / 0.5);
      const at = from + s;
      this.o.position.set(who.x + (dx / d) * at, 0.04, who.z + (dz / d) * at);
      this.o.rotation.y = Math.atan2(dx, dz) + Math.PI / 4;
      this.o.scale.setScalar(0.35 + 0.65 * edge);
      this.o.updateMatrix();
      this.trail.setMatrixAt(n++, this.o.matrix);
    }
    this.trail.count = n;
    this.trail.instanceMatrix.needsUpdate = true;
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.ring.dispose();
    this.feet.dispose();
    this.trail.geometry.dispose();
    this.trail.material.dispose();
    for (const m of this.mark.children as Mesh<BoxGeometry, MeshBasicMaterial>[]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
