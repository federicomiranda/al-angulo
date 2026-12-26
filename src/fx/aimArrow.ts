import { BoxGeometry, Color, Group, InstancedMesh, MeshBasicMaterial, Object3D } from 'three';
import { clamp, lerp, type V3 } from '../core/math';
import { RED_ZONE } from '../input/kick';

const DASHES = 12;
/** Slabs that make the stepped head. */
const STEPS = 5;
const SOFT = new Color('#ffffff');
const WARM = new Color('#ffd23f');
const HOT = new Color('#ff5a3c');
/** Just above the grass clumps. */
const LIFT = 0.1;

/** Lies on the grass: it points where the kick goes and grows with the power. */
export class AimArrow {
  readonly group = new Group();
  private readonly arrow: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly line: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly o = new Object3D();

  constructor() {
    const slab = new BoxGeometry(1, 0.03, 1);
    const paint = (opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false });
    this.arrow = new InstancedMesh(slab, paint(0.92), STEPS + 1);
    this.line = new InstancedMesh(slab, paint(0.55), DASHES);
    for (const m of [this.arrow, this.line]) {
      m.frustumCulled = false;
      m.renderOrder = 1;
    }
    this.group.add(this.arrow, this.line);
    this.group.visible = false;
  }

  private put(mesh: InstancedMesh, i: number, z: number, w: number, d: number): void {
    this.o.position.set(0, 0, z);
    this.o.scale.set(w, 1, d);
    this.o.updateMatrix();
    mesh.setMatrixAt(i, this.o.matrix);
  }

  /** `reach` is the distance to the target: the line stops well before it. */
  show(from: V3, yaw: number, power: number, reach: number): void {
    this.group.visible = true;
    this.group.position.set(from.x, LIFT, from.z);
    this.group.rotation.y = -yaw;
    const len = lerp(1.5, Math.min(7.5, reach * 0.42), power);
    const w = lerp(0.2, 0.34, power);
    const head = lerp(0.5, 0.95, power);
    const start = 0.38;
    const neck = Math.max(start + 0.1, len - head);
    this.put(this.arrow, 0, -(start + neck) / 2, w, neck - start);
    const step = (len - neck) / STEPS;
    for (let i = 0; i < STEPS; i++) this.put(this.arrow, i + 1, -(neck + step * (i + 0.5)), w * (2.8 - (i * 2.4) / (STEPS - 1)), step);
    this.arrow.instanceMatrix.needsUpdate = true;
    const c = this.arrow.material.color.copy(SOFT).lerp(WARM, clamp(power / 0.7));
    if (power > 0.7) c.lerp(HOT, clamp((power - 0.7) / (RED_ZONE - 0.7)));

    const from0 = len + 0.35;
    const gap = (Math.max(from0 + 0.5, reach * 0.68) - from0) / DASHES;
    for (let i = 0; i < DASHES; i++) this.put(this.line, i, -(from0 + gap * (i + 0.5)), 0.1 * (1 - (i / DASHES) * 0.6), Math.min(gap * 0.5, 0.3));
    this.line.instanceMatrix.needsUpdate = true;
  }

  hide(): void {
    this.group.visible = false;
  }
}
