import { ConeGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { KICKS, KICK_CONTACT } from '../../actors/pose';
import { Toy, randomLook, type Look } from '../../actors/toy';
import { passShot } from '../../camera/director';
import { clamp, copy3, damp, lerp, range, smoothstep, v3, type V3 } from '../../core/math';
import { BoxRing, Threat } from '../../fx/threat';
import { BASE_STATS, launchKick, styleOf, yawOf, type Aim, type Kick, type ShotStats, type Strike } from '../../input/kick';
import { BALL_R } from '../../physics/constants';
import { foresee, type PathPoint } from '../../physics/solver';
import type { Finish, GuardSpec, PassPlan, Spot } from '../data/situations';
import type { Kit } from '../data/teams';
import type { Scenelet, Stage } from '../stage';
import { LATE, RING_PACE, RING_TIME } from './header';
import type { HeadedShot } from './shoot';

export interface PassSetup {
  plan: PassPlan;
  /** Whoever hits the pass and whoever finishes the move. */
  passer: Look;
  mate: Look;
  rivalKit: Kit;
  keeperKit: Kit;
  /** 0..1: how many defenders there are and how well they read the pass. */
  level: number;
  stats?: ShotStats;
  /** Help for whoever is about to head a ball for the first time. */
  headerHint?: string;
}

export type PassFail =
  /** A defender got there first. */
  | 'cortado'
  /** Out of everyone's reach. */
  | 'largo'
  /** Too hard to control. */
  | 'fuerte'
  /** Nobody headed the cross. */
  | 'paso'
  /** The passer was caught with the ball. */
  | 'robo'
  | 'arquero';

export interface PassResult {
  ok: boolean;
  reason: Finish | PassFail;
  /** The exact spot where the ball was brought under control: the finish starts there. */
  at: Spot;
  /** The header that the player aimed, when the ball came in the air. */
  header: HeadedShot | null;
  /** It went wrong and the player took it back: the move starts again. */
  rewound?: boolean;
}

interface Guard {
  toy: Toy;
  spec: GuardSpec;
  home: Spot;
  /** Where the pass caught this defender. */
  stand: Spot;
  wake: number;
  jumped: boolean;
}

/** Abilities of the rival defence for a level. */
export const guardSkill = (level: number): { speed: number; reaction: number; leash: number } => ({
  speed: lerp(3.7, 5.7, clamp(level)),
  reaction: lerp(0.52, 0.24, clamp(level)),
  // How far a defender leaves the post to go and cut a pass.
  leash: lerp(1.7, 3.9, clamp(level)),
});

/** A ball higher than this goes over a runner's head. */
/** A little arrow lying on the grass. */
export const runArrow = (): Mesh<ConeGeometry, MeshBasicMaterial> =>
  new Mesh(new ConeGeometry(0.2, 0.52, 3), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }));

const HEAD_Y = 2.12;
const GUARD_Y = 1.86;
/** Faster than this, nobody kills it with one touch. */
const MAX_TOUCH = 20.5;
const MATE_SPRINT = 6.9;
/** From here on the forehead does the job, if the goal is close. */
const HEADER_Y = 1.15;
const HEADER_RANGE = 14;
/** Metres from the middle of the body to a ball on the forehead. */
const FOREHEAD = 0.34;

/** Seconds of the game until the tackle, once the move is on. */
export const pressTime = (level: number): number => lerp(3.9, 2.8, clamp(level));

/** First point of a ball's path that someone can reach in time. */
export function earliest(path: readonly PathPoint[], since: number, p: Spot, speed: number, o: { delay?: number; arm?: number; top?: number; allow?: (s: PathPoint) => boolean } = {}): PathPoint | null {
  const { delay = 0, arm = 0.45, top = HEAD_Y, allow } = o;
  for (const s of path) {
    const t = s.t - since;
    if (t < 0 || s.y > top || (allow && !allow(s))) continue;
    if (Math.hypot(s.x - p.x, s.z - p.z) - arm <= speed * Math.max(0, t - delay)) return s;
  }
  return null;
}

type Phase = 'set' | 'run' | 'kick' | 'fly' | 'after';

