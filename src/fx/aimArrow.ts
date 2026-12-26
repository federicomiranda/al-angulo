import { BoxGeometry, Color, Group, InstancedMesh, MeshBasicMaterial, Object3D } from 'three';
import { clamp, lerp, type V3 } from '../core/math';
import { RED_ZONE } from '../input/kick';

/** Slabs that make the stepped head. */
const STEPS = 5;
const SOFT = new Color('#ffffff');
const WARM = new Color('#ffd23f');
const HOT = new Color('#ff5a3c');
/** Just above the grass clumps. */
const LIFT = 0.1;

/**
 * Lies on the grass, next to the ball: it says where the kick starts and how
 * hard, and nothing else. What the ball does in the air is the player's call.
 */
export class AimArrow {
  readonly group = new Group();
  private readonly arrow: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly o = new Object3D();

  constructor() {
    const paint = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false });
    this.arrow = new InstancedMesh(new BoxGeometry(1, 0.03, 1), paint, STEPS + 1);
    this.arrow.frustumCulled = false;
    this.arrow.renderOrder = 1;
    this.group.add(this.arrow);
    this.group.visible = false;
  }

  private put(i: number, z: number, w: number, d: number): void {
    this.o.position.set(0, 0, z);
    this.o.scale.set(w, 1, d);
    this.o.updateMatrix();
    this.arrow.setMatrixAt(i, this.o.matrix);
  }

  /** `power` null draws it faint: the kick has a direction but no strength yet. */
  show(from: V3, yaw: number, power: number | null): void {
    const p = power ?? 0;
    this.group.visible = true;
    this.group.position.set(from.x, LIFT, from.z);
    this.group.rotation.y = -yaw;
    const len = lerp(1.35, 2.9, p);
    const w = lerp(0.17, 0.3, p);
    const start = 0.38;
    const neck = len - lerp(0.42, 0.78, p);
    this.put(0, -(start + neck) / 2, w, neck - start);
    const step = (len - neck) / STEPS;
    for (let i = 0; i < STEPS; i++) this.put(i + 1, -(neck + step * (i + 0.5)), w * (2.8 - (i * 2.4) / (STEPS - 1)), step);
    this.arrow.instanceMatrix.needsUpdate = true;
    const { material } = this.arrow;
    material.opacity = power === null ? 0.55 : 0.92;
    const c = material.color.copy(SOFT).lerp(WARM, clamp(p / 0.7));
    if (p > 0.7) c.lerp(HOT, clamp((p - 0.7) / (RED_ZONE - 0.7)));
  }

  hide(): void {
    this.group.visible = false;
  }
}
