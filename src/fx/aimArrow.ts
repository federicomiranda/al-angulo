import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry } from 'three';
import { clamp, lerp, type V3 } from '../core/math';
import { RED_ZONE } from '../input/kick';

const DASHES = 14;
const SOFT = new Color('#ffffff');
const WARM = new Color('#ffd23f');
const HOT = new Color('#ff5a3c');

/** Lies on the grass: it points where the kick goes and grows with the power. */
export class AimArrow {
  readonly group = new Group();
  private readonly pos = new Float32Array(7 * 3);
  private readonly col = new Float32Array(7 * 4);
  private readonly arrow: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly line: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly o = new Object3D();
  private readonly c = new Color();

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 4));
    g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6]);
    this.arrow = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false }));
    const dash = new PlaneGeometry(1, 1);
    dash.rotateX(-Math.PI / 2);
    this.line = new InstancedMesh(dash, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, fog: false, toneMapped: false }), DASHES);
    for (const m of [this.arrow, this.line]) {
      m.frustumCulled = false;
      m.renderOrder = 1;
    }
    this.group.add(this.arrow, this.line);
    this.group.visible = false;
  }

  /** `reach` is the distance to the target: the line stops well before it. */
  show(from: V3, yaw: number, power: number, reach: number): void {
    this.group.visible = true;
    this.group.position.set(from.x, 0.035, from.z);
    this.group.rotation.y = -yaw;
    const len = lerp(1.5, Math.min(7.5, reach * 0.42), power);
    const w = lerp(0.13, 0.24, power);
    const head = lerp(0.5, 0.95, power);
    const start = 0.38;
    const neck = Math.max(start + 0.1, len - head);
    this.pos.set([-w * 0.45, 0, -start, w * 0.45, 0, -start, -w, 0, -neck, w, 0, -neck, -w * 2.5, 0, -neck, w * 2.5, 0, -neck, 0, 0, -len]);
    this.c.copy(SOFT).lerp(WARM, clamp(power / 0.7));
    if (power > 0.7) this.c.lerp(HOT, clamp((power - 0.7) / (RED_ZONE - 0.7)));
    const { r, g, b } = this.c;
    for (let i = 0; i < 7; i++) this.col.set([r, g, b, i < 2 ? 0.35 : 0.95], i * 4);
    this.arrow.geometry.getAttribute('position').needsUpdate = true;
    this.arrow.geometry.getAttribute('color').needsUpdate = true;

    const from0 = len + 0.35;
    const to = Math.max(from0 + 0.5, reach * 0.68);
    const gap = (to - from0) / DASHES;
    for (let i = 0; i < DASHES; i++) {
      const k = i / DASHES;
      this.o.position.set(0, 0, -(from0 + gap * (i + 0.5)));
      this.o.scale.set(0.085 * (1 - k * 0.75), 1, gap * 0.52);
      this.o.updateMatrix();
      this.line.setMatrixAt(i, this.o.matrix);
    }
    this.line.instanceMatrix.needsUpdate = true;
  }

  hide(): void {
    this.group.visible = false;
  }
}
