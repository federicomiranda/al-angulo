import { lerp, smooth, TAU } from '../core/math';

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
type E = readonly [number, number, number];

/** Joint angles in radians. `up` and `fwd` move the hips in metres. */
export type Pose = Partial<Record<Joint, E>> & { up?: number; fwd?: number };

/*
 * Conventions, with the character looking at +z and L on its own left (+x):
 * legs and arms swing forward with negative x; knees fold with positive x;
 * elbows fold with negative x; the spine leans forward with positive x;
 * the left arm opens with positive z and the right one with negative z.
 */
export const REST: Pose = {
  armL: [0.05, 0, 0.26],
  armR: [0.05, 0, -0.26],
  foreL: [-0.4, 0, 0],
  foreR: [-0.4, 0, 0],
};

export interface Clip {
  dur: number;
  loop?: boolean;
  sample: (t: number) => Pose;
}

export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const out: Pose = { up: lerp(a.up ?? 0, b.up ?? 0, k), fwd: lerp(a.fwd ?? 0, b.fwd ?? 0, k) };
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
  const out: Pose = { up: p.up, fwd: p.fwd };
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

function keys(dur: number, frames: [number, Pose][], loop = false): Clip {
  return {
    dur,
    loop,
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
const loop = (dur: number, sample: (phase: number) => Pose): Clip => ({
  dur,
  loop: true,
  sample: (t) => sample((t / dur) * TAU),
});

const s = Math.sin;
const c = Math.cos;

export const CLIPS = {
  idle: loop(2.4, (a) => ({
    up: -0.012 + s(a) * 0.012,
    spine: [0.03 + s(a) * 0.02, 0, 0],
    head: [-0.03 + s(a + 0.6) * 0.03, s(a * 0.5) * 0.12, 0],
    armL: [0.05, 0, 0.26 + s(a) * 0.04],
    armR: [0.05, 0, -0.26 - s(a) * 0.04],
    foreL: [-0.4, 0, 0],
    foreR: [-0.4, 0, 0],
  })),

  /** The wide stance before a free kick. */
  focus: loop(1.9, (a) => ({
    up: -0.06 + s(a) * 0.014,
    spine: [0.08 + s(a) * 0.03, 0, 0],
    head: [-0.02, 0, 0],
    legL: [0, 0, 0.24],
    legR: [0, 0, -0.24],
    footL: [0, 0, -0.24],
    footR: [0, 0, 0.24],
    armL: [0.1, 0, 0.5 + s(a) * 0.05],
    armR: [0.1, 0, -0.5 - s(a) * 0.05],
    foreL: [-0.25, 0, 0],
    foreR: [-0.25, 0, 0],
  })),

  hop: loop(0.62, (a) => ({
    up: Math.abs(s(a / 2)) * 0.09 - 0.05,
    spine: [0.08, 0, 0],
    legL: [-0.2, 0, 0.08],
    legR: [-0.2, 0, -0.08],
    shinL: [0.4, 0, 0],
    shinR: [0.4, 0, 0],
    armL: [-0.3, 0, 0.35 + s(a) * 0.12],
    armR: [-0.3, 0, -0.35 - s(a) * 0.12],
    foreL: [-1.1, 0, 0],
    foreR: [-1.1, 0, 0],
  })),

  run: loop(0.46, (a) => ({
    up: Math.abs(c(a)) * 0.07 - 0.03,
    spine: [0.24, s(a) * 0.16, 0],
    head: [-0.14, -s(a) * 0.12, 0],
    legL: [-0.18 - s(a) * 0.95, 0, 0],
    legR: [-0.18 + s(a) * 0.95, 0, 0],
    shinL: [0.35 + Math.max(0, c(a)) * 1.25, 0, 0],
    shinR: [0.35 + Math.max(0, -c(a)) * 1.25, 0, 0],
    armL: [s(a) * 0.95, 0, 0.28],
    armR: [-s(a) * 0.95, 0, -0.28],
    foreL: [-1.3, 0, 0],
    foreR: [-1.3, 0, 0],
  })),

  /** Right foot. The boot meets the ball at KICK_CONTACT seconds. */
  kick: keys(0.95, [
    [
      0,
      {
        up: -0.03,
        hips: [0, 0.35, 0],
        spine: [0.1, 0.2, 0],
        legR: [0.95, 0, -0.1],
        shinR: [1.5, 0, 0],
        legL: [-0.35, 0, 0],
        shinL: [0.25, 0, 0],
        armL: [-0.6, 0, 1.15],
        armR: [0.8, 0, -0.5],
        foreR: [-0.5, 0, 0],
        foreL: [-0.2, 0, 0],
      },
    ],
    [
      0.13,
      {
        up: -0.05,
        hips: [0, -0.15, 0],
        spine: [0.16, -0.2, 0.06],
        legR: [-0.4, 0, -0.05],
        shinR: [0.2, 0, 0],
        footR: [0.5, 0, 0],
        legL: [0.1, 0, 0.08],
        shinL: [0.22, 0, 0],
        armL: [0.2, 0, 1.25],
        armR: [0.1, 0, -0.8],
      },
    ],
    [
      0.32,
      {
        up: 0.06,
        fwd: 0.1,
        hips: [-0.12, -0.5, 0],
        spine: [0.05, 0.25, 0.1],
        legR: [-1.65, 0, 0.12],
        shinR: [0.1, 0, 0],
        footR: [0.4, 0, 0],
        legL: [0.3, 0, 0.05],
        shinL: [0.1, 0, 0],
        footL: [0.35, 0, 0],
        armL: [-0.9, 0, 0.9],
        armR: [0.9, 0, -0.9],
      },
    ],
    [0.62, { up: -0.04, fwd: 0.12, spine: [0.12, 0, 0], legR: [-0.5, 0, 0], shinR: [0.5, 0, 0], legL: [0.1, 0, 0] }],
    [0.95, {}],
  ]),

  keeperReady: loop(0.84, (a) => ({
    up: -0.17 + Math.abs(s(a)) * 0.05,
    spine: [0.32, 0, 0],
    head: [-0.24, 0, 0],
    legL: [-0.62, 0, 0.26],
    legR: [-0.62, 0, -0.26],
    shinL: [0.98, 0, 0],
    shinR: [0.98, 0, 0],
    footL: [-0.36, 0, -0.2],
    footR: [-0.36, 0, 0.2],
    armL: [-0.45, 0, 0.78 + s(a) * 0.1],
    armR: [-0.45, 0, -0.78 - s(a) * 0.1],
    foreL: [-0.75, 0, 0],
    foreR: [-0.75, 0, 0],
  })),

  /** Hands where every wall player keeps them. */
  wall: loop(1.8, (a) => ({
    up: -0.02 + s(a) * 0.008,
    spine: [0.1, 0, s(a) * 0.03],
    head: [0.02, s(a * 0.5) * 0.1, 0],
    armL: [-0.42, 0, -0.16],
    armR: [-0.42, 0, 0.16],
    foreL: [-0.42, 0, -0.38],
    foreR: [-0.42, 0, 0.38],
  })),
  wallJump: keys(0.7, [
    [0, { up: -0.16, legL: [-0.7, 0, 0], legR: [-0.7, 0, 0], shinL: [1.2, 0, 0], shinR: [1.2, 0, 0], spine: [0.2, 0, 0] }],
    [
      0.12,
      {
        spine: [-0.06, 0, 0],
        head: [-0.2, 0, 0],
        armL: [-0.42, 0, -0.16],
        armR: [-0.42, 0, 0.16],
        foreL: [-0.42, 0, -0.38],
        foreR: [-0.42, 0, 0.38],
        legL: [0.15, 0, 0],
        legR: [0.15, 0, 0],
        shinL: [0.5, 0, 0],
        shinR: [0.5, 0, 0],
        footL: [0.6, 0, 0],
        footR: [0.6, 0, 0],
      },
    ],
    [0.7, { armL: [-0.42, 0, -0.16], armR: [-0.42, 0, 0.16], foreL: [-0.42, 0, -0.38], foreR: [-0.42, 0, 0.38] }],
  ]),

  /** Celebrations */
  jumpFist: loop(0.72, (a) => {
    const j = Math.max(0, s(a));
    return {
      up: j * 0.42 - (1 - j) * 0.08,
      spine: [-0.12 * j, 0, 0],
      head: [-0.25 * j, 0, 0],
      armR: [-3.0, 0, -0.22 - j * 0.1],
      foreR: [-0.35 + j * 0.3, 0, 0],
      armL: [-0.5, 0, 0.5],
      foreL: [-1.6, 0, 0],
      legL: [-0.25 + j * 0.45, 0, 0.1],
      legR: [-0.25 - j * 0.7, 0, -0.1],
      shinL: [0.5 + j * 0.6, 0, 0],
      shinR: [0.5 + j * 0.8, 0, 0],
    };
  }),
  plane: loop(0.5, (a) => ({
    up: Math.abs(c(a)) * 0.07 - 0.03,
    hips: [0, 0, s(a / 2) * 0.2],
    spine: [0.28, 0, 0],
    head: [-0.25, 0, 0],
    armL: [0, 0, 1.55],
    armR: [0, 0, -1.55],
    foreL: [0, 0, 0],
    foreR: [0, 0, 0],
    legL: [-0.18 - s(a) * 0.85, 0, 0],
    legR: [-0.18 + s(a) * 0.85, 0, 0],
    shinL: [0.35 + Math.max(0, c(a)) * 1.1, 0, 0],
    shinR: [0.35 + Math.max(0, -c(a)) * 1.1, 0, 0],
  })),
  /** Hands behind the ears, facing the crowd. */
  ears: loop(1.1, (a) => ({
    up: -0.02 + Math.abs(s(a)) * 0.03,
    spine: [0.12, s(a / 2) * 0.35, 0],
    head: [-0.05, s(a / 2) * 0.35, s(a) * 0.08],
    legL: [0, 0, 0.18],
    legR: [0, 0, -0.18],
    armL: [-0.7, 0, 1.75],
    armR: [-0.7, 0, -1.75],
    foreL: [-0.2, 0, 1.85],
    foreR: [-0.2, 0, -1.85],
  })),
  dance: loop(0.96, (a) => ({
    up: -0.08 + Math.abs(s(a)) * 0.08,
    hips: [0, s(a) * 0.35, s(a) * 0.14],
    spine: [0.05, -s(a) * 0.35, -s(a) * 0.2],
    head: [0, s(a) * 0.2, s(a * 2) * 0.08],
    legL: [-0.35 - Math.max(0, s(a)) * 0.6, 0, 0.12],
    legR: [-0.35 - Math.max(0, -s(a)) * 0.6, 0, -0.12],
    shinL: [0.6 + Math.max(0, s(a)) * 0.6, 0, 0],
    shinR: [0.6 + Math.max(0, -s(a)) * 0.6, 0, 0],
    armL: [-1.0 - s(a) * 0.8, 0, 0.45],
    armR: [-1.0 + s(a) * 0.8, 0, -0.45],
    foreL: [-1.5, 0, 0],
    foreR: [-1.5, 0, 0],
  })),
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
  headHold: keys(1.6, [
    [0, {}],
    [
      0.3,
      {
        up: -0.05,
        spine: [0.18, 0, 0],
        head: [0.3, 0, 0],
        armL: [-1.9, 0, 0.75],
        armR: [-1.9, 0, -0.75],
        foreL: [-1.6, 0, -0.6],
        foreR: [-1.6, 0, 0.6],
      },
    ],
    [
      1.6,
      {
        up: -0.08,
        spine: [0.3, 0.12, 0],
        head: [0.38, -0.15, 0],
        armL: [-1.9, 0, 0.75],
        armR: [-1.9, 0, -0.75],
        foreL: [-1.6, 0, -0.6],
        foreR: [-1.6, 0, 0.6],
      },
    ],
  ]),
  slump: keys(1.4, [
    [0, {}],
    [0.5, { up: -0.05, spine: [0.45, 0, 0], head: [0.45, 0, 0], armL: [-0.35, 0, 0.1], armR: [-0.35, 0, -0.1] }],
    [1.4, { up: -0.06, spine: [0.5, 0, 0], head: [0.5, 0.15, 0], armL: [-0.4, 0, 0.1], armR: [-0.4, 0, -0.1] }],
  ]),

  /** Keeper flights: `Toy` tilts the whole body, these only shape the limbs. */
  diveHigh: keys(0.3, [
    [
      0,
      {
        armL: [-2.6, 0, 0.35],
        armR: [-2.6, 0, -0.35],
        foreL: [-0.5, 0, 0],
        foreR: [-0.5, 0, 0],
        legL: [-0.7, 0, 0.1],
        legR: [-0.4, 0, -0.1],
        shinL: [1.3, 0, 0],
        shinR: [0.9, 0, 0],
      },
    ],
    [
      0.3,
      {
        spine: [-0.08, 0, 0],
        head: [-0.2, 0, 0],
        armL: [-3.0, 0, 0.12],
        armR: [-3.0, 0, -0.12],
        foreL: [-0.06, 0, 0],
        foreR: [-0.06, 0, 0],
        legL: [0.2, 0, 0.14],
        legR: [-0.55, 0, -0.1],
        shinL: [0.35, 0, 0],
        shinR: [1.0, 0, 0],
        footL: [0.6, 0, 0],
        footR: [0.6, 0, 0],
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
export const KICK_CONTACT = 0.13;
export const CELEBRATIONS: readonly ClipName[] = ['jumpFist', 'ears', 'dance', 'knees'];
