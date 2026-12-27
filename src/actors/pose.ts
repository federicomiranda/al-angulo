import { clamp, lerp, smooth, TAU } from '../core/math';
import type { KickStyle } from '../input/kick';

export const JOINTS = [
  'hips',
  'spine',
  'head',
  'armL',
  'foreL',
  'armR',
  'foreR',
  'legL',
  'shinL',
  'footL',
  'legR',
  'shinR',
  'footR',
] as const;
export type Joint = (typeof JOINTS)[number];
export type E = readonly [number, number, number];

/** Joint angles in radians. `up` and `fwd` move the hips in metres and `reach` lengthens the arms, as a share. */
export type Pose = Partial<Record<Joint, E>> & { up?: number; fwd?: number; reach?: number };

/*
 * Conventions, with the character looking at +z and L on its own left (+x):
 * legs and arms swing forward with negative x; knees fold with positive x;
 * elbows fold with negative x; the spine leans forward with positive x;
 * the left arm opens with positive z and the right one with negative z;
 * toes point down with positive x, and turn outwards with y away from the body.
 * A foot is flat when hips + leg + shin + foot add up to zero in x.
 */
export const REST: Pose = {
  armL: [0.04, 0, 0.13],
  armR: [0.04, 0, -0.13],
  foreL: [-0.42, 0, -0.08],
  foreR: [-0.42, 0, 0.08],
};

export interface Clip {
  dur: number;
  loop?: boolean;
  /** Keeps the lowest sole on the grass; `up` lifts the body from there. */
  plant?: boolean;
  sample: (t: number) => Pose;
}

/** Numbers of a pose in a table: three per joint, and then `up`, `fwd` and `reach`. */
export const POSE_SIZE = JOINTS.length * 3 + 3;
/** Samples per second. Far more than anybody can see. */
const RATE = 120;

/**
 * A clip as a table of numbers. Each sample is worked out the first time it is
 * needed and kept, so a game that has warmed up moves everybody without
 * building a single object.
 */
export class Track {
  private readonly rows: number;
  private readonly data: Float32Array;
  private readonly ready: Uint8Array;

  constructor(private readonly clip: Clip) {
    // Some loops only close at the second turn.
    this.rows = Math.ceil(clip.dur * (clip.loop ? 2 : 1) * RATE) + 1;
    this.data = new Float32Array(this.rows * POSE_SIZE);
    this.ready = new Uint8Array(this.rows);
  }

  private row(i: number): number {
    const at = i * POSE_SIZE;
    if (this.ready[i]) return at;
    this.ready[i] = 1;
    const pose = this.clip.sample(Math.min(i / RATE, this.clip.dur * (this.clip.loop ? 2 : 1)));
    const { data } = this;
    JOINTS.forEach((j, k) => {
      const e = pose[j] ?? REST[j];
      if (e) data.set(e, at + k * 3);
    });
    data[at + POSE_SIZE - 3] = pose.up ?? 0;
    data[at + POSE_SIZE - 2] = pose.fwd ?? 0;
    data[at + POSE_SIZE - 1] = pose.reach ?? 0;
    return at;
  }

  read(t: number, out: Float32Array): void {
    const f = clamp(t * RATE, 0, this.rows - 1);
    const i = Math.min(this.rows - 2, Math.floor(f));
    const a = this.row(i);
    const b = this.row(i + 1);
    const { data } = this;
    for (let n = 0; n < POSE_SIZE; n++) out[n] = data[a + n]! + (data[b + n]! - data[a + n]!) * (f - i);
  }
}

export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const out: Pose = { up: lerp(a.up ?? 0, b.up ?? 0, k), fwd: lerp(a.fwd ?? 0, b.fwd ?? 0, k), reach: lerp(a.reach ?? 0, b.reach ?? 0, k) };
  for (const j of JOINTS) {
    const p = a[j] ?? REST[j];
    const q = b[j] ?? REST[j];
    if (!p && !q) continue;
    out[j] = [
      lerp(p?.[0] ?? 0, q?.[0] ?? 0, k),
      lerp(p?.[1] ?? 0, q?.[1] ?? 0, k),
      lerp(p?.[2] ?? 0, q?.[2] ?? 0, k),
    ];
  }
  return out;
}

const flip = (e: E | undefined): E | undefined => (e ? [e[0], -e[1], -e[2]] : undefined);
export function mirror(p: Pose): Pose {
  const out: Pose = { up: p.up, fwd: p.fwd, reach: p.reach };
  const put = (j: Joint, e: E | undefined): void => {
    if (e) out[j] = e;
  };
  put('hips', flip(p.hips));
  put('spine', flip(p.spine));
  put('head', flip(p.head));
  for (const part of ['arm', 'fore', 'leg', 'shin', 'foot'] as const) {
    put(`${part}L`, flip(p[`${part}R`]));
    put(`${part}R`, flip(p[`${part}L`]));
  }
  return out;
}

