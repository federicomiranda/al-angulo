import { clamp, lerp, v3, type V3 } from '../core/math';
import { MAX_SIDE_SPIN } from '../physics/constants';
import { flyTo } from '../physics/solver';

/**
 * The two-step kick shared by penalties, free kicks and passes.
 *
 * Step 1 gives an `Aim`: where the kick points and how hard it goes.
 * Step 2 gives a `Strike`: the spot of the ball the boot meets.
 * `launchKick` turns both into a velocity and a spin, always the same way.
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
  precision: number;
}

export const BASE_STATS: ShotStats = { power: 1, curl: 1, precision: 1 };

/** Power above this starts to spray the shot. */
export const RED_ZONE = 0.9;
/** Weaker pulls are read as a change of mind. */
export const MIN_POWER = 0.06;
/** The boot cannot hit the very edge of the ball. */
export const STRIKE_REACH = 0.94;

const DEG = Math.PI / 180;

/** Metres per second at the boot. The same scale for shots and passes. */
export const kickSpeed = (power: number, stats: ShotStats = BASE_STATS): number => (7 + 26 * clamp(power)) * lerp(1, stats.power, 0.8);

/**
 * Launch angle for a contact height. Under the ball lifts it, the middle is a
 * flat drive and the top keeps it on the grass.
 */
export function loftOf(y: number): number {
  const v = clamp(y, -1, 1);
  if (v >= 0) return lerp(7.5, 0.5, Math.pow(v, 0.8)) * DEG;
  return (7.5 + 25.5 * Math.pow(-v, 1.2)) * DEG;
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

/** Hitting the right side of the ball bends it left, and the other way round. */
export function spinOf(s: Strike, stats: ShotStats = BASE_STATS): Spin {
  const bend = Math.sign(s.x) * Math.pow(clamp(Math.abs(s.x)), 1.15);
  // The middle has a small dead zone: a clean hit is a dry one.
  const side = Math.abs(s.x) < 0.07 ? 0 : bend * MAX_SIDE_SPIN * stats.curl;
  const top = s.y >= 0 ? lerp(2, 44, s.y) : lerp(2, 9, clamp(-s.y));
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

export interface KickError {
  yaw: number;
  loft: number;
  /** Relative change of speed. */
  speed: number;
}

/** `base` is the yaw the camera looks along when the aim is centred. */
export function launchKick(aim: Aim, strike: Strike, base: number, stats: ShotStats = BASE_STATS, error: KickError = NO_ERROR): Kick {
  const yaw = base + aim.az + error.yaw;
  const loft = loftOf(strike.y) + error.loft;
  const speed = kickSpeed(aim.power, stats) * (1 + error.speed);
  const spin = spinOf(strike, stats);
  return { v: velocity(yaw, loft, speed), w: spinVector(yaw, spin), speed, yaw, loft, spin, aim, strike };
}
const NO_ERROR: KickError = { yaw: 0, loft: 0, speed: 0 };

/** Human error of a kick. Only the red zone and the edges of the ball hurt. */
export function kickError(aim: Aim, strike: Strike, stats: ShotStats, noise: () => number): KickError {
  const wild = clamp((aim.power - RED_ZONE) / (1 - RED_ZONE));
  const edge = clamp((Math.hypot(strike.x, strike.y) - 0.72) / 0.28);
  const k = (0.0042 + wild * 0.014 + edge * 0.005) / stats.precision;
  return { yaw: noise() * k, loft: noise() * k * 0.8 + (wild * 0.012) / stats.precision, speed: noise() * 0.008 };
}

const ROOF = 2.18;
const WIDE = 3.4;

/**
 * Gentle help near the frame: what would sail a little over or wide is pulled
 * back part of the way. Way over is still way over. Read in still air on
 * purpose, so beating the wind stays up to the player.
 */
export function assistShot(p0: V3, k: Kick): Kick {
  const still = v3();
  const end = flyTo(0, p0, k.v, k.w, still, undefined, 2.6);
  if (!end.hit) return k;
  const dist = Math.max(1, Math.hypot(end.x - p0.x, p0.z));
  let { yaw, loft } = k;
  const over = end.y - ROOF;
  if (over > 0) loft -= Math.atan((over - squash(over, 0.34)) / dist);
  const wide = Math.abs(end.x) - WIDE;
  if (wide > 0 && wide < 3) yaw -= (Math.sign(end.x) * (wide - squash(wide, 0.35))) / dist;
  if (yaw === k.yaw && loft === k.loft) return k;
  return { ...k, yaw, loft, v: velocity(yaw, loft, k.speed), w: spinVector(yaw, k.spin) };
}

/** Grows slower than its input, less so the further it gets. */
const squash = (v: number, k: number): number => v * lerp(k, 1, clamp(v / 4));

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
