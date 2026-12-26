import { clamp, lerp, v3, type V3 } from '../core/math';
import { MAX_SIDE_SPIN } from '../physics/constants';

/**
 * The two-step kick shared by penalties, free kicks and passes.
 *
 * Step 1 gives an `Aim`: where the kick points and how hard it goes.
 * Step 2 gives a `Strike`: the spot of the ball the boot meets.
 * `launchKick` turns both into a velocity and a spin, always the same way: no
 * help, no luck. What the preview shows is what the ball does.
 */
export interface Aim {
  /** 0..1, shown to the player as 0-100. */
  power: number;
  /** Radians from the base direction of the play. Positive goes right. */
  az: number;
}

/** Contact point seen from behind the ball: -1..1, +x right and +y up. */
export interface Strike {
  x: number;
  y: number;
}

export interface ShotStats {
  power: number;
  curl: number;
  /** Steadier leg in the red zone. */
  precision: number;
}

export const BASE_STATS: ShotStats = { power: 1, curl: 1, precision: 1 };

/** Power above this makes the aim tremble. */
export const RED_ZONE = 0.9;
/** Weaker pulls are read as a change of mind. */
export const MIN_POWER = 0.06;
/** The boot cannot hit the very edge of the ball. */
export const STRIKE_REACH = 0.94;

const DEG = Math.PI / 180;

/**
 * Metres per second at the boot. The same scale for shots and passes. A
 * stronger leg shows at the top of the meter: soft kicks feel the same.
 */
export const kickSpeed = (power: number, stats: ShotStats = BASE_STATS): number => (7 + 26 * clamp(power)) * lerp(1, stats.power, clamp(power));

/**
 * Launch angle for a contact height, straight lines all the way: every bit
 * lower lifts the same. The middle is a drive and the top hugs the grass.
 */
export function loftOf(y: number): number {
  const v = clamp(y, -1, 1);
  return (v >= 0 ? lerp(8, 0.5, v) : lerp(8, 35, -v)) * DEG;
}

/** Horizontal unit vector of a direction. Yaw 0 looks at the goal (-z), positive turns right (+x). */
export const heading = (yaw: number): { x: number; z: number } => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });
export const yawOf = (dx: number, dz: number): number => Math.atan2(dx, -dz);

export interface Spin {
  /** Topspin in rad/s: positive makes the ball dip. */
  top: number;
  /** Positive bends the ball to the left. */
  side: number;
}

/** The very middle is dry, so a clean hit flies straight. */
const DRY = 0.06;

/**
 * Hitting the right side of the ball bends it left, and the other way round.
 * Balls struck from below roll forward in the air and dip after the wall,
 * except at the very bottom, where they float like a chip.
 */
export function spinOf(s: Strike, stats: ShotStats = BASE_STATS): Spin {
  const side = Math.sign(s.x) * clamp((Math.abs(s.x) - DRY) / (1 - DRY)) * MAX_SIDE_SPIN * stats.curl;
  const top = s.y >= 0 ? lerp(12, 50, clamp(s.y)) : 12 + 32 * Math.sin(Math.PI * clamp(-s.y * 0.95));
  return { top, side };
}

export const spinVector = (yaw: number, s: Spin): V3 => {
  const d = heading(yaw);
  // up x d is the topspin axis.
  return v3(d.z * s.top, s.side, -d.x * s.top);
};

export const velocity = (yaw: number, loft: number, speed: number): V3 => {
  const d = heading(yaw);
  return v3(d.x * Math.cos(loft) * speed, Math.sin(loft) * speed, d.z * Math.cos(loft) * speed);
};

export interface Kick {
  v: V3;
  w: V3;
  speed: number;
  yaw: number;
  loft: number;
  spin: Spin;
  aim: Aim;
  strike: Strike;
}

/** `base` is the yaw the camera looks along when the aim is centred. */
export function launchKick(aim: Aim, strike: Strike, base: number, stats: ShotStats = BASE_STATS): Kick {
  const yaw = base + aim.az;
  const loft = loftOf(strike.y);
  const speed = kickSpeed(aim.power, stats);
  const spin = spinOf(strike, stats);
  return { v: velocity(yaw, loft, speed), w: spinVector(yaw, spin), speed, yaw, loft, spin, aim, strike };
}