function keys(dur: number, frames: [number, Pose][], plant = false): Clip {
  return {
    dur,
    plant,
    sample: (t) => {
      let i = 0;
      while (i < frames.length - 1 && t >= frames[i + 1]![0]) i++;
      const a = frames[i]!;
      const b = frames[Math.min(i + 1, frames.length - 1)]!;
      const span = b[0] - a[0];
      return span <= 0 ? a[1] : mixPose(a[1], b[1], smooth((t - a[0]) / span));
    },
  };
}
const loop = (dur: number, sample: (phase: number) => Pose, plant = false): Clip => ({
  dur,
  loop: true,
  plant,
  sample: (t) => sample((t / dur) * TAU),
});

const s = Math.sin;
const c = Math.cos;

/** Seconds from the start of a kick clip until the boot meets the ball. */
export const KICK_CONTACT = 0.13;

/** A bent leg with the foot flat on the grass. `open` spreads it sideways, `turn` points the toes. */
function stand(side: 'L' | 'R', thigh: number, knee: number, open = 0, turn = 0, hips = 0): Pose {
  const m = side === 'L' ? 1 : -1;
  return {
    [`leg${side}`]: [-thigh, m * turn, m * open],
    [`shin${side}`]: [knee, 0, 0],
    [`foot${side}`]: [thigh - knee - hips, 0, -m * open],
  };
}

/** One leg of a running stride; `p` is its own phase. */
function stride(side: 'L' | 'R', p: number, reach: number, fold: number): Pose {
  const swing = Math.max(0, c(p));
  const back = Math.max(0, -s(p));
  return {
    [`leg${side}`]: [-0.22 - s(p) * reach, 0, 0],
    [`shin${side}`]: [0.24 + Math.pow(swing, 1.3) * fold + back * 0.2, 0, 0],
    [`foot${side}`]: [back * 0.62 - Math.max(0, s(p)) * 0.12, 0, 0],
  };
}

interface KickShape {
  /** Trunk at contact: negative leans back, positive goes over the ball. */
  lean: number;
  /** How far the leg is drawn back. */
  draw: number;
  /** Turn of the foot at contact: negative shows the instep's inside. */
  foot: number;
  /** Height of the leg after the ball has gone. */
  high: number;
  /** Positive wraps the leg across the body, negative opens it. */
  across: number;
  /** Little hop of the standing leg. */
  hop: number;
  /** Bend of the kicking knee in the follow-through. */
  bend: number;
}

/** Right-footed kick. The boot meets the ball at KICK_CONTACT seconds. */
function kick(k: KickShape): Clip {
  return keys(
    0.95,
    [
      [
        0,
        {
          hips: [0, 0.42, 0],
          spine: [0.1 + k.lean * 0.4, 0.3, 0.04],
          head: [0.16, -0.5, 0],
          legR: [0.72 * k.draw, 0, -0.12],
          shinR: [1.45 * k.draw, 0, 0],
          footR: [0.5, 0, 0],
          ...stand('L', 0.42, 0.44, 0.04),
          armL: [-0.75, 0, 1.2],
          armR: [0.85, 0, -0.5],
          foreL: [-0.35, 0, 0],
          foreR: [-0.7, 0, 0],
        },
      ],
      [
        KICK_CONTACT,
        {
          hips: [0, -0.1, 0],
          spine: [0.14 + k.lean, -0.12, 0.08],
          head: [0.24 - k.lean * 0.5, 0.1, 0],
          legR: [-0.36, k.foot * 0.35, -0.04],
          shinR: [0.26, 0, 0],
          footR: [0.42, k.foot, 0],
          ...stand('L', 0.1, 0.34, 0.1),
          armL: [-0.1, 0, 1.3],
          armR: [0.2, 0, -0.75],
          foreL: [-0.25, 0, 0],
          foreR: [-0.5, 0, 0],
        },
      ],
      [
        0.33,
        {
          up: k.hop,
          fwd: 0.1,
          hips: [-0.08, -0.45 - k.across * 0.5, 0],
          spine: [0.1 + k.lean * 1.3, 0.3 + k.across * 0.3, 0.12],
          head: [-0.04, 0.2, 0],
          legR: [-k.high, k.foot * 0.3, 0.12 + k.across * 0.5],
          shinR: [k.bend, 0, 0],
          footR: [0.5, k.foot * 0.6, 0],
          legL: [0.16, 0, 0.06],
          shinL: [0.16, 0, 0],
          footL: [k.hop > 0.03 ? 0.42 : 0.05, 0, 0],
          armL: [-0.7, 0, 0.95],
          armR: [0.85, 0, -0.85],
          foreL: [-0.5, 0, 0],
          foreR: [-0.4, 0, 0],
        },
      ],
      [
        0.62,
        {
          fwd: 0.14,
          hips: [0, -0.2, 0],
          spine: [0.16, 0.1, 0],
          head: [-0.1, 0.1, 0],
          ...stand('R', 0.5, 0.5, 0.04),
          legL: [0.28, 0, 0.05],
          shinL: [0.4, 0, 0],
          footL: [0.35, 0, 0],
          armL: [-0.3, 0, 0.55],
          armR: [0.4, 0, -0.5],
          foreL: [-0.7, 0, 0],
          foreR: [-0.7, 0, 0],
        },
      ],
      [0.95, { fwd: 0.12, spine: [0.1, 0, 0], head: [-0.06, 0, 0], ...stand('L', 0.2, 0.36, 0.1), ...stand('R', 0.3, 0.4, 0.1) }],
    ],
    true,
  );
}