/** One pass, from the first pull to the moment the team-mate meets the ball. */
export class PassPlay implements Scenelet {
  readonly passer: Toy;
  readonly mate: Toy;
  /** Waits on the line, and stays there for the finish. */
  readonly keeper: Toy;
  private readonly guards: Guard[] = [];
  private readonly marks = new Group();
  private readonly ring = new BoxRing('#ffd25a', 14);
  private readonly threat = new Threat();
  private readonly arrows: Mesh<ConeGeometry, MeshBasicMaterial>[] = [];
  private readonly ball0: V3;
  private readonly route: Spot[];
  private readonly runSpeed: number;
  private readonly stats: ShotStats;
  private phase: Phase = 'set';
  private t = 0;
  private flight = 0;
  private leg = 1;
  private pace = 0;
  private kick: Kick | null = null;
  private path: PathPoint[] = [];
  private meet: PathPoint | null = null;
  private jumped = false;
  /** Moment of the flight when the forehead meets the cross. */
  private headAt = 0;
  /** Real seconds that the ball has waited for a late header. */
  private late = 0;
  /** The ball has just been controlled and drops to the boot. */
  private trapped = false;
  /** Runs onto the lay-back of a one-two. */
  private wallPass = false;
  private teaching = false;
  private lean = 0;
  /** Yaw of a centred aim. Frozen while a finger is choosing, so the marks stay still. */
  private base = 0;
  private finish: ((r: PassResult) => void) | null = null;

  constructor(
    private readonly stage: Stage,
    private readonly setup: PassSetup,
  ) {
    const { plan, level } = setup;
    const j = (v: number): number => range(-v, v);
    this.stats = setup.stats ?? BASE_STATS;
    this.ball0 = v3(plan.ball.x, BALL_R, plan.ball.z);
    const last = plan.runner.path.length - 1;
    // Never twice the same run: start, end and pace move a little.
    this.route = [
      { x: plan.runner.from.x + j(0.7), z: plan.runner.from.z + j(0.6) },
      ...plan.runner.path.map((p, i) => ({ x: p.x + j(i === last ? 0.7 : 0.3), z: p.z + j(0.5) })),
    ];
    this.runSpeed = plan.runner.speed * range(0.94, 1.08) * lerp(0.96, 1.08, level);

    this.passer = stage.addToy(new Toy(setup.passer, 0));
    this.mate = stage.addToy(new Toy(setup.mate, 2));
    this.keeper = stage.addToy(new Toy(randomLook(setup.keeperKit, 1, { gloves: '#ffffff', hero: true }), 1));
    const used = [1];
    for (const spec of plan.guards) {
      if ((spec.from ?? 0) > level) continue;
      let n = 2;
      while (used.includes(n)) n = 2 + Math.floor(Math.random() * 14);
      used.push(n);
      const toy = stage.addToy(new Toy(randomLook(setup.rivalKit, n), 20 + this.guards.length));
      const home = { x: spec.x + j(0.45), z: spec.z + j(0.45) };
      this.guards.push({ toy, spec, home, stand: home, wake: guardSkill(level).reaction * range(0.85, 1.2), jumped: false });
    }

    this.marks.add(this.ring.mesh, this.threat.group);
    this.drawRoute();
    stage.engine.scene.add(this.marks);
  }

  /** Little arrows on the grass along the run of the team-mate. */
  private drawRoute(): void {
    const gap = 1.5;
    let left = 1.2;
    for (let i = 1; i < this.route.length; i++) {
      const a = this.route[i - 1]!;
      const b = this.route[i]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      while (left < len) {
        const m = runArrow();
        m.rotation.x = Math.PI / 2;
        m.scale.z = 0.08;
        const holder = new Group();
        holder.rotation.y = yaw;
        holder.position.set(lerp(a.x, b.x, left / len), 0.05, lerp(a.z, b.z, left / len));
        holder.add(m);
        this.arrows.push(m);
        this.marks.add(holder);
        left += gap;
      }
      left -= len;
    }
  }

  private get end(): Spot {
    return this.route[this.route.length - 1]!;
  }

  /** What the camera and the aim look at: the last stretch of the run. */
  private focus(): Spot {
    const m = this.mate.group.position;
    return { x: lerp(m.x, this.end.x, 0.62), z: lerp(m.z, this.end.z, 0.62) };
  }

  /** Whoever comes for the ball stays in the frame. */
  private pressers(): Spot[] {
    return this.guards.filter((g) => g.spec.role === 'presiona').map((g) => g.toy.group.position);
  }

  private centre(): number {
    const f = this.focus();
    const b = this.ballSpot();
    return yawOf(f.x - b.x, f.z - b.z);
  }

  get toys(): { guards: Toy[]; mates: Toy[] } {
    return { guards: this.guards.map((g) => g.toy), mates: [this.passer, this.mate] };
  }

