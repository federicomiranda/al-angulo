import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, damp, smooth, type V3 } from '../core/math';

export interface Frame {
  pos: Vector3;
  look: Vector3;
  fov: number;
}
/** Writes where the camera wants to be right now. */
export type CameraShot = (out: Frame, dt: number) => void;

const frame = (): Frame => ({ pos: new Vector3(0, 3, 16), look: new Vector3(0, 1, 0), fov: 50 });

/** Vertical fov that keeps `half` metres to each side visible at `dist`. */
export function fitFov(half: number, dist: number, aspect: number, lo: number, hi: number): number {
  return clamp((2 * Math.atan(half / (dist * aspect)) * 180) / Math.PI, lo, hi);
}

/** Blends between shots, so every cut in the game is a glide. */
export class Director {
  private readonly now = frame();
  private readonly from = frame();
  private readonly target = frame();
  private shot: CameraShot = () => {};
  private t = 1;
  private dur = 0;
  private shakePower = 0;
  private time = 0;

  constructor(private readonly camera: PerspectiveCamera) {}

  set(shot: CameraShot, blend = 0.7): void {
    this.from.pos.copy(this.now.pos);
    this.from.look.copy(this.now.look);
    this.from.fov = this.now.fov;
    this.shot = shot;
    this.dur = blend;
    this.t = blend > 0 ? 0 : 1;
    // Let shots with internal state start from their target.
    shot(this.target, 0);
  }

  shake(power: number): void {
    this.shakePower = Math.max(this.shakePower, power);
  }

