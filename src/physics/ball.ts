import { copy3, len3, v3, type V3 } from '../core/math';
import {
  BALL_R,
  BAR_Y,
  DRAG_K,
  GOAL_H,
  GRAVITY,
  HALF_W,
  MAGNUS_K,
  NET_BOTTOM_D,
  NET_TOP_D,
  PHYS_DT,
  POST_R,
  POST_X,
  SPIN_DECAY,
} from './constants';

/** Moving capsule used for keepers, wall players and defenders. */
export interface Capsule {
  a: V3;
  b: V3;
  r: number;
  /** Velocity of the surface, so a diving glove pushes the ball. */
  v: V3;
  e: number;
  mu: number;
  tag: 'hand' | 'body' | 'wall';
  owner: number;
}

export type BallEvent =
  | { type: 'bounce'; speed: number; p: V3 }
  | { type: 'post' | 'bar'; speed: number; p: V3 }
  | { type: 'hit'; speed: number; p: V3; capsule: Capsule }
  | { type: 'net'; speed: number; p: V3; inside: boolean }
  | { type: 'line'; p: V3; t: number }
  | { type: 'goal'; p: V3; t: number };

export interface NetPush {
  active: boolean;
  p: V3;
  n: V3;
  depth: number;
}

interface NetPlane {
  n: V3;
  /** Plane offset: n·p = c on the resting net. */
  c: number;
}

const slant = Math.hypot(GOAL_H, NET_BOTTOM_D - NET_TOP_D);
const backN: V3 = {
  x: 0,
  y: (NET_BOTTOM_D - NET_TOP_D) / slant,
  z: -GOAL_H / slant,
};

export const NET_PLANES: readonly NetPlane[] = [
  { n: backN, c: backN.z * -NET_BOTTOM_D },
  { n: v3(1, 0, 0), c: POST_X },
  { n: v3(-1, 0, 0), c: POST_X },
  { n: v3(0, 1, 0), c: BAR_Y },
];

const HOLLOW = 0.4; // 1 / (1 + m r^2 / I) for a hollow sphere.

/** Acceleration in the air: gravity, drag and Magnus lift against the wind. */
export function airAcceleration(out: V3, v: V3, w: V3, wind: V3): V3 {
  const rx = v.x - wind.x;
  const ry = v.y - wind.y;
  const rz = v.z - wind.z;
  const drag = DRAG_K * Math.hypot(rx, ry, rz);
  out.x = -drag * rx + MAGNUS_K * (w.y * rz - w.z * ry);
  out.y = -drag * ry + MAGNUS_K * (w.z * rx - w.x * rz) - GRAVITY;
  out.z = -drag * rz + MAGNUS_K * (w.x * ry - w.y * rx);
  return out;
}

const acc = v3();
const contact = v3();

export class BallSim {
  readonly p = v3(0, BALL_R, 0);
  readonly v = v3();
  /** Angular velocity in rad/s. */
  readonly w = v3();
  readonly prev = v3(0, BALL_R, 0);
  readonly wind = v3();
  readonly netPush: NetPush = { active: false, p: v3(), n: v3(), depth: 0 };

  capsules: Capsule[] = [];
  onEvent: ((e: BallEvent) => void) | null = null;
  active = false;
  /** The ball centre is behind the line and came in through the mouth. */
  inMouth = false;
  scored = false;
  crossed = false;
  time = 0;
  onGround = true;
  /** 0..1, how much the grass slows a rolling ball. */
  rollDrag = 1;

  private acc = 0;
  private netTouched = false;
  private hitCooldown = new Map<Capsule, number>();

  reset(p: V3): void {
    copy3(this.p, p);
    copy3(this.prev, p);
    this.v.x = this.v.y = this.v.z = 0;
    this.w.x = this.w.y = this.w.z = 0;
    this.active = false;
    this.inMouth = false;
    this.scored = false;
    this.crossed = false;
    this.netTouched = false;
    this.netPush.active = false;
    this.time = 0;
    this.acc = 0;
    this.onGround = true;
    this.hitCooldown.clear();
  }

  launch(v: V3, w: V3): void {
    copy3(this.v, v);
    copy3(this.w, w);
    this.active = true;
    this.time = 0;
    this.onGround = false;
  }

  speed(): number {
    return len3(this.v);
  }

  /** Advances the simulation in fixed steps. */
  update(dt: number): void {
    if (!this.active) return;
    this.acc += dt;
    while (this.acc >= PHYS_DT && this.active) {
      this.acc -= PHYS_DT;
      this.step(PHYS_DT);
    }
  }

  /** Position between the last two steps: keeps slow motion silky. */
  renderPosition(out: V3): V3 {
    const t = this.active ? this.acc / PHYS_DT : 1;
    out.x = this.prev.x + (this.p.x - this.prev.x) * t;
    out.y = this.prev.y + (this.p.y - this.prev.y) * t;
    out.z = this.prev.z + (this.p.z - this.prev.z) * t;
    return out;
  }

