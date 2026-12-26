import { clamp, copy3, len3, v3, type V3 } from '../core/math';
import { BallSim, airAcceleration } from './ball';
import { BALL_R, PHYS_DT, SPIN_DECAY } from './constants';

/** The same step as the ball in play, so a plan and its shot never drift apart. */
const DT = PHYS_DT;

export interface Crossing {
  hit: boolean;
  x: number;
  y: number;
  t: number;
  speed: number;
}

/**
 * Flies the ball (no collisions) until it reaches planeZ. When `path` is given
 * it is filled with one point per step.
 */
export function flyTo(planeZ: number, p0: V3, v0: V3, w0: V3, wind: V3, path?: V3[], maxT = 3): Crossing {
  const p = copy3(v3(), p0);
  const v = copy3(v3(), v0);
  const w = copy3(v3(), w0);
  const a = v3();
  const decay = Math.exp(-SPIN_DECAY * DT);
  const side = Math.sign(planeZ - p0.z) || -1;
  let t = 0;
  while (t < maxT) {
    airAcceleration(a, v, w, wind);
    v.x += a.x * DT;
    v.y += a.y * DT;
    v.z += a.z * DT;
    const px = p.x;
    const py = p.y;
    const pz = p.z;
    p.x += v.x * DT;
    p.y += v.y * DT;
    p.z += v.z * DT;
    w.x *= decay;
    w.y *= decay;
    w.z *= decay;
    t += DT;
    path?.push(copy3(v3(), p));
    if ((p.z - planeZ) * side >= 0) {
      const k = (planeZ - pz) / (p.z - pz || 1e-6);
      return {
        hit: true,
        x: px + (p.x - px) * k,
        y: py + (p.y - py) * k,
        t: t - DT * (1 - k),
        speed: len3(v),
      };
    }
    if (p.y < BALL_R - 40) break;
  }
  return { hit: false, x: p.x, y: p.y, t, speed: len3(v) };
}

const direction = (out: V3, speed: number, az: number, el: number): V3 => {
  out.x = Math.sin(az) * Math.cos(el) * speed;
  out.y = Math.sin(el) * speed;
  out.z = -Math.cos(az) * Math.cos(el) * speed;
  return out;
};

export interface AimSolution {
  v: V3;
  reached: boolean;
  t: number;
  /** Where the clean flight crosses the target plane. */
  x: number;
  y: number;
}

/**
 * Finds the launch direction that makes a ball with a given speed and spin
 * pass through the target. It is a shooting method: fly, measure, correct.
 */
export function solveAim(p0: V3, target: V3, speed: number, w: V3, wind: V3): AimSolution {
  const dx = target.x - p0.x;
  const dz = p0.z - target.z;
  const dist = Math.max(0.5, Math.hypot(dx, dz));
  let az = Math.atan2(dx, dz);
  let el = Math.atan2(target.y - p0.y, dist) + clamp((9.81 * dist) / (2 * speed * speed), 0, 0.6);
  const v = v3();
  let res: Crossing = { hit: false, x: 0, y: 0, t: 0, speed: 0 };
  // Broyden-style gains: how many metres the crossing moves per radian.
  let gx = dist;
  let gy = dist;
  let last: { az: number; el: number; x: number; y: number } | null = null;
  for (let i = 0; i < 14; i++) {
    direction(v, speed, az, el);
    res = flyTo(target.z, p0, v, w, wind);
    if (!res.hit) {
      el = Math.min(0.85, el + 0.12);
      last = null;
      continue;
    }
    const ex = target.x - res.x;
    const ey = target.y - res.y;
    if (Math.abs(ex) < 0.012 && Math.abs(ey) < 0.012) break;
    if (last) {
      const dAz = az - last.az;
      const dEl = el - last.el;
      if (Math.abs(dAz) > 0.004) gx = clamp((res.x - last.x) / dAz, dist * 0.7, dist * 2.6);
      if (Math.abs(dEl) > 0.004) gy = clamp((res.y - last.y) / dEl, dist * 0.35, dist * 1.6);
    }
    last = { az, el, x: res.x, y: res.y };
    az += ex / gx;
    el = clamp(el + ey / gy, -0.25, 0.85);
  }
  const reached = res.hit && Math.abs(res.x - target.x) < 0.25 && Math.abs(res.y - target.y) < 0.25;
  return { v, reached, t: res.t, x: res.x, y: res.y };
}

export interface PathPoint {
  t: number;
  x: number;
  y: number;
  z: number;
  speed: number;
}

/**
 * Plays a kick to the end, bounces and roll included. Runners use it to know
 * where the ball will be, and keepers to read a shot that bounces.
 */
export function foresee(p0: V3, v0: V3, w0: V3, wind: V3, seconds: number, step = 0.05): PathPoint[] {
  const ghost = new BallSim();
  ghost.reset(p0);
  copy3(ghost.wind, wind);
  ghost.launch(v0, w0);
  const out: PathPoint[] = [{ t: 0, x: p0.x, y: p0.y, z: p0.z, speed: len3(v0) }];
  const every = Math.max(1, Math.round(step / PHYS_DT));
  const total = Math.round(seconds / PHYS_DT);
  for (let i = 1; i <= total; i++) {
    ghost.step(PHYS_DT);
    if (i % every) continue;
    const speed = ghost.speed();
    out.push({ t: i * PHYS_DT, x: ghost.p.x, y: ghost.p.y, z: ghost.p.z, speed });
    if (speed < 0.25 && ghost.onGround) break;
  }
  return out;
}

const scout = new BallSim();
const marks: V3[] = [];

export interface Flight {
  /** One point per step of the simulation. The array is reused by the next call. */
  path: readonly V3[];
  /** Where the centre of the ball crosses the goal line, posts included. Null when it never gets there. */
  at: { x: number; y: number } | null;
}

/**
 * The whole flight of a kick, up to the goal line. It is the ball of the game,
 * step by step at 240 Hz, with its drag, its fading spin, the wind, the bounces
 * and the posts: what it says is what happens if nobody gets in the way.
 */
export function wholeFlight(p0: V3, v0: V3, w0: V3, wind: V3, maxT = 5): Flight {
  scout.reset(p0);
  copy3(scout.wind, wind);
  scout.launch(v0, w0);
  const out: V3[] = [];
  const total = Math.round(maxT / PHYS_DT);
  let before = p0;
  for (let i = 0; i < total; i++) {
    scout.step(PHYS_DT);
    const p = copy3((marks[i] ??= v3()), scout.p);
    out.push(p);
    if (p.z <= 0) {
      const k = clamp(before.z / (before.z - p.z || 1e-6));
      return { path: out, at: { x: before.x + (p.x - before.x) * k, y: before.y + (p.y - before.y) * k } };
    }
    if (scout.onGround && scout.speed() < 0.3) break;
    before = p;
  }
  return { path: out, at: null };
}

/** Like `flyTo`, but the ball bounces and rolls on its way to the plane. */
export function reachPlane(planeZ: number, p0: V3, v0: V3, w0: V3, wind: V3, maxT = 3): Crossing {
  const path = foresee(p0, v0, w0, wind, maxT, PHYS_DT * 2);
  const last = path[path.length - 1]!;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    if (b.z > planeZ) continue;
    const k = clamp((planeZ - a.z) / (b.z - a.z || -1e-6));
    return { hit: true, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, t: a.t + (b.t - a.t) * k, speed: b.speed };
  }
  return { hit: false, x: last.x, y: last.y, t: last.t, speed: last.speed };
}