  async play(o: { hint?: string; teach?: boolean } = {}): Promise<PassResult> {
    const { stage } = this;
    this.teaching = !!o.teach;
    const { plan } = this.setup;
    this.place();
    stage.scenelet = this;
    stage.onBall = null;
    const { engine } = stage;
    stage.director.set(
      passShot(engine, { ball: () => this.ballSpot(), focus: () => this.focus(), keep: () => [this.mate.group.position, this.end, ...this.pressers()], height: plan.height, back: plan.camera }, () => this.lean),
      0.8,
    );
    if (o.hint) stage.hud.hint(o.hint);

    const result = new Promise<PassResult>((resolve) => {
      this.finish = resolve;
    });
    const guard = stage.untilCancelled();
    try {
      await stage.wait(0.55, true);
      this.base = this.centre();
      stage.control.begin({
        origin: () => this.ballSpot(),
        base: () => this.base,
        maxAz: () => 0.72,
        stats: this.stats,
        onStep: (step) => {
          if (step === 'strike') this.passer.play(plan.carry ? 'run' : 'ready', { stiffness: 12 });
        },
        onKick: (aim, strike) => this.strike(aim, strike),
      });
      if (o.teach) stage.control.teach();
      const r = await Promise.race([result, guard.promise]);
      await this.epilogue(r);
      if (!r.rewound) return r;
      stage.scenelet = null;
      stage.rewinds?.spend();
      await stage.rewind();
      return r;
    } finally {
      guard.release();
      stage.control.stop();
      stage.heading.stop();
      stage.scenelet = null;
      this.calm();
      stage.hud.hint(null);
    }
  }

  /** The danger is over: no more red on the grass. */
  private calm(): void {
    this.stage.hud.pressure(null);
    this.threat.hide();
  }