  step(dt: number): void {
    const { p, v, w } = this;
    copy3(this.prev, p);
    this.time += dt;

    airAcceleration(acc, v, w, this.wind);
    v.x += acc.x * dt;
    v.y += acc.y * dt;
    v.z += acc.z * dt;
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    const decay = Math.exp(-SPIN_DECAY * dt);
    w.x *= decay;
    w.y *= decay;
    w.z *= decay;

    this.collideGround(dt);
    this.collideFrame();
    this.trackLine();
    this.collideNet(dt);
    if (this.capsules.length) this.collideCapsules(dt);
  }

  /**
   * Impulse contact against a surface with normal n. Returns the approach
   * speed, or 0 when the ball is already separating.
   */
  private resolve(nx: number, ny: number, nz: number, vs: V3 | null, e: number, mu: number): number {
    const { v, w } = this;
    const sx = vs ? vs.x : 0;
    const sy = vs ? vs.y : 0;
    const sz = vs ? vs.z : 0;
    const vn = (v.x - sx) * nx + (v.y - sy) * ny + (v.z - sz) * nz;
    if (vn >= 0) return 0;
    const approach = -vn;
    v.x += nx * approach * (1 + e);
    v.y += ny * approach * (1 + e);
    v.z += nz * approach * (1 + e);

    // Slip at the contact point, including spin: u = v - vs + w x (-R n).
    const rx = -BALL_R * nx;
    const ry = -BALL_R * ny;
    const rz = -BALL_R * nz;
    let ux = v.x - sx + (w.y * rz - w.z * ry);
    let uy = v.y - sy + (w.z * rx - w.x * rz);
    let uz = v.z - sz + (w.x * ry - w.y * rx);
    const un = ux * nx + uy * ny + uz * nz;
    ux -= un * nx;
    uy -= un * ny;
    uz -= un * nz;
    const slip = Math.hypot(ux, uy, uz);
    if (slip > 1e-5) {
      const j = Math.min(HOLLOW * slip, mu * (1 + e) * approach);
      const tx = ux / slip;
      const ty = uy / slip;
      const tz = uz / slip;
      v.x -= j * tx;
      v.y -= j * ty;
      v.z -= j * tz;
      const k = (1.5 * j) / BALL_R;
      w.x += k * (ny * tz - nz * ty);
      w.y += k * (nz * tx - nx * tz);
      w.z += k * (nx * ty - ny * tx);
    }
    return approach;
  }

  private collideGround(dt: number): void {
    const { p, v, w } = this;
    if (p.y >= BALL_R) {
      this.onGround = p.y < BALL_R + 0.012 && Math.abs(v.y) < 0.5;
      return;
    }
    p.y = BALL_R;
    const vn = -v.y;
    if (vn > 0.55) {
      const e = vn > 9 ? 0.5 : 0.62;
      this.resolve(0, 1, 0, null, e, 0.42);
      if (vn > 0.9) this.onEvent?.({ type: 'bounce', speed: vn, p });
      this.onGround = false;
    } else {
      this.resolve(0, 1, 0, null, 0, 0.42);
      v.y = 0;
      this.onGround = true;
    }
    if (this.onGround) {
      const s = Math.hypot(v.x, v.z);
      if (s > 1e-4) {
        const dec = Math.min(s, 1.35 * this.rollDrag * dt);
        v.x -= (v.x / s) * dec;
        v.z -= (v.z / s) * dec;
        // Keep rolling without slipping while the grass brakes the ball.
        w.x += (v.z / BALL_R - w.x) * Math.min(1, 6 * dt);
        w.z += (-v.x / BALL_R - w.z) * Math.min(1, 6 * dt);
      }
      w.y *= Math.exp(-1.1 * dt);
    }
  }

  private collideFrame(): void {
    const { p } = this;
    const reach = BALL_R + POST_R;
    if (Math.abs(p.z) > reach) return;
    if (p.y < BAR_Y + reach) {
      for (let side = -1; side <= 1; side += 2) {
        const dx = p.x - side * POST_X;
        const cy = Math.min(p.y, BAR_Y);
        this.collideRod(dx, p.y - cy, p.z, reach, 'post');
      }
    }
    if (Math.abs(p.x) < POST_X + reach) {
      const cx = Math.max(-POST_X, Math.min(POST_X, p.x));
      this.collideRod(p.x - cx, p.y - BAR_Y, p.z, reach, 'bar');
    }
  }

  private collideRod(dx: number, dy: number, dz: number, reach: number, type: 'post' | 'bar'): void {
    const d = Math.hypot(dx, dy, dz);
    if (d >= reach || d < 1e-6) return;
    const nx = dx / d;
    const ny = dy / d;
    const nz = dz / d;
    this.p.x += nx * (reach - d);
    this.p.y += ny * (reach - d);
    this.p.z += nz * (reach - d);
    const speed = this.resolve(nx, ny, nz, null, 0.7, 0.18);
    if (speed > 0.6) this.onEvent?.({ type, speed, p: this.p });
  }