  /** Uses real time, so camera moves stay lively during slow motion. */
  update(dt: number): void {
    this.time += dt;
    this.shot(this.target, dt);
    if (this.t < 1) this.t = Math.min(1, this.t + dt / Math.max(0.001, this.dur));
    const k = smooth(this.t);
    this.now.pos.lerpVectors(this.from.pos, this.target.pos, k);
    this.now.look.lerpVectors(this.from.look, this.target.look, k);
    this.now.fov = this.from.fov + (this.target.fov - this.from.fov) * k;

    const cam = this.camera;
    cam.position.copy(this.now.pos);
    this.shakePower = damp(this.shakePower, 0, 6, dt);
    if (this.shakePower > 0.002) {
      cam.position.x += Math.sin(this.time * 61) * this.shakePower * 0.12;
      cam.position.y += Math.sin(this.time * 73 + 1) * this.shakePower * 0.12;
    }
    cam.lookAt(this.now.look);
    if (Math.abs(cam.fov - this.now.fov) > 0.001) {
      cam.fov = this.now.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }
}

export interface ViewInfo {
  readonly aspect: number;
  readonly portrait: boolean;
}

/** Behind the ball, with the goal in the upper half and room for the thumb below. */
export function aimShot(view: ViewInfo, ball: () => V3): CameraShot {
  return (out) => {
    const b = ball();
    const aimX = b.x * 0.12;
    const d = Math.hypot(b.x - aimX, b.z);
    const dx = (b.x - aimX) / d;
    const dz = b.z / d;
    const wide = clamp((view.aspect - 0.6) / 1.1);
    const back = 6.2 - wide * 1.2;
    const h = 3.4 - wide * 1.15 + clamp((d - 11) / 20) * 0.4;
    out.pos.set(b.x + dx * back, h, b.z + dz * back);
    out.fov = fitFov(4.7, d + back, view.aspect, view.portrait ? 48 : 36, 66);
    // Pitch that leaves the ball near the bottom, inside the thumb's reach.
    const half = Math.tan((out.fov * Math.PI) / 360);
    const pitch = Math.atan2(h - 0.15, back) - Math.atan(half * (view.portrait ? 0.7 : 0.72));
    const reach = d + back;
    out.look.set(aimX, h - Math.tan(pitch) * reach, 0);
  };
}

/** Chases the ball and leans into its curve. */
export function followShot(view: ViewInfo, ball: () => V3, start: V3): CameraShot {
  const eye = new Vector3();
  const look = new Vector3();
  let ready = false;
  return (out, dt) => {
    const b = ball();
    const travelled = clamp(1 - b.z / Math.max(1, start.z));
    const zBack = 5.4 - travelled * 0.6;
    // Up and to the right first: the kicker stands on the left, and walls are tall.
    const clear = clamp((b.z - 4) / 6);
    const tx = start.x + (b.x - start.x) * 0.72 + clear * 0.95;
    const ty = 2.45 + b.y * 0.2 + clear * 1.15;
    const tz = Math.max(5.6, b.z * 0.72 + zBack + start.z * 0.06);
    if (!ready) {
      ready = true;
      eye.set(tx, ty, tz);
      look.set(b.x, b.y, b.z);
    }
    eye.x = damp(eye.x, tx, 6, dt);
    eye.y = damp(eye.y, ty, 5, dt);
    eye.z = damp(eye.z, tz, 6, dt);
    look.x = damp(look.x, b.x * 0.82, 11, dt);
    look.y = damp(look.y, Math.max(0.7, b.y * 0.8), 10, dt);
    look.z = damp(look.z, Math.min(b.z, 3), 10, dt);
    out.pos.copy(eye);
    out.look.copy(look);
    out.fov = view.portrait ? 58 : 44;
  };
}

/** Low, close and sideways: for shots into the corner and fingertip saves. */
export function cornerShot(view: ViewInfo, x: number, y: number, ball: () => V3): CameraShot {
  const s = Math.sign(x) || 1;
  const look = new Vector3(x, y, 0);
  return (out, dt) => {
    const b = ball();
    look.x = damp(look.x, x * 0.65 + b.x * 0.35, 9, dt);
    look.y = damp(look.y, y * 0.6 + Math.min(b.y, 2.6) * 0.4, 9, dt);
    look.z = damp(look.z, Math.max(-1, Math.min(b.z, 2)) * 0.6, 9, dt);
    out.pos.set(x - s * (view.portrait ? 3.1 : 3.4), 0.75, view.portrait ? 5.4 : 4.6);
    out.look.copy(look);
    out.fov = view.portrait ? 62 : 48;
  };
}

/** From behind the net, looking out at the kicker. */
export function keeperShot(view: ViewInfo): CameraShot {
  return (out) => {
    const half = 4.35;
    const fov = view.portrait ? 40 : 38;
    const dist = clamp(half / (Math.tan((fov * Math.PI) / 360) * view.aspect), 6.4, 24);
    out.pos.set(0, view.portrait ? 4.1 : 2.7, -dist);
    out.fov = fitFov(half, dist, view.aspect, 30, 66);
    // Upright, the goal is a thin band: lower it to where the thumbs are.
    const drop = view.portrait ? Math.tan((out.fov * Math.PI) / 360) * dist * 0.22 : 0;
    out.look.set(0, 1.15 + drop, view.portrait ? 0 : 2.5);
  };
}

/** Orbiting close-up for celebrations. */
export function portraitShot(view: ViewInfo, at: () => V3, yaw: number, dist = 3.6, height = 1.5): CameraShot {
  let t = 0;
  const base = new Vector3();
  let ready = false;
  return (out, dt) => {
    t += dt;
    const p = at();
    if (!ready) {
      ready = true;
      base.set(p.x, 0, p.z);
    }
    base.x = damp(base.x, p.x, 6, dt);
    base.z = damp(base.z, p.z, 6, dt);
    const a = yaw + 0.35 - t * 0.16;
    const d = dist * (view.portrait ? 1.25 : 1);
    out.pos.set(base.x + Math.sin(a) * d, height, base.z + Math.cos(a) * d);
    out.look.set(base.x, 1.12, base.z);
    out.fov = view.portrait ? 48 : 40;
  };
}

/** High behind the passer: the lanes between defenders must be readable. */
export function passShot(view: ViewInfo, ball: () => V3): CameraShot {
  const c = new Vector3();
  let ready = false;
  return (out, dt) => {
    const b = ball();
    if (!ready) {
      ready = true;
      c.set(b.x, 0, b.z);
    }
    c.x = damp(c.x, b.x, 3.2, dt);
    c.z = damp(c.z, b.z, 3.2, dt);
    if (view.portrait) {
      out.pos.set(c.x * 0.5, 9.2, c.z + 9.2);
      out.look.set(c.x * 0.1, 0, c.z - 8.6);
    } else {
      out.pos.set(c.x * 0.8, 6.4, c.z + 7.8);
      out.look.set(c.x * 0.45, 0, c.z - 7.6);
    }
    out.fov = fitFov(8.5, 17, view.aspect, view.portrait ? 52 : 42, 68);
  };
}
