import { Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { KeeperBody, keeperSkill, type KeeperSkill } from '../../actors/keeper';
import { CELEBRATIONS, KICK_CONTACT, type ClipName } from '../../actors/pose';
import { Toy, randomLook, type Look } from '../../actors/toy';
import { aimShot, cornerShot, followShot } from '../../camera/director';
import { clamp, copy3, gauss, lerp, pick, range, TAU, v3, type V3 } from '../../core/math';
import { BASE_STATS, RED_ZONE, readSwipe, shotSpeed, shotSpin, type ShotStats, type SwipeFeatures } from '../../input/curve';
import type { BallEvent } from '../../physics/ball';
import { BALL_R, BAR_Y, GOAL_H, HALF_W, POST_X } from '../../physics/constants';
import { flyTo, solveAim } from '../../physics/solver';
import { call } from '../../ui/strings';
import type { Kit } from '../data/teams';
import type { Scenelet, Stage } from '../stage';

export interface RingSpec {
  x: number;
  y: number;
  r: number;
  points: number;
  /** Swing in metres and seconds per cycle. */
  move?: { x: number; y: number; period: number };
}

export interface WallSpec {
  count: number;
  /** Metres each player jumps; 0 keeps them on the ground. */
  jump: number;
  /** Metres from the ball. */
  distance?: number;
  /** Sideways shift from the ball-to-post line. */
  offset?: number;
}

export interface ShootSetup {
  x: number;
  z: number;
  shooter: Look;
  keeperKit: Kit;
  /** 0..1 */
  keeperLevel: number;
  stats?: ShotStats;
  penalty?: boolean;
  wall?: WallSpec & { kit: Kit };
  wind?: { x: number; z: number };
  rings?: readonly RingSpec[];
  /** Metres the kick can be moved to each side before shooting. */
  adjust?: number;
  /** Seconds to shoot before a defender arrives. */
  timeLimit?: number;
  fans?: readonly string[];
  /** Previous sides chosen by the player: a smart keeper studies them. */
  history?: number[];
}

export type Outcome = 'gol' | 'atajada' | 'palo' | 'barrera' | 'afuera' | 'tiempo';

export interface ShotResult {
  outcome: Outcome;
  /** Where the ball crossed the goal plane, if it did. */
  at: { x: number; y: number } | null;
  corner: boolean;
  ring: number;
  wood: boolean;
  curl: number;
  power: number;
  kmh: number;
}

class RingTarget {
  readonly mesh: Mesh<TorusGeometry, MeshStandardMaterial>;
  hit = false;
  private t = Math.random() * TAU;
  private pop = 0;
  constructor(readonly spec: RingSpec) {
    this.mesh = new Mesh(
      new TorusGeometry(spec.r, 0.055, 12, 40),
      new MeshStandardMaterial({ color: '#ffd02e', emissive: '#ff8a00', emissiveIntensity: 0.55, roughness: 0.3 }),
    );
    this.mesh.castShadow = true;
    this.place();
  }
  private place(): void {
    const m = this.spec.move;
    const k = m ? Math.sin((this.t / m.period) * TAU) : 0;
    this.mesh.position.set(this.spec.x + (m ? m.x * k : 0), this.spec.y + (m ? m.y * k : 0), 0.02);
  }
  update(dt: number): void {
    this.t += dt;
    this.place();
    this.pop = Math.max(0, this.pop - dt * 1.6);
    const s = 1 + Math.sin(this.t * 4) * 0.03 + this.pop * 0.5;
    this.mesh.scale.setScalar(s);
    this.mesh.material.emissiveIntensity = 0.55 + this.pop * 2;
  }
  contains(p: V3): boolean {
    return Math.hypot(p.x - this.mesh.position.x, p.y - this.mesh.position.y) < this.spec.r + 0.04;
  }
  celebrate(): void {
    this.hit = true;
    this.pop = 1;
  }
}

/** Seconds before the ball arrives when a keeper has to take off. */
const COMMIT = 0.47;

type Phase = 'idle' | 'aim' | 'run' | 'flight' | 'after';

/** One kick towards goal, from the first drag to the celebration. */
export class ShootPlay implements Scenelet {
  readonly kicker: Toy;
  readonly keeper: Toy;
  private readonly body: KeeperBody;
  private readonly skill: KeeperSkill;
  private readonly wall: Toy[] = [];
  private readonly wallBase: { x: number; z: number; delay: number; y: number }[] = [];
  private readonly rings: RingTarget[];
  private readonly stats: ShotStats;
  private phase: Phase = 'idle';
  private spot: V3;
  private shift = 0;
  private shiftDir: -1 | 0 | 1 = 0;
  private limit = 0;
  private runT = 0;
  private runFrom = { x: 0, z: 0 };
  private shot: { v: V3; w: V3; f: SwipeFeatures; speed: number } | null = null;
  private flight = 0;
  private sinceTouch = -1;
  private touched = { keeper: false, wall: false, wood: false as false | 'post' | 'bar' };
  private crossing: { x: number; y: number } | null = null;
  private ringPoints = 0;
  private goalAt: V3 | null = null;
  private brain = { decided: false, corrected: false, at: 0, ex: 0, ey: 0 };
  private drama = false;
  private settled = false;
  private finish: ((o: Outcome) => void) | null = null;
  private readonly handL = new Vector3();
  private readonly handR = new Vector3();
  private readonly keyDown = (e: KeyboardEvent): void => this.onKey(e, true);
  private readonly keyUp = (e: KeyboardEvent): void => this.onKey(e, false);
  /** Called as soon as the result is known, before the celebration. */
  onOutcome: ((r: ShotResult) => void) | null = null;

  constructor(
    private readonly stage: Stage,
    private readonly setup: ShootSetup,
    cast: { kicker?: Toy; keeper?: Toy } = {},
  ) {
    this.stats = setup.stats ?? BASE_STATS;
    this.skill = keeperSkill(setup.keeperLevel);
    this.spot = v3(setup.x, BALL_R, setup.z);
    this.kicker = cast.kicker ?? stage.addToy(new Toy(setup.shooter, 0));
    this.keeper = cast.keeper ?? stage.addToy(new Toy(randomLook(setup.keeperKit, 1, { gloves: '#ffffff', hero: true }), 1));
    this.body = new KeeperBody(this.keeper);
    this.rings = (setup.rings ?? []).map((r) => new RingTarget(r));
    for (const r of this.rings) stage.engine.scene.add(r.mesh);
    if (setup.wall) this.buildWall(setup.wall);
  }

  private buildWall(w: WallSpec & { kit: Kit }): void {
    const { x, z } = this.setup;
    const dist = w.distance ?? 7.6;
    // The wall covers the near post, as any coach would ask.
    const cover = x === 0 ? -1.5 : Math.sign(x) * 1.7;
    const dx = cover - x;
    const len = Math.hypot(dx, z);
    const ux = dx / len;
    const uz = -z / len;
    const cx = x + ux * dist + (w.offset ?? 0);
    const cz = z + uz * dist;
    const gap = 0.66;
    const used = new Set<number>([1]);
    for (let i = 0; i < w.count; i++) {
      let n = 2;
      while (used.has(n)) n = 2 + Math.floor(Math.random() * 20);
      used.add(n);
      const o = (i - (w.count - 1) / 2) * gap;
      const toy = this.stage.addToy(new Toy(randomLook(w.kit, n), 10 + i));
      const px = cx - uz * o;
      const pz = cz + ux * o;
      toy.place(px, pz, Math.atan2(x - px, z - pz));
      toy.play('wall', { at: Math.random() * 1.5 }).snap();
      this.wall.push(toy);
      this.wallBase.push({ x: px, z: pz, delay: range(0.02, 0.1), y: 0 });
    }
  }

  setVisible(on: boolean): void {
    for (const t of [this.kicker, this.keeper, ...this.wall]) t.group.visible = on;
    for (const r of this.rings) r.mesh.visible = on;
  }

  /** Sets the scene behind an intro card, before the first attempt. */
  preview(): void {
    this.prepare();
    this.stopInput();
    this.phase = 'idle';
  }

  /** Runs one attempt and resolves after its celebration. */
  async take(): Promise<ShotResult> {
    const { stage } = this;
    this.prepare();
    stage.scenelet = this;
    stage.onBall = (e) => this.onBall(e);
    const outcome = new Promise<Outcome>((resolve) => {
      this.finish = resolve;
    });
    const guard = stage.untilCancelled();
    try {
      const o = await Promise.race([outcome, guard.promise]);
      const result = this.describe(o);
      this.onOutcome?.(result);
      await this.epilogue(result);
      return result;
    } finally {
      guard.release();
      this.stopInput();
      stage.onBall = null;
      stage.scenelet = null;
      stage.calm();
    }
  }

  private prepare(): void {
    const { stage, setup } = this;
    const { x, z } = setup;
    stage.resetTime();
    stage.calm();
    this.shift = 0;
    this.placeBall();
    stage.ball.wind.x = setup.wind?.x ?? 0;
    stage.ball.wind.z = setup.wind?.z ?? 0;
    this.phase = 'aim';
    this.limit = setup.timeLimit ?? 0;
    this.shot = null;
    this.flight = 0;
    this.sinceTouch = -1;
    this.touched = { keeper: false, wall: false, wood: false };
    this.crossing = null;
    this.ringPoints = 0;
    this.goalAt = null;
    this.drama = false;
    this.settled = false;
    this.brain = { decided: false, corrected: false, at: 0, ex: 0, ey: 0 };
    this.body.held = false;
    for (const r of this.rings) r.hit = false;

    this.body.reset(this.keeperHome(), setup.penalty ? 0.3 : 0.7);
    this.kicker.mood = 'smile';
    this.kicker.brow = 0.6;
    this.kicker.twist.hips = this.kicker.twist.spine = this.kicker.twist.lean = 0;
    this.kicker.play('focus').snap();
    this.wall.forEach((t, i) => {
      const b = this.wallBase[i]!;
      b.y = 0;
      t.group.position.y = 0;
      t.mood = 'smile';
      t.play('wall').snap();
    });
    stage.pitch.focus(x * 0.9, Math.max(6, z - 1.5));
    stage.pitch.setWind(Math.hypot(setup.wind?.x ?? 0, setup.wind?.z ?? 0));
    stage.engine.focusShadows(x * 0.45, z * 0.45, Math.max(11, z * 0.62));
    stage.goal.setNetOpacity(0.92);
    stage.stadium.behindGoal.visible = true;
    stage.director.set(aimShot(stage.engine, () => this.spot), 0.75);
    stage.hud.wind(setup.wind ?? null);
    stage.input.use({
      start: (px, py) => this.phase === 'aim' && this.nearBall(px, py),
      move: (path) => this.onDrag(path),
      end: (path) => this.onRelease(path),
      cancel: () => this.clearAim(),
    });
    if (setup.adjust) {
      stage.hud.adjust((d) => {
        this.shiftDir = d;
      });
      addEventListener('keydown', this.keyDown);
      addEventListener('keyup', this.keyUp);
    }
  }

  private keeperHome(): number {
    const { x, z, penalty } = this.setup;
    if (penalty) return 0;
    // Covers the angle and leans to the side the wall leaves open.
    const open = this.setup.wall ? (x === 0 ? 0.55 : -Math.sign(x) * 0.5) : 0;
    return clamp((x / z) * 1.5 + open, -1.4, 1.4);
  }

  private placeBall(): void {
    this.spot.x = this.setup.x + this.shift;
    this.stage.resetBall(this.spot.x, this.spot.z);
    this.placeKicker();
  }

  private placeKicker(): void {
    const { x, z } = this.spot;
    const yaw = Math.atan2(-x, -z);
    const side = this.stage.engine.portrait ? 0.86 : 1.25;
    const back = this.stage.engine.portrait ? 0.85 : 1.3;
    // To the left of the ball and a couple of steps back: right-footed.
    const kx = x + Math.cos(yaw) * side - Math.sin(yaw) * back;
    const kz = z - Math.sin(yaw) * side - Math.cos(yaw) * back;
    this.runFrom = { x: kx, z: kz };
    this.kicker.place(kx, kz, yaw);
  }

  private stopInput(): void {
    this.stage.input.use(null);
    this.stage.hud.adjust(null);
    this.shiftDir = 0;
    removeEventListener('keydown', this.keyDown);
    removeEventListener('keyup', this.keyUp);
    this.clearAim();
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    const dir = e.key === 'ArrowLeft' || e.key === 'a' ? -1 : e.key === 'ArrowRight' || e.key === 'd' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    if (down) this.shiftDir = dir;
    else if (this.shiftDir === dir) this.shiftDir = 0;
  }

  // Aiming ------------------------------------------------------------------

  private nearBall(px: number, py: number): boolean {
    const b = this.stage.toScreen(this.spot.x, BALL_R, this.spot.z);
    const r = Math.max(74, Math.min(this.stage.engine.width, this.stage.engine.height) * 0.17);
    const ok = Math.hypot(px - b.x, py - b.y) < r;
    if (ok) this.stage.hud.guidePath(null);
    else this.stage.hud.hint('Arrancá el dedo desde la pelota');
    return ok;
  }

  private clearAim(): void {
    const { hud, fx } = this.stage;
    hud.power(null);
    hud.swipe(null);
    fx.dots.hide();
  }

  /** Pixels between the ball and the middle of the goal: the swipe's yardstick. */
  private reference(): number {
    const a = this.stage.toScreen(this.spot.x, BALL_R, this.spot.z);
    const b = this.stage.toScreen(0, 1.2, 0);
    return Math.max(90, Math.hypot(a.x - b.x, a.y - b.y));
  }

  private onDrag(path: Parameters<typeof readSwipe>[0]): void {
    if (this.phase !== 'aim') return;
    const { hud, fx } = this.stage;
    hud.hint(null);
    hud.swipe(path);
    const f = readSwipe(path, this.reference());
    if (!f.valid) {
      hud.power(0);
      fx.dots.hide();
      return;
    }
    hud.power(f.power);
    const plan = this.plan(f, false);
    if (!plan) return;
    const pts: V3[] = [];
    flyTo(0, this.spot, plan.v, plan.w, this.stage.ball.wind, pts);
    fx.dots.show(pts);
  }

  private onRelease(path: Parameters<typeof readSwipe>[0]): void {
    if (this.phase !== 'aim') return;
    const f = readSwipe(path, this.reference());
    const plan = f.valid ? this.plan(f, true) : null;
    this.clearAim();
    if (!plan) {
      this.stage.hud.hint('Deslizá con ganas hacia el arco');
      return;
    }
    this.shoot(plan);
  }

  /** Turns a swipe into a launch. `real` adds the human error of the kick. */
  private plan(f: SwipeFeatures, real: boolean): { v: V3; w: V3; f: SwipeFeatures; speed: number } | null {
    const target = this.target(f.end);
    if (!target) return null;
    const dist = Math.hypot(this.spot.x - target.x, this.spot.z);
    if (real) {
      const wild = clamp((f.power - RED_ZONE) / (1 - RED_ZONE));
      const sigma = ((0.075 + wild * 0.24 + Math.abs(f.curl) * 0.03) / this.stats.precision) * clamp(dist / 13, 0.7, 1.9);
      target.x += gauss() * sigma;
      target.y += gauss() * sigma * 0.75 + (wild * 0.42) / this.stats.precision;
      target.y = Math.max(BALL_R, target.y);
    }
    const speed = shotSpeed(f.power, dist, this.stats);
    const w = shotSpin(f.curl, f.power, this.stats, dist);
    // Solved in still air on purpose: beating the wind is up to the player.
    const aim = solveAim(this.spot, target, speed, w, v3());
    return { v: aim.v, w, f, speed };
  }

  private target(end: { x: number; y: number }): V3 | null {
    const { stage } = this;
    const p = stage.pickGoal(end.x, end.y);
    if (!p || p.y > 60) return null;
    if (p.y < BALL_R) {
      // The finger stopped short of the goal line: a daisy cutter that way.
      const g = stage.pickGround(end.x, end.y);
      if (!g || g.z >= this.spot.z - 0.2) return null;
      const k = this.spot.z / (this.spot.z - g.z);
      return v3(this.spot.x + (g.x - this.spot.x) * Math.min(k, 3), BALL_R + 0.06, 0);
    }
    // Gentle help near the frame; way over is still way over.
    const roof = GOAL_H - 0.2;
    const y = p.y > roof ? roof + (p.y - roof) * 0.42 : p.y;
    const wide = HALF_W - 0.16;
    const ax = Math.abs(p.x);
    const x = ax > wide ? Math.sign(p.x) * (wide + (ax - wide) * 0.6) : p.x;
    return v3(x, y, 0);
  }

  // Kick and flight -----------------------------------------------------------

  private shoot(plan: NonNullable<ShootPlay['shot']>): void {
    this.shot = plan;
    this.phase = 'run';
    this.runT = 0;
    this.stage.input.use(null);
    this.stage.hud.adjust(null);
    this.stage.hud.hint(null);
    this.stage.hud.timer(null);
    this.shiftDir = 0;
    this.kicker.play('run', { stiffness: 22 });
    // A penalty keeper may gamble on a side just before contact.
    if (this.setup.penalty && Math.random() < this.skill.guess) {
      const h = this.setup.history ?? [];
      const read = h.length ? h.reduce((a, b) => a + Math.sign(b), 0) / h.length : 0;
      const right = Math.random() < 0.5 + read * 0.32 * this.setup.keeperLevel;
      this.guess = { x: (right ? 1 : -1) * range(1.9, 2.9), y: range(0.4, 1.7) };
    } else this.guess = null;
  }
  private guess: { x: number; y: number } | null = null;

  private launch(): void {
    const { stage, shot } = this;
    if (!shot) return;
    const { ball, fx, audio, director } = stage;
    this.phase = 'flight';
    this.flight = 0;
    ball.capsules = [...this.keeper.capsules, ...this.wall.flatMap((t) => t.capsules)];
    ball.launch(shot.v, shot.w);
    audio.kick(shot.f.power);
    fx.particles.turf(this.spot, ball.v, 14);
    const spicy = Math.abs(shot.f.curl) > 0.35;
    fx.trail.start(clamp(0.35 + shot.f.power * 0.6 + (spicy ? 0.25 : 0)), spicy ? '#ffe98a' : '#ffffff');
    director.shake(shot.f.power * 0.25);
    director.set(followShot(stage.engine, stage.ballAt, copy3(v3(), this.spot)), 0.45);
    this.brain.at = this.skill.reaction * range(0.88, 1.12);
    this.brain.ex = gauss() * this.skill.error * 0.7;
    this.brain.ey = gauss() * this.skill.error * 0.4;

    // The director peeks at the clean flight to know if this one is special.
    const end = flyTo(0, ball.p, ball.v, ball.w, ball.wind);
    const ax = Math.abs(end.x);
    const corner = ax > 2.35 && ax < POST_X + 0.25 && end.y > 1.55 && end.y < BAR_Y + 0.25;
    const frame = (Math.abs(ax - POST_X) < 0.24 && end.y < BAR_Y) || (Math.abs(end.y - BAR_Y) < 0.24 && ax < POST_X);
    this.drama = end.hit && (corner || frame);
    this.dramaAt = { x: clamp(end.x, -POST_X, POST_X), y: clamp(end.y, 0.4, BAR_Y) };

    this.wall.forEach((t, i) => {
      const jump = this.setup.wall?.jump ?? 0;
      if (jump > 0) this.wallBase[i]!.delay = range(0.02, 0.12);
      t.mood = 'open';
    });
  }
  private dramaAt = { x: 0, y: 0 };

  private onBall(e: BallEvent): void {
    if (this.phase !== 'flight') return;
    switch (e.type) {
      case 'line': {
        this.crossing = { x: e.p.x, y: e.p.y };
        for (const r of this.rings) {
          if (r.hit || !r.contains(e.p)) continue;
          r.celebrate();
          this.ringPoints += r.spec.points;
          this.stage.audio.ring();
          this.stage.fx.particles.sparks(r.mesh.position, 34, ['#ffd02e', '#ff8a00', '#ffffff']);
        }
        break;
      }
      case 'goal':
        this.goalAt = copy3(v3(), e.p);
        this.settle('gol');
        break;
      case 'post':
      case 'bar':
        this.touched.wood = e.type;
        this.sinceTouch = 0;
        this.stage.slow(0.28, 0.5);
        break;
      case 'hit':
        if (e.capsule.owner === 1) this.onSave(e.capsule.tag === 'hand', e.speed);
        else if (e.capsule.owner >= 10) {
          this.touched.wall = true;
          this.sinceTouch = 0;
          this.stage.director.shake(0.25);
        }
        break;
      default:
        break;
    }
  }

  private onSave(hands: boolean, speed: number): void {
    const { stage, body } = this;
    const { ball } = stage;
    const first = !this.touched.keeper;
    this.touched.keeper = true;
    this.sinceTouch = 0;
    if (!hands) {
      // Off the body, never into the keeper's own goal at full speed.
      if (ball.v.z < 0) ball.v.z *= 0.35;
      return;
    }
    const stretch = body.extension;
    if (first && stretch < 0.75 && speed < 24 && Math.random() < this.skill.hold) {
      ball.active = false;
      body.hold();
      this.settle('atajada');
      return;
    }
    // A parry: push it away from the goal and to the outside.
    const s = Math.sign(ball.p.x - body.homeX) || 1;
    ball.v.z = Math.max(ball.v.z, range(2.2, 4.5));
    ball.v.x = ball.v.x * 0.5 + s * range(1.5, 4.5);
    ball.v.y = Math.max(ball.v.y * 0.6, range(0.5, 3));
    stage.fx.particles.sparks(ball.p, 12, ['#ffffff', '#d9f2ff']);
    if (first && stretch > 0.7) {
      stage.slow(0.22, 0.65);
      stage.director.set(cornerShot(stage.engine, ball.p.x, ball.p.y, stage.ballAt), 0.3);
      this.drama = false;
    }
  }

  private settle(o: Outcome): void {
    if (this.settled) return;
    this.settled = true;
    this.phase = 'after';
    this.finish?.(o);
  }

  private thinkKeeper(dt: number): void {
    const { body, skill, brain } = this;
    if (this.touched.keeper || this.touched.wood) return;
    if (!brain.decided) {
      if (this.guess && this.flight >= 0) {
        brain.decided = true;
        body.dive(this.guess.x, this.guess.y, skill.speed * 0.95);
        return;
      }
      if (this.flight < brain.at) return;
      const p = this.readBall(1);
      if (!p) return;
      if (p.t > COMMIT) {
        // Plenty of time: side steps under the ball and keeps reading it.
        body.shuffle(clamp(p.x, -1.9, 1.9), dt, 0.5 + skill.speed * 0.17);
        return;
      }
      brain.decided = true;
      if (Math.abs(p.x) > HALF_W + 0.55 || p.y > BAR_Y + 0.5) {
        // Going out: the keeper just watches it.
        brain.corrected = true;
        return;
      }
      body.dive(p.x, clamp(p.y, 0.2, 2.5), skill.speed);
      body.pace(p.t);
    } else if (!brain.corrected && this.flight > brain.at + 0.16) {
      brain.corrected = true;
      const p = this.readBall(0.4);
      if (p) body.adjust(p.x, clamp(p.y, 0.2, 2.5), this.guess ? 0.12 : 0.3 + skill.readCurve * 0.35);
    }
  }

  /** Where the keeper believes the ball will arrive. */
  private readBall(errorScale: number): { x: number; y: number; t: number } | null {
    const { ball } = this.stage;
    const k = this.skill.readCurve;
    // Every keeper sees the dip coming; the side spin is what fools them.
    const w = v3(ball.w.x, ball.w.y * k, ball.w.z);
    const end = flyTo(this.body.z + 0.1, ball.p, ball.v, w, v3());
    if (!end.hit) return null;
    const { ex, ey } = this.brain;
    return { x: end.x + ex * errorScale, y: Math.max(0.15, end.y + ey * errorScale), t: end.t };
  }

  update(dt: number, real: number): void {
    const { stage, setup } = this;
    if (this.phase === 'aim') {
      if (this.shiftDir && setup.adjust) {
        const next = clamp(this.shift + this.shiftDir * 1.7 * real, -setup.adjust, setup.adjust);
        if (next !== this.shift) {
          this.shift = next;
          this.placeBall();
          stage.ball.wind.x = setup.wind?.x ?? 0;
          stage.ball.wind.z = setup.wind?.z ?? 0;
        }
      }
      if (setup.timeLimit) {
        this.limit -= dt;
        stage.hud.timer(this.limit / setup.timeLimit);
        if (this.limit <= 0) {
          this.stopInput();
          stage.hud.timer(null);
          this.settle('tiempo');
        }
      }
      this.body.shuffle(this.body.homeX + Math.sin(performance.now() / 700) * 0.28, dt);
    }

    if (this.phase === 'run') {
      this.runT += dt;
      const T = 0.36;
      const k = clamp(this.runT / T);
      const yaw = this.kicker.group.rotation.y;
      const px = this.spot.x + Math.cos(yaw) * 0.27 - Math.sin(yaw) * 0.16;
      const pz = this.spot.z - Math.sin(yaw) * 0.27 - Math.cos(yaw) * 0.16;
      this.kicker.group.position.x = lerp(this.runFrom.x, px, k);
      this.kicker.group.position.z = lerp(this.runFrom.z, pz, k);
      if (k >= 1 && this.kicker.playing !== 'kick') this.kicker.play('kick', { stiffness: 34 });
      if (this.guess && !this.brain.decided && this.runT > T + KICK_CONTACT - 0.12) {
        this.brain.decided = true;
        this.body.dive(this.guess.x, this.guess.y, this.skill.speed * 0.95);
      }
      if (this.runT >= T + KICK_CONTACT) this.launch();
    }

    if (this.phase === 'flight' || this.phase === 'after') {
      this.flight += dt;
      this.updateWall();
    }
    if (this.phase === 'flight') {
      this.thinkKeeper(dt);
      this.watchFlight(dt);
    }
    this.body.update(dt);
    this.body.lookAt(stage.ballAt());
    for (const r of this.rings) r.update(dt);

    if (this.phase === 'flight' || this.phase === 'after') {
      this.keeper.updateCapsules(dt);
      for (const t of this.wall) t.updateCapsules(dt);
    }
    if (this.body.held) {
      this.keeper.handWorld('L', this.handL);
      this.keeper.handWorld('R', this.handR);
      this.body.grip(stage.ball.p, this.handL, this.handR);
      copy3(stage.ball.prev, stage.ball.p);
    }
  }

  private updateWall(): void {
    const jump = this.setup.wall?.jump ?? 0;
    if (jump <= 0) return;
    const v0 = Math.sqrt(2 * 9.81 * jump);
    this.wall.forEach((t, i) => {
      const b = this.wallBase[i]!;
      const time = this.flight - b.delay;
      if (time < 0) return;
      if (t.playing !== 'wallJump') t.play('wallJump', { stiffness: 30 });
      t.group.position.y = Math.max(0, v0 * time - 4.905 * time * time);
    });
  }

  private watchFlight(dt: number): void {
    const { stage } = this;
    const { ball } = stage;
    if (this.sinceTouch >= 0) this.sinceTouch += dt;
    if (this.drama && ball.p.z < 5.2) {
      this.drama = false;
      stage.slow(0.26, 0.85);
      stage.director.set(cornerShot(stage.engine, this.dramaAt.x, this.dramaAt.y, stage.ballAt), 0.32);
    }
    const gone = ball.p.z < -1.2 && !ball.inMouth;
    const away = this.sinceTouch > (ball.p.z < 2.5 ? 1.05 : 0.65);
    const dead = this.flight > 0.6 && ball.speed() < 0.5;
    if (!gone && !away && !dead && this.flight < 4.2) return;
    if (this.touched.keeper) this.settle('atajada');
    else if (this.touched.wood) this.settle('palo');
    else if (this.touched.wall) this.settle('barrera');
    else this.settle('afuera');
  }

  // Result ----------------------------------------------------------------------

  private describe(outcome: Outcome): ShotResult {
    const at = this.goalAt ? { x: this.goalAt.x, y: this.goalAt.y } : this.crossing;
    return {
      outcome,
      at,
      corner: outcome === 'gol' && !!at && Math.abs(at.x) > 2.45 && at.y > 1.6,
      ring: outcome === 'gol' ? this.ringPoints : 0,
      wood: !!this.touched.wood,
      curl: this.shot?.f.curl ?? 0,
      power: this.shot?.f.power ?? 0,
      kmh: Math.round((this.shot?.speed ?? 0) * 3.6),
    };
  }

  private async epilogue(r: ShotResult): Promise<void> {
    const { stage, kicker, keeper } = this;
    const { hud, audio } = stage;
    stage.fx.trail.stop();
    if (r.outcome === 'gol') {
      const special = r.corner || Math.abs(r.curl) > 0.55;
      const text = r.corner ? call('corner') : Math.abs(r.curl) > 0.55 ? call('curl') : call('goal');
      hud.toast(text, 'goal', r.wood ? 'Palo y adentro' : `${r.kmh} km/h`, 2);
      stage.celebrateGoal(special ? 1 : 0.75, this.setup.fans ?? [this.setup.shooter.kit.base, this.setup.shooter.kit.second]);
      kicker.mood = 'open';
      keeper.mood = 'sad';
      kicker.play('jumpFist');
      await stage.waitOrTap(special ? 1.5 : 1.15);
      const clip: ClipName = pick(CELEBRATIONS);
      kicker.play(clip);
      kicker.group.rotation.y = 0;
      stage.resetTime();
      stage.closeUp(kicker, 0, 0.75);
      await stage.waitOrTap(1.9, 0.35);
      return;
    }
    kicker.mood = 'sad';
    const { outcome } = r;
    if (outcome === 'atajada') hud.toast(call('save'), 'save');
    else if (outcome === 'palo') hud.toast(this.touched.wood === 'bar' ? call('bar') : call('wood'), 'miss');
    else if (outcome === 'barrera') hud.toast(call('wall'), 'miss');
    else if (outcome === 'tiempo') hud.toast('¡TE LA SACARON!', 'miss', 'Pateá antes de que se cierre');
    else hud.toast((r.at?.y ?? 0) > BAR_Y ? call('over') : call('wide'), 'miss');
    audio.gasp();
    kicker.play(Math.random() < 0.6 ? 'headHold' : 'slump');
    if (outcome === 'atajada') keeper.mood = 'smile';
    for (const t of this.wall) t.mood = 'smile';
    await stage.waitOrTap(1.7, 0.6);
  }

  dispose(): void {
    this.stopInput();
    for (const r of this.rings) {
      r.mesh.removeFromParent();
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    this.stage.removeToy(this.kicker);
    this.stage.removeToy(this.keeper);
    for (const t of this.wall) this.stage.removeToy(t);
    this.stage.hud.wind(null);
    this.stage.hud.timer(null);
  }

  /** Animated finger path for the first kick of a new player. */
  showGuide(): void {
    const a = this.stage.toScreen(this.spot.x, BALL_R, this.spot.z);
    const b = this.stage.toScreen(-2.6, 1.9, 0);
    this.stage.hud.guidePath(a, b);
    this.stage.hud.hint('Deslizá desde la pelota al arco. Si curvás el dedo, sale con rosca');
  }
}
