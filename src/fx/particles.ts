import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Vector3,
  type Camera,
} from 'three';
import { pick, range, type V3 } from '../core/math';
import { AimArrow } from './aimArrow';

const MAX = 520;
const PARTY = ['#ff4d4d', '#ffd02e', '#39b6ff', '#5fd45f', '#ff7fc0', '#ffffff', '#9b6bff'];

/** One instanced pool of little blocks for confetti, turf and sparks. */
export class Particles {
  readonly mesh: InstancedMesh<BoxGeometry, MeshLambertMaterial>;
  private readonly p = new Float32Array(MAX * 3);
  private readonly v = new Float32Array(MAX * 3);
  private readonly r = new Float32Array(MAX * 3);
  private readonly s = new Float32Array(MAX * 2);
  private readonly life = new Float32Array(MAX);
  private readonly drag = new Float32Array(MAX);
  private readonly grav = new Float32Array(MAX);
  private next = 0;
  private alive = 0;
  private readonly o = new Object3D();
  private readonly c = new Color();

  constructor() {
    this.mesh = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshLambertMaterial({ emissive: '#ffffff', emissiveIntensity: 0.08 }),
      MAX,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.c.set('#ffffff');
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, this.c);
    this.o.scale.setScalar(0);
    this.o.updateMatrix();
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, this.o.matrix);
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, h: number, life: number, drag: number, grav: number, color: string): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.r.set([range(0, 6), range(0, 6), range(-9, 9)], i * 3);
    this.s.set([w, h], i * 2);
    this.life[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.mesh.setColorAt(i, this.c.set(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alive = Math.max(this.alive, life);
  }

  confetti(at: V3, dir: V3, n = 80, colors: readonly string[] = PARTY): void {
    for (let i = 0; i < n; i++) {
      const k = range(0.55, 1.25);
      this.spawn(
        at.x,
        at.y,
        at.z,
        dir.x * k + range(-2.4, 2.4),
        dir.y * k + range(-1.5, 2.5),
        dir.z * k + range(-2.4, 2.4),
        range(0.06, 0.1),
        range(0.08, 0.13),
        range(2.2, 3.8),
        1.7,
        3.2,
        pick(colors),
      );
    }
  }

  turf(at: V3, dir: V3, n = 16): void {
    for (let i = 0; i < n; i++) {
      this.spawn(at.x, 0.05, at.z, dir.x * range(0.05, 0.16) + range(-1, 1), range(1.2, 3.4), dir.z * range(0.05, 0.16) + range(-1, 1), range(0.03, 0.07), range(0.05, 0.1), range(0.4, 0.8), 1.2, 9, pick(['#3f9a4f', '#5bb063', '#2f7d40', '#7a5f3c']));
    }
  }

  sparks(at: V3, n = 22, colors: readonly string[] = ['#fff6c9', '#ffd02e', '#ffffff']): void {
    for (let i = 0; i < n; i++) {
      this.spawn(at.x, at.y, at.z, range(-4.5, 4.5), range(-2, 5), range(-1, 5), 0.05, range(0.08, 0.16), range(0.3, 0.7), 2.4, 6, pick(colors));
    }
  }

  update(dt: number): void {
    if (this.alive <= 0) return;
    this.alive -= dt;
    const { p, v, r, s, life, o } = this;
    for (let i = 0; i < MAX; i++) {
      if (life[i]! <= 0) continue;
      life[i] = life[i]! - dt;
      const k = i * 3;
      const d = Math.exp(-this.drag[i]! * dt);
      v[k] = v[k]! * d;
      v[k + 1] = v[k + 1]! * d - this.grav[i]! * dt;
      v[k + 2] = v[k + 2]! * d;
      p[k] = p[k]! + v[k]! * dt;
      p[k + 1] = Math.max(0.02, p[k + 1]! + v[k + 1]! * dt);
      p[k + 2] = p[k + 2]! + v[k + 2]! * dt;
      const spin = p[k + 1]! > 0.03 ? r[k + 2]! * dt : 0;
      r[k] = r[k]! + spin;
      r[k + 1] = r[k + 1]! + spin * 0.7;
      const fade = Math.min(1, life[i]! * 3);
      o.position.set(p[k]!, p[k + 1]!, p[k + 2]!);
      o.rotation.set(r[k]!, r[k + 1]!, 0);
      if (life[i]! <= 0) o.scale.setScalar(0);
      else o.scale.set(s[i * 2]! * fade, s[i * 2 + 1]! * fade, s[i * 2]! * fade);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const TRAIL = 26;

/** Ribbon behind the ball that always faces the camera. */
export class Trail {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly pts: Vector3[] = [];
  private readonly pos = new Float32Array(TRAIL * 6);
  private readonly col = new Float32Array(TRAIL * 8);
  private readonly dir = new Vector3();
  private readonly view = new Vector3();
  private readonly side = new Vector3();
  private strength = 0;
  private emitting = false;
  private color = new Color('#ffffff');

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }

  start(strength: number, color = '#ffffff'): void {
    this.pts.length = 0;
    this.strength = strength;
    this.emitting = true;
    this.color.set(color);
  }

  stop(): void {
    this.emitting = false;
  }

  clear(): void {
    this.pts.length = 0;
    this.emitting = false;
    this.mesh.visible = false;
  }

  update(p: V3, camera: Camera, moving: boolean): void {
    if (this.emitting && moving) {
      const last = this.pts[0];
      if (!last || Math.hypot(last.x - p.x, last.y - p.y, last.z - p.z) > 0.12) {
        this.pts.unshift(new Vector3(p.x, p.y, p.z));
        if (this.pts.length > TRAIL) this.pts.pop();
      }
    } else if (!this.emitting) this.pts.pop();
    const n = this.pts.length;
    this.mesh.visible = n > 2;
    if (n <= 2) return;
    for (let i = 0; i < TRAIL; i++) {
      const a = this.pts[Math.min(i, n - 1)]!;
      const b = this.pts[Math.min(i + 1, n - 1)]!;
      if (i < n - 1) this.dir.subVectors(a, b).normalize();
      this.view.subVectors(camera.position, a).normalize();
      this.side.crossVectors(this.dir, this.view).normalize();
      const k = 1 - i / (n - 1);
      const w = 0.12 * Math.max(0, k);
      this.pos.set([a.x + this.side.x * w, a.y + this.side.y * w, a.z + this.side.z * w, a.x - this.side.x * w, a.y - this.side.y * w, a.z - this.side.z * w], i * 6);
      const alpha = i < n ? Math.max(0, k) * k * 0.6 * this.strength : 0;
      const { r, g, b: bl } = this.color;
      this.col.set([r, g, bl, alpha, r, g, bl, alpha], i * 8);
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
    this.mesh.geometry.getAttribute('color').needsUpdate = true;
  }
}

const DOTS = 26;
/** Metres between two marks. */
const DOT_GAP = 0.62;

/** Little cubes along the first metres of the flight, never the landing spot. */
export class PreviewDots {
  readonly mesh: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly o = new Object3D();
  constructor() {
    this.mesh = new InstancedMesh(new BoxGeometry(0.105, 0.105, 0.105), new MeshBasicMaterial({ color: '#fff3b8', transparent: true, opacity: 0.96, fog: false, toneMapped: false }), DOTS);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  show(path: readonly V3[]): void {
    const last = path[path.length - 1];
    if (!last) return;
    let far = 0;
    for (let i = 1; i < path.length; i++) far += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y, path[i]!.z - path[i - 1]!.z);
    const n = Math.max(4, Math.min(DOTS, Math.round(far / DOT_GAP)));
    let walked = 0;
    let k = 0;
    for (let i = 1; i < path.length && k < n; i++) {
      const p = path[i]!;
      const q = path[i - 1]!;
      walked += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      if (walked < (far * (k + 1)) / n - 1e-6) continue;
      this.o.position.set(p.x, Math.max(0.09, p.y), p.z);
      this.o.scale.setScalar(1.2 - (k / n) * 0.55);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(k++, this.o.matrix);
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }
}

/** Convenience holder so the stage adds everything in one go. */
export class Effects {
  readonly group = new Group();
  readonly particles = new Particles();
  readonly trail = new Trail();
  readonly dots = new PreviewDots();
  readonly arrow = new AimArrow();
  constructor() {
    this.group.add(this.particles.mesh, this.trail.mesh, this.dots.mesh, this.arrow.group);
  }
}