  private place(): void {
    const { stage, passer, mate } = this;
    const { plan } = this.setup;
    stage.resetTime();
    stage.calm();
    stage.resetBall(this.ball0.x, this.ball0.z);
    const f = { x: lerp(this.route[0]!.x, this.end.x, 0.6), z: lerp(this.route[0]!.z, this.end.z, 0.6) };
    const yaw = Math.atan2(f.x - this.ball0.x, f.z - this.ball0.z);
    // A step behind the ball and to its left: right-footed.
    passer.place(this.ball0.x + Math.cos(yaw) * 0.75 - Math.sin(yaw) * 0.85, this.ball0.z - Math.sin(yaw) * 0.75 - Math.cos(yaw) * 0.85, yaw);
    passer.play(plan.carry ? 'run' : 'ready').snap();
    const [a, b] = [this.route[0]!, this.route[1]!];
    mate.place(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
    mate.play('hop').snap();
    for (const g of this.guards) {
      g.toy.place(g.home.x, g.home.z, Math.atan2(this.ball0.x - g.home.x, this.ball0.z - g.home.z));
      g.toy.play('hop', { at: Math.random() * 0.6 }).snap();
    }
    this.keeper.place(clamp(this.ball0.x * 0.1, -1.6, 1.6), 0.8, 0);
    this.keeper.play('keeperReady').snap();
    stage.tape.load(stage.cast);
    const mid = { x: (this.ball0.x + f.x) / 2, z: (this.ball0.z + f.z) / 2 };
    stage.pitch.focus(lerp(this.ball0.x, f.x, 0.28), lerp(this.ball0.z, f.z, 0.28));
    stage.engine.focusShadows(mid.x, mid.z, Math.max(13, Math.hypot(f.x - this.ball0.x, f.z - this.ball0.z) * 0.72));
    stage.goal.setNetOpacity(0.92);
    stage.stadium.behindGoal.visible = true;
  }

  private ballSpot(): V3 {
    return this.stage.ball.p;
  }

  private strike(aim: Aim, strike: Strike): void {
    if (this.phase !== 'set' && this.phase !== 'run') return;
    const { stage, passer } = this;
    const b = this.ballSpot();
    this.kick = launchKick(aim, strike, this.base, this.stats);
    this.phase = 'kick';
    this.t = 0;
    stage.tape.roll();
    this.calm();
    stage.hud.hint(null);
    stage.resetTime();
    const yaw = Math.atan2(this.kick.v.x, this.kick.v.z);
    passer.group.position.set(b.x + Math.cos(yaw) * 0.27 - Math.sin(yaw) * 0.16, 0, b.z - Math.sin(yaw) * 0.27 - Math.cos(yaw) * 0.16);
    passer.group.rotation.y = yaw;
    passer.play(KICKS[styleOf(strike)], { stiffness: 34 });
  }

  private launch(): void {
    const { stage, kick, mate } = this;
    if (!kick) return;
    const { ball, fx, audio, director, engine } = stage;
    const { plan, level } = this.setup;
    this.path = foresee(ball.p, kick.v, kick.w, ball.wind, 4.5);
    ball.launch(kick.v, kick.w);
    audio.kick(kick.aim.power * 0.7);
    fx.particles.turf(ball.p, ball.v, 8);
    fx.trail.start(0.55, Math.abs(kick.strike.x) > 0.4 ? '#ffe98a' : '#ffffff');
    this.phase = 'fly';
    this.flight = 0;

    const mp = mate.group.position;
    // Runs onto the ball as soon as possible, and only jumps if it has to.
    const wantsHead = plan.finish === 'cabeza';
    const low = earliest(this.path, 0, mp, MATE_SPRINT, { delay: 0.08, top: wantsHead ? HEAD_Y : HEADER_Y });
    const any = earliest(this.path, 0, mp, MATE_SPRINT, { delay: 0.08 });
    this.meet = low && any && low.t - any.t < 0.7 ? low : (any ?? low);
    this.headAt = this.meet && this.isHeader(this.meet) ? this.meet.t : 0;
    for (const g of this.guards) {
      g.stand = { x: g.toy.group.position.x, z: g.toy.group.position.z };
      g.wake = guardSkill(level).reaction * range(0.85, 1.2);
    }

    const from = copy3(v3(), ball.p);
    const f0 = this.focus();
    const to = this.meet ?? this.path[this.path.length - 1]!;
    director.set(
      passShot(engine, {
        ball: () => ({ x: lerp(from.x, ball.p.x, 0.5), y: 0, z: lerp(from.z, ball.p.z, 0.5) }),
        focus: () => {
          const k = smoothstep(0, 0.7, this.flight);
          return { x: lerp(f0.x, lerp(ball.p.x, to.x, 0.7), k), z: lerp(f0.z, lerp(ball.p.z, to.z, 0.7), k) };
        },
        keep: () => [mate.group.position, to],
        height: plan.height * 0.92,
      }),
      0.55,
    );
  }

  /** A ball in the air near the goal is for the forehead. */
  private isHeader(p: { x: number; y: number; z: number }): boolean {
    return p.y > HEADER_Y && Math.hypot(p.x, p.z) < HEADER_RANGE;
  }

  update(dt: number, real: number): void {
    const { stage, mate, ring } = this;
    const { control } = stage;
    this.t += dt;
    this.lean = damp(this.lean, control.phase === 'strike' ? 1 : 0, 6, real);
    // The ring marks whoever is going to finish: the runner, or the passer who goes for the return.
    const mp = (this.wallPass ? this.passer : mate).group.position;
    ring.place(mp.x, mp.z, 0.56, this.t * 0.8, 0.13);
    const beat = performance.now() / 1000;
    const gone = this.phase === 'fly' || this.phase === 'after';
    this.arrows.forEach((a, i) => {
      a.material.opacity = gone ? Math.max(0, a.material.opacity - real * 3) : 0.3 + 0.55 * Math.max(0, Math.sin(beat * 5 - i * 0.7));
    });

    if (this.phase === 'set' || this.phase === 'run') this.build(dt, real);
    if (this.phase === 'kick') {
      this.followRoute(dt);
      for (const g of this.guards) this.jockey(g, dt);
      if (this.t >= KICK_CONTACT) this.launch();
    }
    if (this.phase === 'fly') this.updateFlight(dt, real);
    if (this.trapped) this.settleBall(dt);
    if (this.wallPass) this.chaseReturn(dt);
    this.keeper.gaze.x = clamp((stage.ball.p.x - this.keeper.group.position.x) / 8, -1, 1);
  }

  // Before the pass -------------------------------------------------------------

  private build(dt: number, real: number): void {
    const { stage } = this;
    const { plan, level } = this.setup;
    const { control } = stage;
    // Choosing happens in bullet time: enough to think, not to fall asleep.
    if (control.busy) stage.slow(control.phase === 'strike' ? 0.24 : 0.34, 0.12);
    else this.base = this.centre();
    if (this.phase === 'set') {
      // The move begins with the first pull, or by itself after a while.
      if (!control.busy && (this.teaching || plan.still || this.t < (plan.carry ? 1.2 : 3.2))) return;
      this.phase = 'run';
      this.t = 0;
      this.mate.play('run');
    }
    this.followRoute(dt);
    if (plan.carry) this.dribble(plan.carry, dt);
    for (const g of this.guards) this.jockey(g, dt);
    if (plan.still) return;

    const k = this.t / pressTime(level);
    stage.hud.pressure(k, 'Pasala');
    const b = this.ballSpot();
    const presser = this.guards.find((g) => g.spec.role === 'presiona');
    if (presser) this.threat.show(presser.toy.group.position, b, k, real);
    const thief = k >= 1 ? presser : this.guards.find((g) => g !== presser && Math.hypot(g.toy.group.position.x - b.x, g.toy.group.position.z - b.z) < 0.85);
    if (!thief && k < 1) return;
    thief?.toy.play('slide');
    this.settle('robo', b);
  }

  /** Moves the runner along the route, and leaves them waiting at the end of it. */
  private followRoute(dt: number): void {
    const { mate, route } = this;
    const to = route[this.leg];
    if (this.phase === 'set' || !to) return;
    this.pace = damp(this.pace, this.runSpeed, 5, dt);
    const d = this.move(mate, to, this.pace, dt);
    if (d >= 0.3) return;
    this.leg++;
    if (this.leg >= route.length) mate.play('hop');
  }

  /** The passer runs with the ball glued to the boot. */
  private dribble(to: Spot & { speed: number }, dt: number): void {
    const { stage, passer } = this;
    const d = this.move(passer, { x: to.x - 0.3, z: to.z + 0.6 }, to.speed, dt);
    if (d < 0.1 && passer.playing === 'run') passer.play('ready');
    this.roll(passer, d < 0.1 ? 0.6 : 0.62 + Math.abs(Math.sin(this.t * 7)) * 0.28, dt);
    stage.spinBall(dt);
  }

  private roll(toy: Toy, ahead: number, dt: number): void {
    const { ball } = this.stage;
    const g = toy.group;
    const x = g.position.x + Math.sin(g.rotation.y) * ahead;
    const z = g.position.z + Math.cos(g.rotation.y) * ahead;
    const h = Math.max(dt, 1e-3);
    ball.w.x = (z - ball.p.z) / h / BALL_R;
    ball.w.z = -(x - ball.p.x) / h / BALL_R;
    ball.p.x = damp(ball.p.x, x, 14, dt);
    ball.p.z = damp(ball.p.z, z, 14, dt);
    ball.p.y = BALL_R;
    copy3(ball.prev, ball.p);
  }

  private jockey(g: Guard, dt: number): void {
    const { level } = this.setup;
    const p = g.toy.group.position;
    const m = this.mate.group.position;
    const b = this.ballSpot();
    const { role } = g.spec;
    if (role === 'presiona') {
      // Gets to the ball exactly when the pressure bar fills up.
      const e = clamp(this.t / pressTime(level));
      const dx = g.home.x - b.x;
      const dz = g.home.z - b.z;
      const d = Math.hypot(dx, dz) || 1;
      if (this.phase === 'run') {
        g.toy.play('run');
        p.x = lerp(g.home.x, b.x + (dx / d) * 0.85, e);
        p.z = lerp(g.home.z, b.z + (dz / d) * 0.85, e);
      }
      this.face(g.toy, b, dt);
      return;
    }
    if (role === 'marca') {
      // Goal side of the runner, a step late on purpose.
      const d = Math.hypot(m.x, m.z) || 1;
      const off = lerp(2.3, 1.5, level);
      const to = { x: m.x - (m.x / d) * off, z: m.z - (m.z / d) * off };
      const far = Math.hypot(to.x - p.x, to.z - p.z);
      if (far > 0.6) g.toy.play('run');
      else if (far < 0.25) g.toy.play('hop');
      this.move(g.toy, to, Math.min(this.runSpeed * lerp(0.62, 0.86, level), far * 3), dt);
      return;
    }
    // Drops back slowly, and faster once the runner is through, always looking at the ball.
    const beaten = m.z < p.z - 0.5 && Math.abs(m.x - p.x) < 7;
    p.z = Math.max(g.home.z - (beaten ? 5 : 2.4), 2, p.z - (beaten ? lerp(1.3, 2.4, level) : 0.4) * dt);
    p.x += Math.sin(this.t * 2 + g.home.x) * 0.22 * dt;
    this.face(g.toy, b, dt);
  }

  private face(toy: Toy, to: Spot, dt: number): void {
    const p = toy.group.position;
    const d = Math.atan2(to.x - p.x, to.z - p.z) - toy.group.rotation.y;
    toy.group.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, 9 * dt);
  }