const keeperArms = (a: number): Pose => ({
  armL: [-0.52 + s(a) * 0.05, 0, 0.6 + s(a) * 0.05],
  armR: [-0.52 + s(a) * 0.05, 0, -0.6 - s(a) * 0.05],
  foreL: [-0.95, 0, -0.1],
  foreR: [-0.95, 0, 0.1],
});

/**
 * Arms overhead go out and then up, like a goalpost: the head is a wide block
 * and nothing may cross it. `reach` is what the flight adds to their length.
 */
const overhead = (out: number, inward: number, reach: number): Pose => ({
  armL: [0, 0, Math.PI - out],
  armR: [0, 0, out - Math.PI],
  foreL: [0, 0, out + inward],
  foreR: [0, 0, -out - inward],
  reach,
});

const HOLD_HEAD: Pose = {
  armL: [-0.55, 0, 2.0],
  armR: [-0.55, 0, -2.0],
  foreL: [0, 0, 1.42],
  foreR: [0, 0, -1.42],
};
const HANDS_ON_HIPS: Pose = {
  armL: [0.35, 0, 0.72],
  armR: [0.35, 0, -0.72],
  foreL: [-0.55, 0, -1.25],
  foreR: [-0.55, 0, 1.25],
};

/** Full stretch towards the character's own left; the right one is its mirror. */
const DIVE: [number, Pose][] = [
  [
    0,
    {
      // Pushes off the near leg while the far one is still folding.
      spine: [0.1, 0, -0.2],
      head: [-0.1, 0, -0.15],
      armL: [-0.3, 0, 1.75],
      armR: [-0.4, 0, -1.5],
      foreL: [-0.3, 0, 0.5],
      foreR: [-0.4, 0, -0.6],
      legL: [-0.75, 0, 0.3],
      shinL: [1.15, 0, 0],
      legR: [-0.15, 0, -0.35],
      shinR: [0.35, 0, 0],
      footR: [0.5, 0, 0],
    },
  ],
  [
    0.16,
    {
      spine: [-0.06, 0, -0.06],
      head: [-0.22, 0, -0.1],
      ...overhead(0.62, 0.1, 0.3),
      legL: [-0.95, 0, 0.12],
      shinL: [1.35, 0, 0],
      footL: [0.4, 0, 0],
      legR: [0.12, 0, -0.2],
      shinR: [0.2, 0, 0],
      footR: [0.75, 0, 0],
    },
  ],
  [
    0.36,
    {
      spine: [-0.12, 0, 0.02],
      head: [-0.25, 0, -0.06],
      ...overhead(0.58, 0.16, 0.42),
      legL: [-0.55, 0, 0.08],
      shinL: [1.0, 0, 0],
      footL: [0.55, 0, 0],
      legR: [0.24, 0, -0.16],
      shinR: [0.42, 0, 0],
      footR: [0.75, 0, 0],
    },
  ],
];

