import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, copy3, damp, smooth, type V3 } from '../core/math';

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
  /** Where the camera is, before any shake. */
  readonly now = frame();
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

  /** The camera has finished its glide and nothing shakes it. */
  get still(): boolean {
    return this.t >= 1 && this.shakePower <= 0.002;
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

    this.shakePower = damp(this.shakePower, 0, 6, dt);
    this.aim();
  }

  /** Puts the camera somewhere by hand. The next shot glides from there. */
  place(pos: V3, look: V3, fov: number): void {
    copy3(this.now.pos, pos);
    copy3(this.now.look, look);
    this.now.fov = fov;
    this.shakePower = 0;
    this.aim();
  }

  private aim(): void {
    const cam = this.camera;
    cam.position.copy(this.now.pos);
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

/**
 * Behind the ball, with the goal in the upper half and room for the thumb
 * below. `lean` (0..1) moves in for the close-up of the strike and `orbit`
 * turns around the ball, in radians, positive to the right.
 */
export function aimShot(view: ViewInfo, ball: () => V3, lean: () => number = () => 0, orbit: () => number = () => 0): CameraShot {
  return (out) => {
    const b = ball();
    // Lying down there is no room to move in without losing the goal.
    const k = lean() * (view.portrait ? 1 : 0.2);
    const aimX = b.x * 0.12;
    const d = Math.hypot(b.x - aimX, b.z);
    const o = orbit();
    const yaw = Math.atan2(aimX - b.x, b.z) + o;
    const wide = clamp((view.aspect - 0.6) / 1.1);
    const back = (6.2 - wide * 1.2) * (1 - k * 0.2);
    const h = 3.4 - wide * 1.15 + clamp((d - 11) / 20) * 0.4 + k * 0.25;
    const x = b.x - Math.sin(yaw) * back;
    const z = b.z + Math.cos(yaw) * back;
    // The ball stays on one side of the frame and the goal on the other.
    const toGoal = Math.atan2(aimX - x, z);
    const turn = Math.atan2(Math.sin(yaw - toGoal), Math.cos(yaw - toGoal));
    const share = view.portrait ? 0.5 : 0.62;
    const look = toGoal + turn * share;
    const reach = Math.hypot(aimX - x, z);
    const straight = fitFov(4.7, d + back, view.aspect, view.portrait ? 48 : 36, 66);
    const half0 = Math.tan((straight * Math.PI) / 360) * view.aspect;
    const goal = Math.tan(Math.abs(turn) * share) + 4.1 / reach;
    const near = Math.tan(Math.abs(turn) * (1 - share)) / 0.78;
    const ease = clamp(Math.abs(o) / 0.12);
    const half1 = Math.max(half0, Math.max(goal, near) * ease);
    out.fov = Math.min(view.portrait ? 74 : 60, (Math.atan(half1 / view.aspect) * 360) / Math.PI);
    out.pos.set(x, h, z);
    // Pitch that leaves the ball near the bottom, inside the thumb's reach.
    const half = Math.tan((out.fov * Math.PI) / 360);
    const pitch = Math.atan2(h - 0.15, back) - Math.atan(half * (view.portrait ? 0.62 : 0.66));
    out.look.set(x + Math.sin(look) * reach, h - Math.tan(pitch) * reach, z - Math.cos(look) * reach);
  };
}

/** How far to each side a loose ball can take the camera: the goal never leaves the frame. */
const LOOSE = 4.2;

/** Chases the ball and leans into its curve. */
export function followShot(view: ViewInfo, ball: () => V3, start: V3): CameraShot {
  const eye = new Vector3();
  const look = new Vector3();
  let ready = false;
  let arrived = false;
  const b = { x: 0, y: 0, z: 0 };
  return (out, dt) => {
    copy3(b, ball());
    // Once it got there, rebounds and strays are not worth losing the goal for.
    arrived ||= b.z < 1.5;
    if (arrived) {
      b.x = clamp(b.x, -LOOSE, LOOSE);
      if (b.z < 0) b.y = Math.min(b.y, 2.8);
      b.z = clamp(b.z, -1.5, 5);
    }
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

/** Stays where the camera is and turns to a spot: for a ball that never got through. */
export function watchShot(eye: V3, at: V3): CameraShot {
  // Fixed on the spot: `eye` may well be the camera itself, which would back away for ever.
  const pos = new Vector3(eye.x, eye.y + 0.2, eye.z + 1.6);
  return (out) => {
    out.pos.copy(pos);
    out.look.set(at.x, 1.1, at.z);
  };
}

/** Low, close and sideways: for shots into the corner and fingertip saves. */
export function cornerShot(view: ViewInfo, x: number, y: number, ball: () => V3): CameraShot {
  const s = Math.sign(x) || 1;
  const look = new Vector3(x, y, 0);
  return (out, dt) => {
    const b = ball();
    look.x = damp(look.x, x * 0.65 + clamp(b.x, -LOOSE, LOOSE) * 0.35, 9, dt);
    look.y = damp(look.y, y * 0.6 + Math.min(b.y, 2.6) * 0.4, 9, dt);
    look.z = damp(look.z, Math.max(-1, Math.min(b.z, 2)) * 0.6, 9, dt);
    out.pos.set(x - s * (view.portrait ? 3.1 : 3.4), 0.75, view.portrait ? 5.4 : 4.6);
    out.look.copy(look);
    out.fov = view.portrait ? 62 : 48;
  };
}

/** Metres from the goal line to the camera of an upright screen. */
const KEEPER_BACK = 8;

/**
 * Right behind the middle of the goal, looking straight at the penalty spot. It
 * sits just high enough for the ball to show over the head of the keeper, and
 * low enough for the kicker to fit whole under the crossbar.
 */
export function keeperShot(view: ViewInfo): CameraShot {
  return (out) => {
    // Upright, the goal takes nine tenths of the width. Lying down, the margins
    // leave the scoreboard clear of the corners.
    const half = view.portrait ? 4.15 : 4.6;
    const dist = view.portrait ? KEEPER_BACK : clamp(half / (Math.tan((42 * Math.PI) / 360) * view.aspect), 6.2, 9);
    out.pos.set(0, view.portrait ? 2.74 : 2.7, -dist);
    out.fov = fitFov(half, dist, view.aspect, 34, 98);
    // Upright, the goal is a band: lower it to where the thumbs are. Lying
    // down, the crossbar sits right under the scoreboard.
    const tan = Math.tan((out.fov * Math.PI) / 360) * dist;
    out.look.set(0, view.portrait ? 1.12 + tan * 0.2 : out.pos.y - tan * 0.42, 0);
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

export interface PassView {
  /** Where the ball is: always low on the screen, inside the thumb's reach. */
  ball(): V3;
  /** Where the pass is going, more or less. The camera looks that way. */
  focus(): { x: number; z: number };
  /** Players and spots that must never leave the frame. */
  keep(): readonly { x: number; z: number }[];
  height: number;
  /** Metres from the ball to the camera, when the stands are close. */
  back?: number;
}

/** High behind the passer, framing the runner and the whole lane whatever the screen. */
export function passShot(view: ViewInfo, o: PassView, lean: () => number = () => 0): CameraShot {
  const c = new Vector3();
  const f = new Vector3();
  let pan = 0;
  let zoom = 0;
  let far = 0;
  let ready = false;
  // This runs on every frame: its lists are always the same ones.
  let n = 0;
  const ahead: number[] = [];
  const side: number[] = [];
  const turns: number[] = [];
  const want = { pan: 0, tan: 0 };
  /** The turn and the lens that fit everyone from `back` metres behind the ball. */
  const fit = (back: number, h: number): void => {
    let min = 0;
    let max = 0;
    let deep = -Infinity;
    for (let i = 0; i < n; i++) {
      const u = (turns[i] = Math.atan2(side[i]!, Math.max(2, ahead[i]! + back)));
      min = Math.min(min, u);
      max = Math.max(max, u);
      deep = Math.max(deep, ahead[i]!);
    }
    want.pan = 0;
    want.tan = Infinity;
    for (let i = 0; i <= 16; i++) {
      const a = min + ((max - min) * i) / 16;
      let tan = Math.abs(Math.tan(a)) / 0.6;
      for (let j = 0; j < n; j++) tan = Math.max(tan, Math.abs(Math.tan(turns[j]! - a)) / 0.82);
      tan /= view.aspect;
      if (tan < want.tan) {
        want.pan = a;
        want.tan = tan;
      }
    }
    const drop = Math.atan2(h - 0.1, back) - Math.atan2(h - 2.1, deep + back);
    want.tan = Math.max(want.tan, Math.tan(drop / 2) / 0.56);
  };
  return (out, dt) => {
    const b = o.ball();
    const t = o.focus();
    const ease = (from: number, to: number, k: number): number => (ready ? damp(from, to, k, dt) : to);
    c.set(ease(c.x, b.x, 3.4), 0, ease(c.z, b.z, 3.4));
    f.set(ease(f.x, t.x, 3), 0, ease(f.z, t.z, 3));
    const d = Math.max(4, Math.hypot(f.x - c.x, f.z - c.z));
    const dx = (f.x - c.x) / d;
    const dz = (f.z - c.z) / d;
    const near = o.back ?? (view.portrait ? 8.4 : 7);
    const h = o.height * (view.portrait ? 1.12 : 0.92);
    const lo = view.portrait ? 0.47 : 0.34;
    const hi = view.portrait ? 0.73 : 0.6;

    // Ahead and to the side of the camera, for everyone who has to be in view.
    n = 0;
    for (const p of o.keep()) {
      ahead[n] = (p.x - c.x) * dx + (p.z - c.z) * dz;
      side[n++] = (p.z - c.z) * dx - (p.x - c.x) * dz;
    }

    let back = near;
    fit(back, h);
    // Upright screens are narrow: past the widest lens, the camera steps back.
    while (want.tan > hi && !o.back && back < near * 1.75) {
      back += 0.7;
      fit(back, h);
    }
    pan = ease(pan, want.pan, 4);
    zoom = ease(zoom, clamp(want.tan, lo, hi), 4);
    far = ease(far, back, 4);
    ready = true;

    const reach = far - lean() * 0.7;
    out.pos.set(c.x - dx * reach, h, c.z - dz * reach);
    out.fov = (Math.atan(zoom) * 360) / Math.PI;
    const pitch = Math.atan2(h - 0.1, reach) - Math.atan(zoom * (view.portrait ? 0.5 : 0.6));
    const lx = dx * Math.cos(pan) - dz * Math.sin(pan);
    const lz = dz * Math.cos(pan) + dx * Math.sin(pan);
    out.look.set(out.pos.x + lx * 20, h - Math.tan(pitch) * 20, out.pos.z + lz * 20);
  };
}

/**
 * Over the shoulder of whoever is about to head a cross, with the whole goal in
 * front. `from` is where the ball comes from: the camera steps to the other
 * side, so the head never hides the ball.
 */
export function headerView(view: ViewInfo, at: V3, from: { x: number; z: number }): CameraShot {
  const d = Math.max(2, Math.hypot(at.x, at.z));
  const yaw = Math.atan2(at.x, at.z);
  const incoming = Math.sin(Math.atan2(from.x - at.x, from.z - at.z) - yaw);
  const turn = yaw - (Math.sign(incoming) || 1) * (view.portrait ? 0.2 : 0.3);
  return (out) => {
    const half = 4.4;
    const hi = view.portrait ? 60 : 50;
    const dist = Math.max(d + 4.2, half / (Math.tan((hi * Math.PI) / 360) * view.aspect));
    // Turns around the forehead, not around the goal.
    const back = dist - d;
    out.pos.set(at.x + Math.sin(turn) * back, view.portrait ? 4.1 : 3.3, Math.max(3.4, at.z + Math.cos(turn) * back));
    out.fov = fitFov(half, dist, view.aspect, 34, hi);
    // The goal sits above the middle, so the ring on the ball has the centre.
    out.look.set(at.x * 0.22, view.portrait ? 0.6 : 0.1, 0);
  };
}
