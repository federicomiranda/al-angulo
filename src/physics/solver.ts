import { clamp, copy3, len3, v3, type V3 } from '../core/math';
import { airAcceleration } from './ball';
import { BALL_R, SPIN_DECAY } from './constants';

const DT = 1 / 120;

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

/** Ground pass: launch velocity so the ball rolls past `target` at roughly `arrive` m/s. */
export function solvePass(p0: V3, target: V3, arrive: number, sideSpin: number): { v: V3; w: V3; t: number } {
  const dist = Math.max(1, Math.hypot(target.x - p0.x, target.z - p0.z));
  let speed = Math.sqrt(arrive * arrive + 2 * 1.35 * dist) * (1 + dist * 0.0125);
  speed = clamp(speed, 6, 26);
  const w = v3(0, sideSpin, 0);
  let az = Math.atan2(target.x - p0.x, p0.z - target.z);
  const v = v3();
  let t = 0;
  for (let i = 0; i < 6; i++) {
    direction(v, speed, az, 0);
    const end = rollTo(target.z, p0, v, w);
    t = end.t;
    const err = target.x - end.x;
    if (Math.abs(err) < 0.03) break;
    az += (err / dist) * Math.cos(az);
  }
  return { v, w: v3(v.z / BALL_R, sideSpin, -v.x / BALL_R), t };
}

function rollTo(planeZ: number, p0: V3, v0: V3, w0: V3): { x: number; t: number } {
  const p = copy3(v3(), p0);
  const v = copy3(v3(), v0);
  const a = v3();
  const zero = v3();
  const w = v3(0, w0.y, 0);
  const decay = Math.exp(-(SPIN_DECAY + 1.1) * DT);
  let t = 0;
  while (t < 5) {
    airAcceleration(a, v, w, zero);
    const s = Math.hypot(v.x, v.z);
    if (s < 0.3) break;
    v.x += (a.x - (v.x / s) * 1.35) * DT;
    v.z += (a.z - (v.z / s) * 1.35) * DT;
    v.y = 0;
    p.x += v.x * DT;
    p.z += v.z * DT;
    w.y *= decay;
    t += DT;
    if (p.z <= planeZ) break;
  }
  return { x: p.x, t };
}
