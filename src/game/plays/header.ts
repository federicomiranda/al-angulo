import { headerView } from '../../camera/director';
import { clamp, lerp, type V3 } from '../../core/math';
import { actionOf } from '../../input/keys';
import { BALL_R, POST_X } from '../../physics/constants';
import type { Stage } from '../stage';

interface Spot2 {
  x: number;
  y: number;
}

/** What the forehead does with the ball, once the player has aimed and timed it. */
export interface HeaderShot {
  target: Spot2;
  /** m/s */
  speed: number;
  /** Real seconds away from the perfect moment: negative is early. */
  timing: number;
  /** 0..1 */
  quality: number;
}

/** Real seconds around the perfect moment that still count as clean. */
const CLEAN = 0.075;
/** Further than this from the moment there is no contact at all. */
export const LATE = 0.26;
const EARLY = 0.45;
/** Real seconds that the ring takes to close, and how slow the world goes meanwhile. */
export const RING_TIME = 1.35;
export const RING_PACE = 0.27;

/** Corners of the goal for a swipe, and the limits of a tap. */
const SIDE = POST_X - 0.42;
const REACH = { x: POST_X - 0.2, low: 0.2, high: 2.22 };

export const intoGoal = (p: Spot2): Spot2 => ({ x: clamp(p.x, -REACH.x, REACH.x), y: clamp(p.y, REACH.low, REACH.high) });

/** Corner that a swipe points at. */
export function swipeTarget(dx: number, dy: number): Spot2 {
  const x = Math.abs(dx) < Math.abs(dy) * 0.42 ? 0 : Math.sign(dx) * SIDE;
  // Sideways swipes stay low, where headers hurt the most.
  return { x, y: dy < -Math.abs(dx) * 0.35 ? 1.95 : 0.45 };
}

/**
 * No dice here: a clean contact goes exactly where it was aimed. Too soon and
 * the forehead gets under the ball, so it climbs; too late and it falls short.
 * `cross` (0..1) is how good the delivery was, and only adds pace.
 */
export function headBall(aim: Spot2, timing: number, cross: number): HeaderShot {
  const off = clamp((Math.abs(timing) - CLEAN) / (timing < 0 ? EARLY - CLEAN : LATE - CLEAN));
  const y = aim.y + (timing < 0 ? 2.3 : -1.2) * off;
  return {
    target: { x: aim.x * (1 - 0.4 * off), y: Math.max(BALL_R, y) },
    speed: lerp(17.5, 9.5, off) * lerp(0.88, 1.05, clamp(cross)),
    timing,
    quality: 1 - off,
  };
}

export const timingName = (s: HeaderShot): string => (s.quality > 0.98 ? '¡Justo!' : s.quality > 0.55 ? (s.timing < 0 ? 'Apenas antes' : 'Apenas tarde') : s.timing < 0 ? 'Muy temprano' : 'Muy tarde');

/**
 * The header of the game: a ring closes on the ball, and one tap on the goal
 * (or a swipe towards a corner) chooses both where it goes and how clean it is.
 */
export class HeaderControl {
  /** Real seconds left for the perfect moment. Negative once it has passed. */
  left = 0;
  shot: HeaderShot | null = null;
  private on = false;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private aim: Spot2 | null = null;
  private cross = 0.5;
  private from: Spot2 | null = null;
  private swiped = false;
  private pressed = 0;

  constructor(private readonly stage: Stage) {}

  get active(): boolean {
    return this.on;
  }

  /** `at` is where the forehead will meet the ball. */
  begin(at: V3, from: { x: number; z: number }, cross: number, hint: string | null): void {
    const { stage } = this;
    this.on = true;
    this.at = at;
    this.cross = cross;
    this.shot = null;
    this.aim = null;
    this.from = null;
    this.left = RING_TIME;
    stage.director.set(headerView(stage.engine, at, from), 0.42);
    stage.hud.hint(hint);
    stage.input.use({
      start: (x, y) => {
        this.from = { x, y };
        this.pressed = this.left;
        this.swiped = false;
        this.point(x, y);
        return true;
      },
      move: (path) => {
        const now = path[path.length - 1]!;
        if (!this.from || this.swiped || this.shot) return;
        const dx = now.x - this.from.x;
        const dy = now.y - this.from.y;
        if (Math.hypot(dx, dy) < 26) return;
        this.swiped = true;
        this.aim = swipeTarget(dx, dy);
        // The finger set off a moment before it could be read as a swipe.
        this.hit(0.045);
      },
      end: () => {
        // The moment is when the finger landed, not when it left.
        if (this.from && !this.swiped) this.hit(this.pressed - this.left);
        this.from = null;
      },
      cancel: () => {
        this.from = null;
      },
      hover: (x, y) => this.point(x, y),
    });
    stage.keys.use({
      press: (code) => {
        const a = actionOf(code);
        if (a === 'ok') this.hit();
        else if (a !== 'left' && a !== 'right' && a !== 'up' && a !== 'down') return false;
        else this.aim ??= { x: 0, y: 1.1 };
        return true;
      },
    });
  }

  private point(x: number, y: number): void {
    const p = this.stage.pickGoal(x, y);
    if (p && !this.shot) this.aim = intoGoal(p);
  }

  /** Only the first touch near the moment counts: earlier ones just aim. `ago` is how long the hand has been on its way. */
  private hit(ago = 0): void {
    if (!this.on || this.shot || !this.aim) return;
    const timing = -this.left - ago;
    if (timing < -EARLY - 0.12) return;
    this.shot = headBall(this.aim, timing, this.cross);
    this.stage.hud.headed(timingName(this.shot), this.shot.quality > 0.55);
    this.stage.hud.hint(null);
    navigator.vibrate?.(this.shot.quality > 0.98 ? 22 : 10);
    if (this.shot.quality > 0.98) this.stage.audio.ring();
    else this.stage.audio.tap();
  }

  /** `left` in real seconds; the play owns the clock of the ball. */
  update(left: number, real: number): void {
    if (!this.on) return;
    this.left = left;
    const { stage } = this;
    const dx = stage.keys.axis('left', 'right');
    const dy = stage.keys.axis('down', 'up');
    if ((dx || dy) && this.aim && !this.shot) this.aim = intoGoal({ x: this.aim.x + dx * 6.5 * real, y: this.aim.y + dy * 4 * real });
    const c = stage.toScreen(this.at.x, this.at.y, this.at.z);
    const e = stage.toScreen(this.at.x, this.at.y + BALL_R, this.at.z);
    const mark = this.aim ? stage.toScreen(this.aim.x, this.aim.y, 0) : null;
    stage.hud.header({ ball: c, r: Math.max(17, Math.abs(e.y - c.y) * 1.25), k: clamp(left / RING_TIME), clean: Math.abs(left) < CLEAN, aim: mark, done: !!this.shot });
  }

  /** Plays the header from code: tests and bots. */
  force(aim: Spot2): void {
    this.aim = intoGoal(aim);
    this.hit();
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.stage.input.use(null);
    this.stage.keys.use(null);
    this.stage.hud.header(null);
  }
}
