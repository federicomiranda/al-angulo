import { clamp, lerp, smoothstep, type V3 } from '../core/math';
import { BALL_R } from '../physics/constants';
import type { ClipName } from './pose';
import { HIP_TO_HAND, HIP_Y, type Toy } from './toy';

type State = 'ready' | 'dive' | 'landed' | 'hold';

/** Standing hip height in the ready crouch. */
const READY_Y = HIP_Y - 0.13;
const LYING_Y = 0.3;
/** Longest dive, take-off to landing, in seconds. */
const MAX_HANG = 0.78;

/**
 * Moves a keeper toy: shuffle, take-off, flight and landing. The dive tilts
 * the body around the hips so the gloves travel towards the target point.
 */
export class KeeperBody {
  state: State = 'ready';
  /** 0..1, how stretched the keeper was at first contact. */
  reach = 0;
  homeX = 0;
  z = 0.35;
  /** Depth where the keeper wants to be while waiting. */
  homeZ = 0.35;
  /** 1 for everybody: more for whoever trained their reflexes. */
  span = 1;

  private t = 0;
  private dur = 0.4;
  private delay = 0;
  private from = { x: 0, y: READY_Y };
  private to = { x: 0, y: READY_Y };
  private tilt = 0;
  private tiltTo = 0;
  private x = 0;
  private y = READY_Y;
  private speed = 5;
  private kind: 'side' | 'up' | 'low' = 'up';
  private fall = 0;
  private slide = 0;

  constructor(
    readonly toy: Toy,
    /** How the keeper stands while waiting. */
    private readonly stance: ClipName = 'keeperReady',
  ) {}

  reset(x: number, z = 0.35): void {
    this.state = 'ready';
    this.homeX = x;
    this.x = x;
    this.y = READY_Y;
    this.z = this.homeZ = z;
    this.tilt = this.tiltTo = 0;
    this.reach = 0;
    this.t = 0;
    this.toy.place(x, z, 0);
    this.toy.mood = 'smile';
    this.toy.brow = 0.5;
    this.toy.play(this.stance, { at: Math.random() }).snap();
  }

  /** Takes over a keeper that is already on the pitch and walks it home: nobody jumps from place to place. */
  adopt(x: number, z = 0.35): void {
    const g = this.toy.group;
    this.state = 'ready';
    this.homeX = x;
    this.homeZ = z;
    this.x = g.position.x;
    this.z = g.position.z;
    this.y = READY_Y;
    this.tilt = this.tiltTo = 0;
    this.reach = 0;
    this.t = 0;
    this.toy.mood = 'smile';
    if (this.toy.playing !== this.stance) this.toy.play(this.stance);
  }

  get diving(): boolean {
    return this.state !== 'ready';
  }

  /** Aims the gloves at (tx, ty). `speed` is how fast the hips can travel. */
  dive(tx: number, ty: number, speed: number, delay = 0): void {
    if (this.state !== 'ready') return;
    this.state = 'dive';
    this.t = 0;
    this.delay = delay;
    this.speed = speed;
    this.from = { x: this.x, y: this.y };
    this.setTarget(tx, ty);
    this.toy.mood = 'open';
    const up = ty < 1.35 ? 'chest' : 'diveUp';
    const clip = this.kind === 'low' ? 'smother' : this.kind === 'up' ? up : tx > this.from.x ? 'diveL' : 'diveR';
    this.toy.play(clip, { stiffness: 26 });
  }

  /** Cancels a take-off that has barely started, so the next dive can go elsewhere. */
  redirect(): void {
    if (this.state !== 'dive') return;
    this.state = 'ready';
    this.y = READY_Y;
    this.tilt = this.tiltTo = 0;
  }

  /** Small correction in mid-air, limited by what the legs already decided. */
  adjust(tx: number, ty: number, share: number): void {
    if (this.state !== 'dive' || this.kind !== 'side') return;
    const prev = { ...this.to };
    const tilt = this.tiltTo;
    const { dur } = this;
    this.setTarget(tx, ty);
    if (this.kind !== 'side') this.kind = 'side';
    this.to.x = lerp(prev.x, this.to.x, share);
    this.to.y = lerp(prev.y, this.to.y, share);
    this.tiltTo = lerp(tilt, this.tiltTo, share);
    this.dur = Math.max(dur, this.dur);
  }

  /**
   * Stretches a dive that would arrive too soon, so the gloves meet the ball
   * instead of dropping under it. `left` is the ball's time to the gloves.
   */
  pace(left: number): void {
    if (this.state !== 'dive') return;
    const p = clamp(this.t / this.dur);
    const rest = Math.max(0, this.delay) + (1 - p) * this.dur;
    if (left <= rest || p > 0.96) return;
    // Nobody hangs in the air for ever: very early dives still land early.
    const dur = Math.min((left - Math.max(0, this.delay)) / (1 - p), MAX_HANG);
    if (dur <= this.dur) return;
    this.dur = dur;
    this.t = p * dur;
  }

