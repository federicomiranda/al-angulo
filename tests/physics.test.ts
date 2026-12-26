import { describe, expect, it } from 'vitest';
import { v3 } from '../src/core/math';
import { BallSim, type BallEvent, type Capsule } from '../src/physics/ball';
import { BALL_R, BAR_Y, NET_BOTTOM_D, POST_X } from '../src/physics/constants';
import { NetCloth } from '../src/physics/net';
import { flyTo, solveAim, solvePass } from '../src/physics/solver';
import { shotSpin, BASE_STATS } from '../src/input/curve';

const run = (ball: BallSim, seconds: number): BallEvent['type'][] => {
  const seen: BallEvent['type'][] = [];
  ball.onEvent = (e) => seen.push(e.type);
  for (let t = 0; t < seconds; t += 1 / 60) ball.update(1 / 60);
  return seen;
};

const shoot = (from: ReturnType<typeof v3>, to: ReturnType<typeof v3>, speed: number, curl = 0): BallSim => {
  const ball = new BallSim();
  ball.reset(from);
  const spin = shotSpin(curl, 0.6, BASE_STATS);
  ball.launch(solveAim(from, to, speed, spin, v3()).v, spin);
  return ball;
};

describe('flight', () => {
  it('curls left with positive side spin and right with negative', () => {
    const v = v3(0, 5, -25);
    const straight = flyTo(0, v3(0, BALL_R, 20), v, v3(), v3());
    const left = flyTo(0, v3(0, BALL_R, 20), v, v3(0, 70, 0), v3());
    const right = flyTo(0, v3(0, BALL_R, 20), v, v3(0, -70, 0), v3());
    expect(straight.x).toBeCloseTo(0, 5);
    expect(left.x).toBeLessThan(-2);
    expect(right.x).toBeGreaterThan(2);
  });

  it('dips with topspin and is carried by the wind', () => {
    const v = v3(0, 5, -25);
    const flat = flyTo(0, v3(0, BALL_R, 20), v, v3(), v3());
    expect(flyTo(0, v3(0, BALL_R, 20), v, v3(-20, 0, 0), v3()).y).toBeLessThan(flat.y - 0.4);
    expect(flyTo(0, v3(0, BALL_R, 20), v, v3(), v3(8, 0, 0)).x).toBeGreaterThan(0.6);
  });

  it('solves the launch for every corner, spin and distance', () => {
    for (const dist of [11, 18, 25, 30]) {
      for (const x of [-3.2, 0, 3.2]) {
        for (const y of [0.4, 2.1]) {
          for (const curl of [-1, 0, 1]) {
            const spin = shotSpin(curl, 0.6, BASE_STATS, dist);
            const s = solveAim(v3(2, BALL_R, dist), v3(x, y, 0), 26, spin, v3(4, 0, 0));
            expect(s.reached, `${dist}m ${x},${y} curl ${curl}`).toBe(true);
            expect(Math.hypot(s.x - x, s.y - y)).toBeLessThan(0.06);
          }
        }
      }
    }
  });
});

describe('ball against the world', () => {
  it('scores once and stays inside the net at any speed', () => {
    for (const speed of [16, 24, 34]) {
      for (const x of [-3, 0, 3]) {
        const ball = shoot(v3(0, BALL_R, 11), v3(x, 1.8, 0), speed);
        const seen = run(ball, 3);
        expect(seen.filter((e) => e === 'goal')).toHaveLength(1);
        expect(seen).toContain('net');
        expect(ball.p.z).toBeGreaterThan(-NET_BOTTOM_D - 0.3);
        expect(Math.abs(ball.p.x)).toBeLessThan(POST_X + 0.3);
      }
    }
  });

  it('comes back off the crossbar and the post', () => {
    const bar = shoot(v3(0, BALL_R, 11), v3(0, BAR_Y, 0), 27);
    expect(run(bar, 0.8)).toContain('bar');
    const post = shoot(v3(0, BALL_R, 11), v3(POST_X, 1, 0), 27);
    expect(run(post, 0.8)).toContain('post');
    expect(post.p.z).toBeGreaterThan(0);
  });

  it('does not count a shot into the side netting from outside', () => {
    const ball = shoot(v3(9, BALL_R, 6), v3(4.6, 0.6, -0.9), 24);
    const seen = run(ball, 2);
    expect(seen).not.toContain('goal');
    expect(Math.abs(ball.p.x)).toBeGreaterThan(POST_X - 0.1);
  });

  it('bounces lower each time, then rolls to a stop', () => {
    const ball = new BallSim();
    ball.reset(v3(0, 3, 20));
    ball.launch(v3(0, 0, -3), v3());
    const speeds: number[] = [];
    ball.onEvent = (e) => e.type === 'bounce' && speeds.push(e.speed);
    for (let i = 0; i < 60 * 12; i++) ball.update(1 / 60);
    expect(speeds.length).toBeGreaterThan(2);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeLessThan(speeds[i - 1]!);
    expect(ball.speed()).toBeLessThan(0.05);
    expect(ball.p.y).toBeCloseTo(BALL_R, 2);
  });

  it('is stopped by a capsule and reports who touched it', () => {
    const ball = shoot(v3(0, BALL_R, 11), v3(0, 1, 0), 26);
    const body: Capsule = { a: v3(0, 0.3, 5), b: v3(0, 1.8, 5), r: 0.25, v: v3(), e: 0.4, mu: 0.3, tag: 'wall', owner: 3 };
    ball.capsules = [body];
    let owner = -1;
    ball.onEvent = (e) => {
      if (e.type === 'hit') owner = e.capsule.owner;
    };
    for (let i = 0; i < 40; i++) ball.update(1 / 60);
    expect(owner).toBe(3);
    expect(ball.p.z).toBeGreaterThan(4.9);
  });

  it('rolls a pass through its target', () => {
    const ball = new BallSim();
    const from = v3(-4, BALL_R, 30);
    const to = v3(3, BALL_R, 16);
    const pass = solvePass(from, to, 6, 0);
    ball.reset(from);
    ball.launch(pass.v, pass.w);
    let best = Infinity;
    for (let i = 0; i < 240; i++) {
      ball.update(1 / 60);
      best = Math.min(best, Math.hypot(ball.p.x - to.x, ball.p.z - to.z));
    }
    expect(best).toBeLessThan(0.7);
  });
});

describe('net cloth', () => {
  it('bulges around the ball, ripples and settles', () => {
    const net = new NetCloth();
    const rest = net.positions.slice();
    const move = (): number => {
      let max = 0;
      for (let i = 0; i < rest.length; i++) max = Math.max(max, Math.abs(net.positions[i]! - rest[i]!));
      return max;
    };
    const push = { active: true, p: v3(1, 1.2, -2.1), n: v3(0, 0.4, -0.916), depth: 0.6 };
    for (let i = 0; i < 6; i++) net.update(1 / 60, push);
    expect(move()).toBeGreaterThan(0.35);
    expect(move()).toBeLessThan(1.4);
    push.active = false;
    for (let i = 0; i < 12; i++) net.update(1 / 60, push);
    expect(move()).toBeGreaterThan(0.02);
    for (let i = 0; i < 240; i++) net.update(1 / 60, push);
    expect(move()).toBe(0);
    expect(net.positions.every(Number.isFinite)).toBe(true);
  });
});