  private trackLine(): void {
    const { p, prev } = this;
    const inFrame = Math.abs(p.x) < POST_X && p.y < BAR_Y;
    if (!this.crossed && p.z <= 0 && prev.z > 0) {
      this.crossed = true;
      this.onEvent?.({ type: 'line', p, t: this.time });
    }
    if (!this.inMouth && p.z <= 0 && prev.z > 0 && inFrame) this.inMouth = true;
    else if (this.inMouth && p.z > 0) this.inMouth = false;
    if (!this.scored && this.inMouth && p.z < -BALL_R && Math.abs(p.x) < HALF_W + 0.05) {
      this.scored = true;
      this.onEvent?.({ type: 'goal', p, t: this.time });
    }
  }

  /** The net is a soft spring: it swallows the shot instead of bouncing it. */
  private collideNet(dt: number): void {
    const { p } = this;
    this.netPush.active = false;
    if (p.z > 0 || p.z < -NET_BOTTOM_D - 1.6) return;

    if (this.inMouth) {
      let deepest = 0;
      for (const plane of NET_PLANES) {
        const depth = plane.n.x * p.x + plane.n.y * p.y + plane.n.z * p.z - plane.c + BALL_R;
        if (depth <= 0) continue;
        this.softPush(plane.n, depth, -1, dt);
        if (depth > deepest) {
          deepest = depth;
          this.markNet(plane.n, depth, 1);
        }
      }
      if (deepest > 0) this.touchNet(true);
      return;
    }

    // Outside: find the shallowest face the ball is poking into.
    let best = -Infinity;
    let face: NetPlane | null = null;
    for (const plane of NET_PLANES) {
      const d = plane.n.x * p.x + plane.n.y * p.y + plane.n.z * p.z - plane.c;
      if (d > best) {
        best = d;
        face = plane;
      }
    }
    if (face && best < BALL_R && best > -0.9) {
      const depth = BALL_R - best;
      this.softPush(face.n, depth, 1, dt);
      this.markNet(face.n, depth, -1);
      this.touchNet(false);
    }
  }

  private softPush(n: V3, depth: number, sign: number, dt: number): void {
    const { v } = this;
    const vn = v.x * n.x + v.y * n.y + v.z * n.z;
    const k = 1150 * depth;
    const c = 26 * vn;
    const a = (sign * k - c) * dt;
    v.x += n.x * a;
    v.y += n.y * a;
    v.z += n.z * a;
    // Mesh drag along the net.
    const drag = Math.exp(-7 * dt);
    const vn2 = v.x * n.x + v.y * n.y + v.z * n.z;
    v.x = n.x * vn2 + (v.x - n.x * vn2) * drag;
    v.y = n.y * vn2 + (v.y - n.y * vn2) * drag;
    v.z = n.z * vn2 + (v.z - n.z * vn2) * drag;
  }

  /** `side` is 1 from inside the goal and -1 from outside. */
  private markNet(n: V3, depth: number, side: number): void {
    this.netPush.active = true;
    this.netPush.depth = depth;
    copy3(this.netPush.p, this.p);
    this.netPush.n.x = n.x * side;
    this.netPush.n.y = n.y * side;
    this.netPush.n.z = n.z * side;
  }

  private touchNet(inside: boolean): void {
    if (this.netTouched) return;
    this.netTouched = true;
    this.onEvent?.({ type: 'net', speed: this.speed(), p: this.p, inside });
  }

  private collideCapsules(dt: number): void {
    const { p } = this;
    for (const c of this.capsules) {
      const cool = this.hitCooldown.get(c) ?? 0;
      if (cool > 0) this.hitCooldown.set(c, cool - dt);
      const abx = c.b.x - c.a.x;
      const aby = c.b.y - c.a.y;
      const abz = c.b.z - c.a.z;
      const l2 = abx * abx + aby * aby + abz * abz;
      let t = 0;
      if (l2 > 1e-8) {
        t = ((p.x - c.a.x) * abx + (p.y - c.a.y) * aby + (p.z - c.a.z) * abz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
      }
      const dx = p.x - (c.a.x + abx * t);
      const dy = p.y - (c.a.y + aby * t);
      const dz = p.z - (c.a.z + abz * t);
      const d = Math.hypot(dx, dy, dz);
      const reach = c.r + BALL_R;
      if (d >= reach || d < 1e-6) continue;
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      p.x += nx * (reach - d);
      p.y += ny * (reach - d);
      p.z += nz * (reach - d);
      contact.x = p.x - nx * BALL_R;
      contact.y = p.y - ny * BALL_R;
      contact.z = p.z - nz * BALL_R;
      const speed = this.resolve(nx, ny, nz, c.v, c.e, c.mu);
      if (speed > 0.4 && cool <= 0) {
        this.hitCooldown.set(c, 0.25);
        this.onEvent?.({ type: 'hit', speed, p: contact, capsule: c });
      }
    }
  }
}
