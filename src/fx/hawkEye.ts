import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3, type Camera } from 'three';
import type { V3 } from '../core/math';
import { BALL_R, BAR_Y, POST_X } from '../physics/constants';

/** Points of the ribbon, spread evenly along the flight. */
const N = 72;
const IN = new Color('#8dff7a');
const OUT = new Color('#ff6b57');
const LINE = new Color('#6fe9ff');

/**
 * "Ojo de Halcón": the whole flight, drawn from the boot to the line. The path
 * is the one of the real ball, so there is nothing to smooth or to guess here.
 */
export class HawkEye {
  readonly group = new Group();
  private readonly pos = new Float32Array(N * 6);
  private readonly col = new Float32Array(N * 8);
  private readonly geo = new BufferGeometry();
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly core: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly pts: Vector3[] = Array.from({ length: N }, () => new Vector3());
  private readonly dir = new Vector3();
  private readonly view = new Vector3();
  private readonly side = new Vector3();
  private t = 0;
  private kept = false;

  constructor() {
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('color', new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.geo.setIndex(idx);
    const paint = (opacity: number, depthTest: boolean): MeshBasicMaterial =>
      new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthTest, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false });
    // Solid in the open and faint behind a wall, so the eye never loses it.
    for (const m of [paint(0.32, false), paint(0.95, true)]) {
      const mesh = new Mesh(this.geo, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
    }
    const flat = (): MeshBasicMaterial => new MeshBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false });
    this.ring = new Mesh(new RingGeometry(BALL_R * 1.75, BALL_R * 2.35, 40), flat());
    this.core = new Mesh(new RingGeometry(0, BALL_R * 0.95, 32), flat());
    this.ring.renderOrder = this.core.renderOrder = 5;
    this.group.add(this.ring, this.core);
    this.group.visible = false;
  }

  /** `at` is where the centre of the ball meets the goal plane, if it gets there. */
  show(path: readonly V3[], at: { x: number; y: number } | null): void {
    if (path.length < 2) return;
    this.group.visible = true;
    this.kept = false;
    const last = path.length - 1;
    for (let i = 0; i < N; i++) {
      const f = (i / (N - 1)) * last;
      const a = path[Math.floor(f)]!;
      const b = path[Math.min(last, Math.floor(f) + 1)]!;
      const k = f - Math.floor(f);
      this.pts[i]!.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    }
    this.ring.visible = this.core.visible = at !== null;
    if (!at) return;
    const good = Math.abs(at.x) < POST_X && at.y < BAR_Y;
    for (const m of [this.ring, this.core]) {
      m.position.set(at.x, at.y, 0.04);
      m.material.color.copy(good ? IN : OUT);
    }
  }

  /** Brings the line back after the controls have gone, for the flight itself. */
  keep(): void {
    this.group.visible = true;
    this.kept = true;
  }

  /** Turns the ribbon to the camera. */
  update(camera: Camera, dt: number): void {
    if (!this.group.visible) return;
    this.t += dt;
    const fade = this.kept ? 0.6 : 1;
    this.ring.scale.setScalar(1 + Math.sin(this.t * 6) * 0.08);
    for (let i = 0; i < N; i++) {
      const p = this.pts[i]!;
      const q = this.pts[Math.min(N - 1, i + 1)]!;
      if (i < N - 1) this.dir.subVectors(q, p).normalize();
      this.view.subVectors(camera.position, p);
      const far = this.view.length();
      this.side.crossVectors(this.dir, this.view).normalize();
      // As wide on the screen at the goal as at the boot.
      const w = 0.012 + far * 0.0034;
      this.pos.set([p.x + this.side.x * w, p.y + this.side.y * w, p.z + this.side.z * w, p.x - this.side.x * w, p.y - this.side.y * w, p.z - this.side.z * w], i * 6);
      // A pulse of light travels to the goal along the line.
      const beat = (i / N - ((this.t * 0.9) % 1) + 1) % 1;
      const glow = beat > 0.86 ? (beat - 0.86) / 0.14 : 0;
      const { r, g, b } = LINE;
      const a = Math.min(1, i / 5) * 0.92 * fade;
      const c = [r + (1 - r) * glow, g + (1 - g) * glow, b + (1 - b) * glow, a];
      this.col.set([...c, ...c], i * 8);
    }
    this.geo.getAttribute('position').needsUpdate = true;
    this.geo.getAttribute('color').needsUpdate = true;
  }

  hide(): void {
    this.group.visible = false;
  }
}