  private setTarget(tx: number, ty: number): void {
    const dx = tx - this.from.x;
    const s = Math.sign(dx) || 1;
    const side = Math.abs(dx);
    if (side < 0.62) {
      this.tiltTo = -s * side * 0.25;
      if (ty < 0.85) {
        this.kind = 'low';
        this.to = { x: tx, y: READY_Y };
      } else {
        this.kind = 'up';
        this.to = { x: tx, y: clamp(ty - HIP_TO_HAND + 0.06, HIP_Y - 0.05, HIP_Y + 0.62) };
      }
    } else {
      this.kind = 'side';
      // Flatter for wide and low balls, more upright for high ones.
      const flat = smoothstep(0.5, 2.4, side) * lerp(1.52, 0.98, smoothstep(0.5, 2.2, ty)) + (ty < 0.9 ? 0.28 : 0);
      const a = clamp(flat, 0.35, 1.55);
      this.tiltTo = -s * a;
      const hx = tx - s * Math.sin(a) * HIP_TO_HAND;
      const hy = ty - Math.cos(a) * HIP_TO_HAND;
      this.to = {
        x: this.from.x + clamp(hx - this.from.x, -2.45 * this.span, 2.45 * this.span),
        y: clamp(hy, LYING_Y, HIP_Y + 0.72),
      };
    }
    const travel = Math.hypot(this.to.x - this.from.x, (this.to.y - this.from.y) * 0.8);
    this.dur = clamp(travel / this.speed, 0.17, 0.75);
  }

  /** Grabs the ball and stays with it. */
  hold(): void {
    if (this.state === 'hold') return;
    if (this.kind !== 'side' && this.state !== 'landed') this.toy.play('hug', { stiffness: 18 });
    if (this.state === 'ready') this.toy.play('hug', { stiffness: 18 });
    this.held = true;
  }
  held = false;

  /** Side steps while waiting, following the ball with the eyes. */
  shuffle(x: number, dt: number, speed = 1.6): void {
    if (this.state !== 'ready') return;
    const d = clamp(x - this.x, -speed * dt, speed * dt);
    this.x += d;
  }

  lookAt(b: V3): void {
    const head = this.toy.group.position;
    this.toy.gaze.x = clamp((b.x - head.x) / 3, -1, 1);
    this.toy.gaze.y = clamp((b.y - 1.3) / 3, -1, 1);
  }

  /** Stretch of the arms right now, for "fingertip" drama. */
  get extension(): number {
    return this.state === 'dive' ? clamp(this.t / this.dur) * clamp(Math.abs(this.to.x - this.from.x) / 1.6) : 0;
  }

  update(dt: number): void {
    if (this.state === 'ready') {
      this.z += clamp(this.homeZ - this.z, -3.2 * dt, 3.2 * dt);
      const g = this.toy.group;
      g.rotation.y -= Math.atan2(Math.sin(g.rotation.y), Math.cos(g.rotation.y)) * Math.min(1, 8 * dt);
    } else if (this.state === 'dive') {
      if (this.delay > 0) {
        this.delay -= dt;
      } else {
        this.t += dt;
        const p = clamp(this.t / this.dur);
        // Explosive take-off that loses speed on the way.
        const e = 1 - Math.pow(1 - p, 1.75);
        const hop = this.kind === 'side' ? Math.sin(p * Math.PI) * 0.12 : 0;
        this.x = lerp(this.from.x, this.to.x, e);
        this.y = Math.max(LYING_Y, lerp(this.from.y, this.to.y, e) + hop);
        this.tilt = this.tiltTo * smoothstep(0, 0.85, p);
        if (p >= 1) {
          this.state = 'landed';
          this.fall = 0.4;
          this.slide = this.kind === 'side' ? Math.sign(this.to.x - this.from.x) * 1.3 : 0;
        }
      }
    } else if (this.state === 'landed') {
      const floor = this.kind === 'side' ? LYING_Y : this.kind === 'low' ? READY_Y : HIP_Y - 0.06;
      if (this.y > floor) {
        this.fall += 9.81 * dt;
        this.y = Math.max(floor, this.y - this.fall * dt);
      }
      if (this.kind === 'side') {
        this.tilt += (Math.sign(this.tiltTo) * 1.52 - this.tilt) * Math.min(1, 6 * dt);
        this.slide *= Math.exp(-4 * dt);
        this.x += this.slide * dt;
      }
    }
    this.apply();
  }

  /** Places the group so the tilt pivots on the hips, not on the feet. */
  private apply(): void {
    const g = this.toy.group;
    const lift = this.state === 'ready' ? 0 : this.kind === 'low' ? 0 : this.y - HIP_Y;
    if (this.state === 'ready' || this.kind !== 'side') {
      g.position.set(this.x, Math.max(0, lift), this.z);
      g.rotation.z = this.kind === 'up' && this.state !== 'ready' ? this.tilt : 0;
      return;
    }
    g.rotation.z = this.tilt;
    g.position.set(this.x + Math.sin(this.tilt) * HIP_Y, this.y - Math.cos(this.tilt) * HIP_Y, this.z);
  }

  /** Where the ball rests when it is caught. */
  grip(out: V3, handL: V3, handR: V3): V3 {
    out.x = (handL.x + handR.x) / 2;
    out.y = Math.max(BALL_R, (handL.y + handR.y) / 2);
    out.z = (handL.z + handR.z) / 2 + 0.14;
    return out;
  }
}

export interface KeeperSkill {
  /** Seconds until the keeper starts moving. */
  reaction: number;
  /** Seconds before the ball arrives when the dive starts. */
  commit: number;
  /** Hip speed in m/s. */
  speed: number;
  /** Reading error in metres. */
  error: number;
  /** 0..1, how much of the curl the keeper sees coming. */
  readCurve: number;
  /** Chance of picking a side before the kick, in penalties. */
  guess: number;
  /** Chance of holding a comfortable ball. */
  hold: number;
}

/** Maps a 0..1 difficulty to a full set of abilities. */
export function keeperSkill(level: number): KeeperSkill {
  const k = clamp(level);
  return {
    reaction: lerp(0.4, 0.17, k),
    commit: lerp(0.35, 0.52, k),
    speed: lerp(3.5, 6.2, k),
    error: lerp(0.72, 0.13, k),
    readCurve: lerp(0.12, 0.86, k),
    guess: lerp(0.62, 0.4, k),
    hold: lerp(0.3, 0.62, k),
  };
}