  private move(toy: Toy, to: Spot, speed: number, dt: number): number {
    const p = toy.group.position;
    const dx = to.x - p.x;
    const dz = to.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return d;
    const step = Math.min(d, speed * dt);
    p.x += (dx / d) * step;
    p.z += (dz / d) * step;
    if (step > 0.4 * dt) this.face(toy, to, dt * 1.2);
    return d - step;
  }

  // The ball on its way ---------------------------------------------------------

  private updateFlight(dt: number, real: number): void {
    const { stage, mate, meet, headAt } = this;
    const { ball, heading } = stage;
    this.flight += dt;
    const t = this.flight;
    const mp = mate.group.position;

    if (meet) {
      const left = meet.t - t;
      const to = headAt ? this.underBall(meet) : meet;
      const d = Math.hypot(to.x - mp.x, to.z - mp.z);
      if (d > (headAt ? 0.06 : 0.2)) {
        // Arrives with the ball, neither early nor late.
        const need = clamp(d / Math.max(0.12, left - (headAt ? 0.18 : 0)), 1.4, MATE_SPRINT);
        this.pace = damp(this.pace, need, 9, dt);
        if (!this.jumped) mate.play('run');
        this.move(mate, to, this.pace, dt);
      } else if (!this.jumped) {
        if (mate.playing === 'run') mate.play('hop');
        this.face(mate, ball.p, dt);
      }
      if (headAt && !heading.active && left < RING_TIME * RING_PACE && !this.cutBefore(headAt)) {
        heading.begin(v3(meet.x, meet.y, meet.z), this.ball0, this.crossQuality(meet, meet.y), this.setup.headerHint ?? null);
        this.calm();
      }
      if (!this.jumped && headAt && left < 0.2) {
        this.jumped = true;
        mate.play('header', { stiffness: 26 });
      }
      if (this.jumped) this.face(mate, { x: 0, z: 0 }, dt * 2);
    }
    if (heading.active) {
      if (this.updateHeading(real)) return;
    } else if (this.touches(mp, 0.62, HEAD_Y + 0.12) && t > 0.12 && (!headAt || t >= headAt)) {
      this.receive();
      return;
    }

    for (const g of this.guards) {
      if (this.chase(g, dt)) {
        ball.active = false;
        heading.stop();
        this.settle('cortado', g.toy.group.position);
        return;
      }
    }
    if (this.keeperClaims(dt)) {
      heading.stop();
      return;
    }

    const lost = t > 4.3 || ball.p.z < 0.3 || Math.abs(ball.p.x) > 29 || (ball.speed() < 0.8 && t > 1);
    if (lost) this.settle('largo', ball.p);
  }