export const CLIPS = {
  /** Weight on one leg, then on the other, breathing all along. */
  idle: loop(
    4.2,
    (a) => {
      const sway = s(a);
      const breath = s(a * 2);
      return {
        hips: [0, sway * 0.05, 0],
        spine: [0.1 + breath * 0.02, -sway * 0.04, -sway * 0.045],
        head: [-0.07 - breath * 0.02, s(a + 0.8) * 0.14, sway * 0.035],
        ...stand('L', 0.32 + sway * 0.08, 0.5 + sway * 0.12, 0.13, 0.2),
        ...stand('R', 0.22 - sway * 0.08, 0.46 - sway * 0.12, 0.13, 0.24),
        armL: [-0.02 + breath * 0.025, 0, 0.24 + breath * 0.025],
        armR: [0.1 - breath * 0.025, 0, -0.24 - breath * 0.025],
        foreL: [-0.78 + sway * 0.05, 0, -0.16],
        foreR: [-0.66 - sway * 0.05, 0, 0.16],
      };
    },
    true,
  ),

  /** One foot ahead, eyes on the ball, about to start the run-up. */
  ready: loop(
    1.5,
    (a) => ({
      hips: [0, 0.22, 0],
      spine: [0.17 + s(a) * 0.022, -0.1, 0],
      head: [0.03, -0.12, 0],
      ...stand('L', 0.4 + s(a) * 0.03, 0.46 + s(a) * 0.05, 0.08),
      ...stand('R', -0.06 + s(a) * 0.03, 0.4 + s(a) * 0.05, 0.1),
      armL: [-0.28, 0, 0.27 + s(a) * 0.03],
      armR: [0.26, 0, -0.27 - s(a) * 0.03],
      foreL: [-0.85, 0, -0.1],
      foreR: [-0.75, 0, 0.1],
    }),
    true,
  ),

  /** The wide stance before a free kick: a deep breath and still hands. */
  focus: loop(
    2.6,
    (a) => ({
      spine: [0.06 + s(a) * 0.028, 0, 0],
      head: [0.05 - s(a) * 0.03, 0, 0],
      ...stand('L', 0.2 + s(a) * 0.02, 0.32 + s(a) * 0.03, 0.23, 0.12),
      ...stand('R', 0.2 + s(a) * 0.02, 0.32 + s(a) * 0.03, 0.23, 0.12),
      armL: [0.06, 0, 0.3 + s(a) * 0.035],
      armR: [0.06, 0, -0.3 - s(a) * 0.035],
      foreL: [-0.34, 0, -0.06],
      foreR: [-0.34, 0, 0.06],
    }),
    true,
  ),

  /** On the toes, ready to go. */
  hop: loop(
    0.62,
    (a) => {
      const j = Math.abs(s(a / 2));
      return {
        up: j * 0.05,
        spine: [0.15, 0, 0],
        head: [-0.08, 0, 0],
        ...stand('L', 0.34 - j * 0.12, 0.56 - j * 0.22, 0.1),
        ...stand('R', 0.34 - j * 0.12, 0.56 - j * 0.22, 0.1),
        footL: [j * 0.3 - 0.2, 0, -0.1],
        footR: [j * 0.3 - 0.2, 0, 0.1],
        armL: [-0.25, 0, 0.26 + s(a) * 0.05],
        armR: [-0.25, 0, -0.26 - s(a) * 0.05],
        foreL: [-1.05, 0, -0.1],
        foreR: [-1.05, 0, 0.1],
      };
    },
    true,
  ),

  run: loop(
    0.48,
    (a) => ({
      up: s(a) * s(a) * 0.07,
      hips: [0, s(a) * 0.14, 0],
      spine: [0.26, -s(a) * 0.3, 0],
      head: [-0.16, s(a) * 0.14, 0],
      ...stride('L', a, 0.86, 1.35),
      ...stride('R', a + Math.PI, 0.86, 1.35),
      armL: [s(a) * 0.95, 0, 0.2],
      armR: [-s(a) * 0.95, 0, -0.2],
      foreL: [-1.45 + s(a) * 0.25, 0, -0.16],
      foreR: [-1.45 - s(a) * 0.25, 0, 0.16],
    }),
    true,
  ),

  /** One kick for each way of striking the ball. */
  kickSeco: kick({ lean: 0.04, draw: 1.1, foot: 0, high: 1.5, across: 0.1, hop: 0.07, bend: 0.12 }),
  kickGlobo: kick({ lean: -0.24, draw: 0.85, foot: -0.25, high: 1.3, across: 0, hop: 0, bend: 0.4 }),
  kickColocado: kick({ lean: -0.04, draw: 0.95, foot: -0.75, high: 1.25, across: 0.7, hop: 0.02, bend: 0.22 }),
  kickTresDedos: kick({ lean: 0.02, draw: 1, foot: 0.6, high: 1.2, across: 0.95, hop: 0.03, bend: 0.3 }),
  kickRasante: kick({ lean: 0.2, draw: 0.95, foot: -0.1, high: 0.85, across: 0.15, hop: 0, bend: 0.18 }),

  /** Jumps, arches and snaps the neck through the ball. */
  header: keys(
    0.9,
    [
      [0, { spine: [0.2, 0, 0], ...stand('L', 0.7, 1.1, 0.1), ...stand('R', 0.5, 1.0, 0.1), armL: [0.5, 0, 0.5], armR: [0.5, 0, -0.5], foreL: [-0.9, 0, 0], foreR: [-0.9, 0, 0] }],
      [
        0.16,
        {
          up: 0.3,
          spine: [-0.34, 0, 0],
          head: [-0.3, 0, 0],
          legL: [0.3, 0, 0.1],
          legR: [0.35, 0, -0.1],
          shinL: [0.95, 0, 0],
          shinR: [1.05, 0, 0],
          footL: [0.6, 0, 0],
          footR: [0.6, 0, 0],
          armL: [-0.9, 0, 0.9],
          armR: [-0.9, 0, -0.9],
          foreL: [-1.0, 0, 0],
          foreR: [-1.0, 0, 0],
        },
      ],
      [
        0.3,
        {
          up: 0.28,
          spine: [0.42, 0, 0],
          head: [0.34, 0, 0],
          legL: [-0.5, 0, 0.1],
          legR: [-0.4, 0, -0.1],
          shinL: [0.5, 0, 0],
          shinR: [0.6, 0, 0],
          footL: [0.4, 0, 0],
          footR: [0.4, 0, 0],
          armL: [0.5, 0, 0.8],
          armR: [0.5, 0, -0.8],
          foreL: [-0.9, 0, 0],
          foreR: [-0.9, 0, 0],
        },
      ],
      [0.55, { spine: [0.24, 0, 0], ...stand('L', 0.7, 1.1, 0.12), ...stand('R', 0.6, 1.0, 0.12) }],
      [0.9, { spine: [0.1, 0, 0], ...stand('L', 0.24, 0.4, 0.1), ...stand('R', 0.18, 0.36, 0.1) }],
    ],
    true,
  ),

  /** Stretched on the grass behind the wall. */
  lying: loop(3, (a) => ({
    spine: [0.05 + s(a) * 0.015, 0, 0.1],
    head: [0, 0, 0.3],
    legL: [-0.16, 0, 0.02],
    shinL: [0.3, 0, 0],
    legR: [-0.3, 0, 0.06],
    shinR: [0.5, 0, 0],
    footL: [0.4, 0, 0],
    footR: [0.4, 0, 0],
    armL: [0, 0, 2.3],
    foreL: [0, 0, 1.1],
    armR: [-0.5, 0, 0.1],
    foreR: [-0.9, 0, 0.3],
  })),

  /** Low, wide and on the balls of the feet. */
  keeperReady: loop(
    0.9,
    (a) => {
      const j = 0.5 - 0.5 * c(a * 2);
      return {
        up: j * 0.022,
        spine: [0.36 - j * 0.04, 0, s(a) * 0.05],
        head: [-0.28, 0, -s(a) * 0.05],
        ...stand('L', 0.66 - j * 0.1, 1.02 - j * 0.16, 0.25, 0.18),
        ...stand('R', 0.66 - j * 0.1, 1.02 - j * 0.16, 0.25, 0.18),
        ...keeperArms(a),
      };
    },
    true,
  ),

  /** Waiting for a penalty with the camera behind: back flat and head down, under the line to the ball. */
  keeperLow: loop(
    0.9,
    (a) => {
      const j = 0.5 - 0.5 * c(a * 2);
      return {
        spine: [1.12 + j * 0.03, 0, s(a) * 0.04],
        head: [-0.92, 0, -s(a) * 0.04],
        ...stand('L', 0.95 + j * 0.05, 1.5 + j * 0.08, 0.45, 0.4),
        ...stand('R', 0.95 + j * 0.05, 1.5 + j * 0.08, 0.45, 0.4),
        armL: [-1 + s(a) * 0.05, 0, 0.62 + s(a) * 0.05],
        armR: [-1 + s(a) * 0.05, 0, -0.62 - s(a) * 0.05],
        foreL: [-0.7, 0, -0.1],
        foreR: [-0.7, 0, 0.1],
      };
    },
    true,
  ),

  /** Tall and loose on the line, before the kicker starts. */
  keeperWait: loop(
    2.8,
    (a) => ({
      spine: [0.16 + s(a * 2) * 0.02, 0, s(a) * 0.05],
      head: [-0.12, s(a) * 0.1, 0],
      ...stand('L', 0.34 + s(a) * 0.1, 0.56 + s(a) * 0.16, 0.18, 0.15),
      ...stand('R', 0.34 - s(a) * 0.1, 0.56 - s(a) * 0.16, 0.18, 0.15),
      armL: [-0.18, 0, 0.36 + s(a * 2) * 0.03],
      armR: [-0.18, 0, -0.36 - s(a * 2) * 0.03],
      foreL: [-0.8, 0, -0.1],
      foreR: [-0.8, 0, 0.1],
    }),
    true,
  ),

  /** Hands where every wall player keeps them. */
  wall: loop(2.2, (a) => ({
    spine: [0.12 + s(a) * 0.015, 0, s(a) * 0.02],
    head: [0.02, s(a) * 0.1, 0],
    ...stand('L', 0.2, 0.36 + s(a) * 0.02, 0.07),
    ...stand('R', 0.2, 0.36 - s(a) * 0.02, 0.07),
    armL: [-0.56, 0, -0.1],
    armR: [-0.56, 0, 0.1],
    foreL: [-0.3, 0, -0.42],
    foreR: [-0.3, 0, 0.42],
  }), true),
  wallJump: keys(0.7, [
    [0, { up: -0.16, legL: [-0.7, 0, 0], legR: [-0.7, 0, 0], shinL: [1.2, 0, 0], shinR: [1.2, 0, 0], spine: [0.2, 0, 0] }],
    [
      0.12,
      {
        spine: [-0.06, 0, 0],
        head: [-0.2, 0, 0],
        armL: [-0.56, 0, -0.1],
        armR: [-0.56, 0, 0.1],
        foreL: [-0.3, 0, -0.42],
        foreR: [-0.3, 0, 0.42],
        legL: [0.15, 0, 0],
        legR: [0.15, 0, 0],
        shinL: [0.5, 0, 0],
        shinR: [0.5, 0, 0],
        footL: [0.6, 0, 0],
        footR: [0.6, 0, 0],
      },
    ],
    [0.7, { armL: [-0.56, 0, -0.1], armR: [-0.56, 0, 0.1], foreL: [-0.3, 0, -0.42], foreR: [-0.3, 0, 0.42] }],
  ]),

  /** Celebrations */
  jumpFist: loop(0.72, (a) => {
    const j = Math.max(0, s(a));
    return {
      up: j * 0.42,
      spine: [-0.12 * j, 0, 0],
      head: [-0.25 * j, 0, 0],
      armR: [-0.15, 0, -2.3 - j * 0.12],
      foreR: [0, 0, -0.75 + j * 0.05],
      armL: [-0.5, 0, 0.5],
      foreL: [-1.6, 0, 0],
      legL: [-0.25 + j * 0.45, 0, 0.1],
      legR: [-0.25 - j * 0.7, 0, -0.1],
      shinL: [0.5 + j * 0.6, 0, 0],
      shinR: [0.5 + j * 0.8, 0, 0],
      footL: [-0.25 + j * 0.8, 0, -0.1],
      footR: [-0.25 + j * 0.8, 0, 0.1],
    };
  }, true),
  /** Both hands up, bouncing under the cup. */
  lift: loop(0.75, (a) => {
    const j = Math.abs(s(a));
    return {
      up: j * 0.13,
      spine: [-0.1, 0, s(a) * 0.05],
      head: [-0.3, 0, 0],
      ...overhead(0.6, 0.45, 0.75),
      ...stand('L', 0.35 - j * 0.3, 0.6 - j * 0.45, 0.12),
      ...stand('R', 0.35 - j * 0.3, 0.6 - j * 0.45, 0.12),
    };
  }, true),
  plane: loop(0.5, (a) => ({
    up: s(a) * s(a) * 0.06,
    hips: [0, 0, s(a / 2) * 0.2],
    spine: [0.28, 0, 0],
    head: [-0.25, 0, 0],
    armL: [0, 0, 1.55],
    armR: [0, 0, -1.55],
    foreL: [0, 0, 0],
    foreR: [0, 0, 0],
    ...stride('L', a, 0.8, 1.2),
    ...stride('R', a + Math.PI, 0.8, 1.2),
  }), true),
  /** Hands behind the ears, facing the crowd. */
  ears: loop(1.1, (a) => ({
    up: Math.abs(s(a)) * 0.02,
    spine: [0.12, s(a / 2) * 0.35, 0],
    head: [-0.05, s(a / 2) * 0.35, s(a) * 0.08],
    ...stand('L', 0.22, 0.36, 0.18, 0.12),
    ...stand('R', 0.22, 0.36, 0.18, 0.12),
    armL: [-0.7, 0, 1.75],
    armR: [-0.7, 0, -1.75],
    foreL: [-0.2, 0, 1.72],
    foreR: [-0.2, 0, -1.72],
  }), true),
  dance: loop(0.96, (a) => ({
    up: Math.abs(s(a)) * 0.05,
    hips: [0, s(a) * 0.35, s(a) * 0.14],
    spine: [0.05, -s(a) * 0.35, -s(a) * 0.2],
    head: [0, s(a) * 0.2, s(a * 2) * 0.08],
    legL: [-0.35 - Math.max(0, s(a)) * 0.6, 0, 0.12],
    legR: [-0.35 - Math.max(0, -s(a)) * 0.6, 0, -0.12],
    shinL: [0.6 + Math.max(0, s(a)) * 0.6, 0, 0],
    shinR: [0.6 + Math.max(0, -s(a)) * 0.6, 0, 0],
    armL: [-1.0 - s(a) * 0.8, 0, 0.6],
    footL: [-0.25, 0, -0.12],
    footR: [-0.25, 0, 0.12],
    armR: [-1.0 + s(a) * 0.8, 0, -0.6],
    foreL: [-1.5, 0, 0],
    foreR: [-1.5, 0, 0],
  }), true),
  knees: keys(2.4, [
    [0, { up: -0.1, spine: [0.1, 0, 0] }],
    [
      0.28,
      {
        up: -0.4,
        spine: [-0.35, 0, 0],
        head: [-0.35, 0, 0],
        legL: [0.1, 0, 0.22],
        legR: [0.1, 0, -0.22],
        shinL: [1.75, 0, 0],
        shinR: [1.75, 0, 0],
        footL: [0.8, 0, 0],
        footR: [0.8, 0, 0],
        armL: [-1.2, 0, 1.35],
        armR: [-1.2, 0, -1.35],
        foreL: [-1.3, 0, 0],
        foreR: [-1.3, 0, 0],
      },
    ],
    [
      2.4,
      {
        up: -0.4,
        spine: [-0.42, 0, 0],
        head: [-0.45, 0, 0],
        legL: [0.1, 0, 0.22],
        legR: [0.1, 0, -0.22],
        shinL: [1.75, 0, 0],
        shinR: [1.75, 0, 0],
        footL: [0.8, 0, 0],
        footR: [0.8, 0, 0],
        armL: [-1.4, 0, 1.55],
        armR: [-1.4, 0, -1.55],
        foreL: [-1.1, 0, 0],
        foreR: [-1.1, 0, 0],
      },
    ],
  ]),

  /** Disappointment */
  headHold: keys(
    1.6,
    [
      [0, { ...stand('L', 0.2, 0.34, 0.1), ...stand('R', 0.16, 0.32, 0.1) }],
      [
        0.3,
        {
          spine: [0.16, 0, 0],
          head: [0.22, 0, 0],
          ...HOLD_HEAD,
          ...stand('L', 0.32, 0.5, 0.12),
          ...stand('R', 0.28, 0.48, 0.12),
        },
      ],
      [
        1.6,
        {
          spine: [0.3, 0.12, 0],
          head: [0.3, -0.15, 0],
          ...HOLD_HEAD,
          ...stand('L', 0.44, 0.66, 0.13),
          ...stand('R', 0.36, 0.6, 0.13),
        },
      ],
    ],
    true,
  ),
  /** Hands on the hips and eyes on the grass. */
  slump: keys(
    1.4,
    [
      [0, { ...stand('L', 0.2, 0.34, 0.1), ...stand('R', 0.16, 0.32, 0.1) }],
      [0.5, { spine: [0.3, 0, 0], head: [0.38, 0, 0], ...HANDS_ON_HIPS, ...stand('L', 0.26, 0.4, 0.14, 0.2), ...stand('R', 0.14, 0.3, 0.14, 0.2) }],
      [1.4, { spine: [0.34, 0, 0.03], head: [0.42, 0.18, 0], ...HANDS_ON_HIPS, ...stand('L', 0.28, 0.44, 0.14, 0.2), ...stand('R', 0.14, 0.3, 0.14, 0.2) }],
    ],
    true,
  ),

  /** Keeper flights: `KeeperBody` tilts the whole body, these only shape the limbs. */
  diveL: keys(0.36, DIVE),
  diveR: keys(
    0.36,
    DIVE.map(([t, p]) => [t, mirror(p)]),
  ),
  diveUp: keys(0.3, [
    [
      0,
      {
        spine: [0.08, 0, 0],
        armL: [-0.3, 0, 1.6],
        armR: [-0.3, 0, -1.6],
        foreL: [-0.3, 0, 0.6],
        foreR: [-0.3, 0, -0.6],
        legL: [-0.6, 0, 0.1],
        legR: [-0.4, 0, -0.1],
        shinL: [1.0, 0, 0],
        shinR: [0.8, 0, 0],
      },
    ],
    [
      0.3,
      {
        spine: [-0.14, 0, 0],
        head: [-0.32, 0, 0],
        ...overhead(0.56, 0.2, 0.42),
        legL: [0.14, 0, 0.1],
        legR: [-0.7, 0, -0.08],
        shinL: [0.3, 0, 0],
        shinR: [1.2, 0, 0],
        footL: [0.7, 0, 0],
        footR: [0.5, 0, 0],
      },
    ],
  ]),
  smother: keys(0.24, [
    [0, { up: -0.2 }],
    [
      0.24,
      {
        up: -0.36,
        spine: [0.62, 0, 0],
        head: [-0.3, 0, 0],
        legL: [-1.1, 0, 0.35],
        legR: [-1.1, 0, -0.35],
        shinL: [2.0, 0, 0],
        shinR: [2.0, 0, 0],
        armL: [-1.15, 0, 0.06],
        armR: [-1.15, 0, -0.06],
        foreL: [-0.25, 0, 0],
        foreR: [-0.25, 0, 0],
      },
    ],
  ]),
  chest: keys(0.2, [
    [0, {}],
    [
      0.2,
      {
        spine: [0.06, 0, 0],
        armL: [-1.45, 0, 0.02],
        armR: [-1.45, 0, -0.02],
        foreL: [-0.35, 0, -0.2],
        foreR: [-0.35, 0, 0.2],
        legL: [-0.2, 0, 0.12],
        legR: [-0.2, 0, -0.12],
        shinL: [0.4, 0, 0],
        shinR: [0.4, 0, 0],
      },
    ],
  ]),
  hug: keys(0.2, [
    [0, {}],
    [
      0.2,
      {
        up: -0.06,
        spine: [0.2, 0, 0],
        head: [0.1, 0, 0],
        armL: [-1.0, 0, -0.1],
        armR: [-1.0, 0, 0.1],
        foreL: [-1.25, 0, -0.75],
        foreR: [-1.25, 0, 0.75],
      },
    ],
  ]),

  /** Menu keepy-uppies; the ball follows the same phase. */
  juggle: loop(1.2, (a) => {
    const r = Math.pow(Math.max(0, s(a)), 3);
    const l = Math.pow(Math.max(0, -s(a)), 3);
    return {
      up: -0.05 + (r + l) * 0.035,
      spine: [0.12, 0, (l - r) * 0.12],
      head: [0.22, 0, 0],
      legR: [-0.12 - r * 0.95, 0, -0.04],
      shinR: [0.2 + r * 0.5, 0, 0],
      footR: [r * 0.15, 0, 0],
      legL: [-0.12 - l * 0.95, 0, 0.04],
      shinL: [0.2 + l * 0.5, 0, 0],
      footL: [l * 0.15, 0, 0],
      armL: [0.1, 0, 0.75 + r * 0.35],
      armR: [0.1, 0, -0.75 - l * 0.35],
      foreL: [-0.6, 0, 0],
      foreR: [-0.6, 0, 0],
    };
  }),

  slide: keys(0.8, [
    [0, { up: -0.1, spine: [0.2, 0, 0] }],
    [
      0.2,
      {
        up: -0.5,
        spine: [-0.6, 0, 0],
        head: [0.3, 0, 0],
        legR: [-1.4, 0, 0],
        shinR: [0.05, 0, 0],
        legL: [-1.0, 0, 0.3],
        shinL: [1.7, 0, 0],
        armL: [0.7, 0, 1.0],
        armR: [0.7, 0, -1.0],
      },
    ],
    [
      0.8,
      {
        up: -0.52,
        spine: [-0.6, 0, 0],
        head: [0.3, 0, 0],
        legR: [-1.4, 0, 0],
        shinR: [0.05, 0, 0],
        legL: [-1.0, 0, 0.3],
        shinL: [1.7, 0, 0],
        armL: [0.7, 0, 1.0],
        armR: [0.7, 0, -1.0],
      },
    ],
  ]),
} satisfies Record<string, Clip>;

export type ClipName = keyof typeof CLIPS;
export const KICKS: Record<KickStyle, ClipName> = {
  seco: 'kickSeco',
  globo: 'kickGlobo',
  colocado: 'kickColocado',
  tresDedos: 'kickTresDedos',
  rasante: 'kickRasante',
};
export const CELEBRATIONS: readonly ClipName[] = ['jumpFist', 'ears', 'dance', 'knees', 'plane'];