/**
 * The price of the red zone: the leg trembles and the aim swings, in plain
 * sight, until the player lets go. Radians to add at a given second.
 */
export function tremble(power: number, t: number, stats: ShotStats = BASE_STATS): number {
  const wild = clamp((power - RED_ZONE) / (1 - RED_ZONE));
  return (wild * 0.05 * (Math.sin(t * 7.3) + 0.45 * Math.sin(t * 12.1 + 1))) / stats.precision;
}

// Step 1: the pull ------------------------------------------------------------

export interface PullSpace {
  width: number;
  height: number;
}

export interface Pull {
  power: number;
  /** -1..1, how far to the side the finger has gone. */
  side: number;
  /** Pulling back like a slingshot, or pushing towards the target. */
  mode: 'pull' | 'push';
  /** Screen vector from the start, for drawing the band. */
  dx: number;
  dy: number;
}

/** Pixels of finger travel for full power, given where the finger landed. */
export function pullLength(space: PullSpace, startY: number): number {
  const ideal = clamp(Math.min(space.width, space.height) * 0.46, 130, 250);
  // Near the bottom edge there is less room to pull: the scale shrinks with it.
  return clamp(space.height - startY - 18, Math.min(110, ideal), ideal);
}

/** Pixels of sideways travel that swing the aim from the centre to its limit. */
export const sideLength = (space: PullSpace): number => clamp(Math.min(space.width, space.height) * 0.34, 110, 210);

/**
 * Reads the drag of step 1. Up and down is power, left and right is aim, and
 * the two never disturb each other. Pulled back, the aim is mirrored, exactly
 * like the elastic band of a slingshot.
 */
export function readPull(start: { x: number; y: number }, now: { x: number; y: number }, space: PullSpace, locked?: Pull['mode']): Pull {
  const dx = now.x - start.x;
  const dy = now.y - start.y;
  const mode = locked ?? (dy < -Math.abs(dx) * 0.35 ? 'push' : 'pull');
  const travel = mode === 'pull' ? dy : -dy;
  const full = mode === 'pull' ? pullLength(space, start.y) : pullLength(space, 0);
  // A few pixels of slack so the meter starts from a clean zero.
  const power = clamp((travel - 8) / (full - 8));
  const side = clamp(((mode === 'pull' ? -1 : 1) * dx) / sideLength(space), -1, 1);
  return { power, side, mode, dx, dy };
}

/** Softer near the centre, so fine corrections are easy. */
export const sideToAngle = (side: number, max: number): number => Math.sign(side) * Math.pow(Math.abs(side), 1.12) * max;

// Step 2: the spot on the ball ------------------------------------------------

export function readStrike(px: number, py: number, ball: { x: number; y: number; r: number }): Strike {
  let x = (px - ball.x) / ball.r;
  let y = -(py - ball.y) / ball.r;
  const d = Math.hypot(x, y);
  if (d > STRIKE_REACH) {
    x *= STRIKE_REACH / d;
    y *= STRIKE_REACH / d;
  }
  return { x, y };
}

export type KickStyle = 'globo' | 'colocado' | 'seco' | 'rasante' | 'tresDedos';

/** Which leg swing suits a strike. The kicker is right-footed. */
export function styleOf(s: Strike): KickStyle {
  if (s.x < -0.42) return 'tresDedos';
  if (s.x > 0.42) return 'colocado';
  if (s.y < -0.45) return 'globo';
  if (s.y > 0.4) return 'rasante';
  return 'seco';
}

/** Names what the player is about to do, in two or three words. */
export function describeStrike(s: Strike): string {
  const height = s.y < -0.62 ? 'Globo' : s.y < -0.2 ? 'Con altura' : s.y <= 0.24 ? 'Seco' : s.y < 0.62 ? 'Bajo' : 'Al ras';
  if (Math.abs(s.x) < 0.16) return height;
  return `${height}, dobla a la ${s.x > 0 ? 'izquierda' : 'derecha'}`;
}

export function describePower(p: number): string {
  if (p > RED_ZONE) return 'Bombazo';
  if (p > 0.68) return 'Fuerte';
  if (p > 0.4) return 'Media';
  return 'Suave';
}