  /** Where the feet go so that the forehead meets the ball on the way to goal. */
  private underBall(p: Spot): Spot {
    const d = Math.hypot(p.x, p.z) || 1;
    return { x: p.x + (p.x / d) * FOREHEAD, z: p.z + (p.z / d) * FOREHEAD };
  }

  /** Someone from the other team gets to this cross first. */
  private cutBefore(at: number): boolean {
    const { speed } = guardSkill(this.setup.level);
    return this.guards.some((g) => {
      const s = earliest(this.path, this.flight, g.toy.group.position, speed, { arm: 0.4, top: GUARD_Y });
      return !!s && s.t < at - 0.03 && Math.hypot(s.x - g.stand.x, s.z - g.stand.z) < guardSkill(this.setup.level).leash;
    });
  }

  /** The ring is closing. Returns true when the header is over, one way or the other. */
  private updateHeading(real: number): boolean {
    const { stage, headAt } = this;
    const { heading, ball } = stage;
    const due = this.flight >= headAt;
    // The ball all but stops at the forehead, so a late touch still meets it.
    stage.slow(due ? 0.04 : RING_PACE, 0.12);
    if (due) this.late += real;
    heading.update(due ? -this.late : (headAt - this.flight) / RING_PACE, real);
    const { shot } = heading;
    if (due && shot) {
      heading.stop();
      const from = copy3(v3(), ball.p);
      ball.active = false;
      this.settle('cabeza', from, { from, target: shot.target, speed: shot.speed, note: shot.quality > 0.8 ? '' : shot.timing < 0 ? 'Saltaste antes de tiempo' : 'Le diste tarde' });
      return true;
    }
    if (this.late < LATE + 0.06) return false;
    heading.stop();
    stage.resetTime();
    this.settle('paso', ball.p);
    return true;
  }

  private touches(p: Spot, arm: number, top: number): boolean {
    const { ball } = this.stage;
    return ball.p.y < top && Math.hypot(ball.p.x - p.x, ball.p.z - p.z) < arm;
  }

  /** Reads the pass and goes for it. Returns true when the ball is cut. */
  private chase(g: Guard, dt: number): boolean {
    const { level } = this.setup;
    const { ball } = this.stage;
    const skill = guardSkill(level);
    const p = g.toy.group.position;
    const t = this.flight;
    if (t > 0.1 && !this.late && this.touches(p, 0.5, GUARD_Y)) {
      g.toy.play(ball.p.y > 1.1 ? 'header' : 'slide', { stiffness: 26 });
      return true;
    }
    if (t < g.wake) return false;
    const reach = earliest(this.path, t, p, skill.speed, {
      arm: 0.4,
      top: GUARD_Y,
      allow: (s) => Math.hypot(s.x - g.stand.x, s.z - g.stand.z) < skill.leash + (g.spec.role === 'marca' ? 1.6 : 0),
    });
    const mateT = this.meet?.t ?? 9;
    if (reach && reach.t < mateT + 0.12) {
      g.toy.play('run');
      const need = Math.hypot(reach.x - p.x, reach.z - p.z) / Math.max(0.1, reach.t - t);
      this.move(g.toy, reach, clamp(need * 1.05, 1.5, skill.speed), dt);
      if (!g.jumped && reach.y > 1.25 && reach.t - t < 0.2) {
        g.jumped = true;
        g.toy.play('header', { stiffness: 26 });
      }
      return false;
    }
    // Beaten: runs back to stand between the ball and the goal.
    const to = this.meet ?? ball.p;
    const d = Math.hypot(to.x, to.z) || 1;
    const back = Math.min(4.6, d * 0.45);
    g.toy.play('run');
    this.move(g.toy, { x: to.x - (to.x / d) * back + (g.home.x - to.x) * 0.16, z: to.z - (to.z / d) * back }, skill.speed * 0.72, dt);
    return false;
  }

  /** Balls that die near the line belong to the keeper. */
  private keeperClaims(dt: number): boolean {
    const { level } = this.setup;
    const { ball } = this.stage;
    const p = this.keeper.group.position;
    const speed = lerp(3.6, 5, level);
    if (this.flight < 0.3) return false;
    const s = earliest(this.path, this.flight, p, speed, { arm: 0.5, top: 2.4, allow: (q) => q.z < lerp(4.6, 6.4, level) && Math.abs(q.x) < 6 });
    if (s && s.t < (this.meet?.t ?? 9) - 0.05) {
      this.keeper.play('run');
      this.move(this.keeper, s, speed, dt);
    } else {
      const home = clamp(ball.p.x * 0.14, -1.7, 1.7);
      p.x = damp(p.x, home, 3, dt);
      this.face(this.keeper, ball.p, dt);
      if (this.keeper.playing !== 'keeperReady') this.keeper.play('keeperReady');
    }
    if (!this.touches(p, 0.72, 2.45)) return false;
    ball.active = false;
    this.keeper.play('hug', { stiffness: 20 });
    this.settle('arquero', p);
    return true;
  }

  private receive(): void {
    const { ball } = this.stage;
    const { finish } = this.setup.plan;
    if (ball.speed() > MAX_TOUCH) {
      // Bounces off the shin and away.
      ball.v.x = ball.v.x * 0.25 + range(-3, 3);
      ball.v.z *= 0.3;
      ball.v.y = range(2, 4);
      this.settle('fuerte', ball.p);
      return;
    }
    // Dead on the spot, before the next step of the ball: the finish starts right here.
    ball.active = false;
    this.settle(finish === 'cabeza' ? 'primera' : finish, ball.p);
  }

  /** How good the cross is: close to goal, unmarked and at head height. */
  private crossQuality(at: Spot, y: number): number {
    const near = 1 - smoothstep(4, 12, Math.hypot(at.x, at.z));
    const centred = at.z / (Math.hypot(at.x, at.z) || 1);
    let marker = 9;
    for (const g of this.guards) {
      const p = g.toy.group.position;
      marker = Math.min(marker, Math.hypot(p.x - at.x, p.z - at.z));
    }
    const free = smoothstep(0.6, 2.4, marker);
    const height = 1 - clamp(Math.abs(y - 1.75) / 0.7);
    return clamp(0.18 + 0.82 * (near * 0.38 + centred * 0.2 + free * 0.27 + height * 0.15));
  }

  private settle(reason: PassResult['reason'], at: Spot, header: HeadedShot | null = null): void {
    if (this.phase === 'after') return;
    this.phase = 'after';
    this.stage.tape.mark();
    this.calm();
    const ok = reason === 'control' || reason === 'primera' || reason === 'cabeza' || reason === 'pared';
    this.finish?.({ ok, reason, at: { x: at.x, z: at.z }, header });
  }

  /** The ball dies under the boot, on the very spot where it was met. */
  private settleBall(dt: number): void {
    const { ball } = this.stage;
    ball.p.y = damp(ball.p.y, BALL_R, 16, dt);
    copy3(ball.prev, ball.p);
    this.stage.spinBall(dt);
  }

  /** The passer runs onto the return of a one-two. */
  private chaseReturn(dt: number): void {
    const b = this.ballSpot();
    const yaw = Math.atan2(-b.x, -b.z);
    this.move(this.passer, { x: b.x - Math.sin(yaw) * 0.9, z: b.z - Math.cos(yaw) * 0.9 }, 5.8, dt);
  }

  private async epilogue(r: PassResult): Promise<void> {
    const { stage, mate, passer } = this;
    const { hud, audio, ball } = stage;
    stage.fx.trail.stop();
    this.calm();
    stage.control.stop();
    if (r.ok) {
      if (r.reason === 'cabeza') {
        // The header goes on without a pause.
        ball.active = false;
        return;
      }
      audio.pass();
      if (r.reason === 'pared') {
        // Laid back into the path of the passer, who shoots from wherever it stops.
        const { back } = this.setup.plan;
        const p = ball.p;
        const to = back ?? { x: p.x, z: p.z + 2 };
        const d = Math.hypot(to.x - p.x, to.z - p.z);
        const time = 0.62;
        p.y = BALL_R;
        ball.launch(v3((to.x - p.x) / time, d * 0.05, (to.z - p.z) / time), v3());
        mate.play('kickRasante', { stiffness: 34 });
        hud.toast('¡Tomá y dámela!', 'goal', 'Ahora pegale vos', 0.9);
        this.wallPass = true;
        passer.play('run');
        const mid = copy3(v3(), p);
        stage.director.set(
          passShot(stage.engine, { ball: () => ball.p, focus: () => ({ x: 0, z: 0 }), keep: () => [{ x: mid.x * 0.6, z: 4 }], height: 4.2 }),
          0.6,
        );
        await stage.wait(time, false);
        ball.active = false;
        this.wallPass = false;
        r.at = { x: ball.p.x, z: ball.p.z };
        return;
      }
      ball.active = false;
      ball.w.x = ball.w.y = ball.w.z = 0;
      this.trapped = true;
      if (r.reason === 'control') hud.toast('¡Qué pase!', 'goal', 'Ahora definí', 0.95);
      else hud.toast('¡De primera!', 'goal', 'Pegale ya', 0.8);
      mate.play('ready');
      await stage.wait(0.26, true);
      ball.p.y = BALL_R;
      this.trapped = false;
      return;
    }
    mate.mood = 'sad';
    const seconds = stage.canRewind ? 60 : 1.7;
    if (r.reason !== 'cortado') mate.play('slump');
    if (r.reason === 'paso') hud.toast('¡Se le pasó!', 'miss', 'Tocá el arco justo cuando se cierra el aro', seconds);
    else if (r.reason === 'cortado') {
      audio.body();
      hud.toast('¡La cortaron!', 'miss', this.cutNote(), seconds);
    } else if (r.reason === 'robo') {
      ball.active = false;
      audio.body();
      hud.toast('¡Te la robaron!', 'miss', 'Pasala antes de que se cierre el aro rojo', seconds);
    } else if (r.reason === 'arquero') {
      audio.glove();
      hud.toast('¡Del arquero!', 'miss', 'Más lejos del arco', seconds);
    } else if (r.reason === 'fuerte') {
      audio.body();
      hud.toast('¡Muy fuerte!', 'miss', 'No la pudo dominar', seconds);
    } else hud.toast(this.shortBall() ? '¡Corta!' : '¡Muy larga!', 'miss', this.shortBall() ? 'Le faltó fuerza' : 'Nadie llegó a esa', seconds);
    audio.gasp();
    r.rewound = await stage.offer('Esta jugada no cuenta');
    hud.hushAll();
  }

  private shortBall(): boolean {
    const last = this.path[this.path.length - 1];
    if (!last) return false;
    const far = Math.hypot(last.x - this.ball0.x, last.z - this.ball0.z);
    return far < Math.hypot(this.end.x - this.ball0.x, this.end.z - this.ball0.z) * 0.95;
  }

  private cutNote(): string {
    const k = this.kick;
    if (!k) return '';
    if (k.speed < 13) return 'Muy despacio: les diste tiempo';
    if (k.strike.y > -0.25) return 'Buscá el hueco, o pasala por arriba';
    return 'Más alta, o con comba para rodearlos';
  }

  /** `keep` lists who stays on the pitch for the finish. */
  dispose(keep: readonly Toy[] = []): void {
    this.marks.removeFromParent();
    this.ring.dispose();
    this.threat.dispose();
    for (const a of this.arrows) {
      a.geometry.dispose();
      a.material.dispose();
    }
    for (const t of [this.passer, this.mate, this.keeper, ...this.guards.map((g) => g.toy)]) if (!keep.includes(t)) this.stage.removeToy(t);
  }
}
