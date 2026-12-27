import { Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { KeeperBody, keeperSkill, type KeeperSkill } from '../../actors/keeper';
import { CELEBRATIONS, KICKS, KICK_CONTACT, type ClipName } from '../../actors/pose';
import { Toy, randomLook, type Look } from '../../actors/toy';
import { aimShot, cornerShot, followShot, watchShot } from '../../camera/director';
import { clamp, copy3, damp, gauss, lerp, pick, range, TAU, v3, type V3 } from '../../core/math';
import { Threat } from '../../fx/threat';
import { BASE_STATS, launchKick, styleOf, yawOf, type Aim, type Kick, type ShotStats, type Strike } from '../../input/kick';
import type { BallEvent } from '../../physics/ball';
import { BALL_R, BAR_Y, HALF_W, POST_X, WALL_DIST } from '../../physics/constants';
import { flyTo, reachPlane, solveAim } from '../../physics/solver';
import { call, featCall } from '../../ui/strings';
import type { Kit } from '../data/teams';
import { goalFeats, isCorner, multOf, readMiss, type FeatId, type Miss, type MissFacts, type WallPass } from '../feats';
import type { KickGoal } from './control';
import type { Scenelet, Stage } from '../stage';

export interface RingSpec {
  x: number;
  y: number;
  r: number;
  points: number;
  /** Swing in metres and seconds per cycle. */
  move?: { x: number; y: number; period: number };
  /** Gives the star of the level instead of points. */
  star?: boolean;
}

export interface WallSpec {
  count: number;
  /** Metres each player jumps; 0 keeps them on the ground. */
  jump: number;
  /** Metres from the ball. */
  distance?: number;
  /** Sideways shift from the ball-to-post line. */
  offset?: number;
  /** Metres of daylight in the middle of a split wall. */
  gap?: number;
  /** Someone lies down behind the wall, so nothing goes under it. */
  lying?: boolean;
}

export interface ShootSetup {
  x: number;
  z: number;
  shooter: Look;
  keeperKit: Kit;
  /** 0..1 */
  keeperLevel: number;
  /** A lesson: the keeper leaves half of the goal open and reacts late. */
  lesson?: boolean;
  stats?: ShotStats;
  penalty?: boolean;
  wall?: WallSpec & { kit: Kit };
  wind?: { x: number; z: number };
  rings?: readonly RingSpec[];
  /** The player can walk around the ball to choose the angle. The ball never moves. */
  orbit?: boolean;
  /** No portrait of the scorer after an ordinary goal: straight to the next kick. */
  quick?: boolean;
  /** Seconds to shoot before a defender arrives. */
  timeLimit?: number;
  /** Shirt of the defender who runs in while the clock ticks. With a cast, one of its guards does it. */
  presser?: Kit;
  /** The keeper comes off the line, in m/s. */
  rush?: number;
  /** Metres off the line where the keeper waits. */
  keeperOut?: number;
  fans?: readonly string[];
  /** Previous sides chosen by the player: a smart keeper studies them. */
  history?: number[];
}

/** Players who are already on the pitch, right where a pass has left them. */
export interface Cast {
  kicker: Toy;
  keeper: Toy;
  guards: readonly Toy[];
  /** Team-mates who have done their part and stay around. */
  mates?: readonly Toy[];
}

/** A header after a cross: aimed and timed by the player while the ball was in the air. */
export interface HeadedShot {
  from: V3;
  target: { x: number; y: number };
  speed: number;
  /** What the timing did to it, told when it does not go in. */
  note?: string;
}

export type Outcome = 'gol' | 'atajada' | 'palo' | 'barrera' | 'afuera' | 'tiempo';

export interface ShotResult {
  outcome: Outcome;
  /** Where the ball crossed the goal plane, if it did. */
  at: { x: number; y: number } | null;
  corner: boolean;
  /** Points of the rings it went through. */
  ring: number;
  /** It went through the ring of the star. */
  star: boolean;
  wood: boolean;
  /** -1..1, positive bends to the left. */
  curl: number;
  /** 0..1 */
  power: number;
  strike: Strike;
  kmh: number;
  /** What made it an excellent goal, if anything did. */
  feats: FeatId[];
  /** What was missing, when it did not go in. */
  miss: Miss | null;
  /** The player took it back, and whoever set the scene has to set it again. */
  rewound?: boolean;
}

/** What the mode has to say about a kick, right after it is decided. */
export interface Echo {
  coins?: number;
  /** The streak was already burning, or this one lit it. */
  fire?: boolean;
  ignited?: boolean;
  /**
   * After a miss: a big button to go again at once, straight on because the
   * mode has its own question to ask, or the end of it all. Without it, the
   * game goes on by itself.
   */
  next?: 'retry' | 'end' | 'over';
  /** Small print under the button. */
  note?: string;
  /** Clears everything the kick has left behind. Whoever has it can use "Rebobinar". */
  undo?: () => void;
}

export class RingTarget {
  readonly mesh: Mesh<TorusGeometry, MeshStandardMaterial>;
  hit = false;
  private t = Math.random() * TAU;
  private pop = 0;
  constructor(readonly spec: RingSpec) {
    this.mesh = new Mesh(
      new TorusGeometry(spec.r, spec.star ? 0.045 : 0.05, 12, 48),
      new MeshStandardMaterial({ color: spec.star ? '#7fe3ff' : '#ffc928', emissive: spec.star ? '#1aa7e0' : '#ff9d00', emissiveIntensity: 0.5, roughness: 0.3 }),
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
    const s = 1 + Math.sin(this.t * 4) * 0.025 + this.pop * 0.5;
    this.mesh.scale.setScalar(s);
    this.mesh.material.emissiveIntensity = 0.45 + Math.sin(this.t * 4) * 0.15 + this.pop * 2;
  }
  contains(p: V3): boolean {
    return Math.hypot(p.x - this.mesh.position.x, p.y - this.mesh.position.y) < this.spec.r + 0.04;
  }
  celebrate(): void {
    this.hit = true;
    this.pop = 1;
  }
}

/** What "Rebobinar" promises after a miss. */
export const UNDO_NOTE = 'Este tiro no cuenta';
/** Beat between the ball meeting the forehead and leaving it. */
const HEADER_HOLD = 0.06;
/** Run-up from the last step to the ball. */
const RUN = 0.3;
/** How far around the ball the player can walk, to each side. */
export const MAX_ORBIT = (25 * Math.PI) / 180;
/** Half the shoulders of a player in the wall. */
const SHOULDER = 0.3;
const WALL_STEP = 0.62;
/** Nobody blocks a shot from closer than this. */
const BLOCK_DIST = 4.4;

type Phase = 'idle' | 'aim' | 'run' | 'flight' | 'after';
type Shot = Kick;

/** One kick towards goal, from the first drag to the celebration. */
export class ShootPlay implements Scenelet {
  readonly kicker: Toy;
  readonly keeper: Toy;
  private readonly body: KeeperBody;
  private readonly skill: KeeperSkill;
  private readonly wall: Toy[] = [];
  private readonly wallBase: { x: number; z: number; delay: number }[] = [];
  private lying: Toy | null = null;
  private presser: { toy: Toy; from: { x: number; z: number } } | null = null;
  /** Defenders left over from the pass, who may still get in the way. */
  private readonly guards: { toy: Toy; to: { x: number; z: number } }[] = [];
  private readonly threat = new Threat();
  /** Where the kicker waits, a couple of steps behind the ball. */
  private stance = { x: 0, z: 0, yaw: 0 };
  /** The play goes on from a pass: everyone keeps their place. */
  private readonly live: boolean;
  private readonly mates: readonly Toy[];
  private readonly rings: RingTarget[];
  private readonly stats: ShotStats;
  private phase: Phase = 'idle';
  private readonly spot: V3;
  /** Radians the player has turned around the ball. It stays from one kick to the next. */
  private orbit = 0;
  private orbitTo = 0;
  /** How opaque the kicker is. */
  private solid = 1;
  /** The next attempt starts at once: the camera hurries back. */
  private hurry = false;
  /** Line of the wall: where its middle is, where it looks and how far it reaches. */
  private wallLine: { x: number; z: number; ux: number; uz: number; half: number } | null = null;
  private wallPass: { outside: number; side: number } | null = null;
  /** What the ball was lacking when it met the wall. */
  private wallHit: { height: number; needed: number } | null = null;
  private finger = false;
  /** Where the clean flight was going. */
  private aimed: { x: number; y: number } | null = null;
  private golden = false;
  private limit = 0;
  private runT = 0;
  private runFrom = { x: 0, z: 0 };
  private shot: Shot | null = null;
  private header: HeadedShot | null = null;
  private flight = 0;
  private sinceTouch = -1;
  private touched = { keeper: false, wall: false, wood: false as false | 'post' | 'bar' };
  private crossing: { x: number; y: number } | null = null;
  private ringPoints = 0;
  private starHit = false;
  private goalAt: V3 | null = null;
  private brain = { decided: false, corrected: false, at: 0, ex: 0, ey: 0 };
  private drama = false;
  private settled = false;
  /** 0..1, how far the camera has leaned in for the close-up. */
  private lean = 0;
  private leanTo = 0;
  private finish: ((o: Outcome) => void) | null = null;
  private readonly handL = new Vector3();
  private readonly handR = new Vector3();
  /** Called as soon as the result is known, before the celebration. */
  onStep: ((step: 'aim' | 'strike') => void) | null = null;
  onOutcome: ((r: ShotResult) => Echo | void) | null = null;
  private echo: Echo = {};
  /** The last miss is being taken back. */
  private back = false;

  constructor(
    private readonly stage: Stage,
    private readonly setup: ShootSetup,
    cast: Cast | null = null,
  ) {
    this.stats = setup.stats ?? BASE_STATS;
    this.skill = { ...keeperSkill(setup.keeperLevel), ...(setup.lesson ? { reaction: 0.8, commit: 0.16, speed: 2 } : null) };
    this.spot = v3(setup.x, BALL_R, setup.z);
    this.live = !!cast;
    this.mates = cast?.mates?.filter((t) => t !== cast.kicker) ?? [];
    for (const t of this.mates) t.play('hop');
    this.kicker = cast?.kicker ?? stage.addToy(new Toy(setup.shooter, 0));
    this.keeper = cast?.keeper ?? stage.addToy(new Toy(randomLook(setup.keeperKit, 1, { gloves: '#ffffff', hero: true }), 1));
    this.body = new KeeperBody(this.keeper);
    this.rings = (setup.rings ?? []).map((r) => new RingTarget(r));
    for (const r of this.rings) stage.engine.scene.add(r.mesh);
    if (setup.wall) this.buildWall(setup.wall);
    stage.engine.scene.add(this.threat.group);
    if (cast) this.enlist(cast.guards);
    else if (setup.presser) {
      const toy = stage.addToy(new Toy(randomLook(setup.presser, 4), 40));
      const side = Math.sign(setup.x) || 1;
      // Comes across from the front, where the player can see it.
      this.presser = { toy, from: { x: setup.x + side * 5.4, z: Math.max(3, setup.z - 5) } };
    }
  }

  /** Turns the defenders of the pass into one who presses and others who cover, from where they stand. */
  private enlist(toys: readonly Toy[]): void {
    const { x, z } = this.setup;
    const d = Math.hypot(x, z) || 1;
    const all = toys.map((toy) => {
      const p = toy.group.position;
      const ahead = ((x - p.x) * x + (z - p.z) * z) / d;
      const aside = ((p.x - x) * z - (p.z - z) * x) / d;
      return { toy, ahead, aside, far: Math.hypot(p.x - x, p.z - z) };
    });
    // Whoever is closest, unless that one is covering the goal.
    const cost = (g: (typeof all)[number]): number => g.far + (g.ahead > 1.5 && Math.abs(g.aside) < g.ahead * 0.7 ? 5 : 0);
    const first = this.setup.timeLimit ? [...all].sort((a, b) => cost(a) - cost(b))[0] : undefined;
    if (first) this.presser = { toy: first.toy, from: { x: first.toy.group.position.x, z: first.toy.group.position.z } };
    for (const g of all) {
      if (g === first) continue;
      const p = g.toy.group.position;
      const to = { x: p.x, z: p.z };
      if (g.ahead > 0 && Math.abs(g.aside) < 3.5) {
        // Backs off to cover, but never glued to the boot.
        const ahead = clamp(g.ahead, Math.min(BLOCK_DIST, d * 0.5), d - 2);
        const aside = g.aside * 0.9;
        to.x = x - (x / d) * ahead + (z / d) * aside;
        to.z = z - (z / d) * ahead - (x / d) * aside;
      } else if (g.far > 5) {
        to.x = lerp(p.x, x, 0.35);
        to.z = lerp(p.z, z, 0.35);
      }
      this.guards.push({ toy: g.toy, to });
    }
  }

  private buildWall(w: WallSpec & { kit: Kit }): void {
    const { x, z } = this.setup;
    const dist = w.distance ?? WALL_DIST;
    // The wall covers the near post, as any coach would ask.
    const cover = x === 0 ? -1.5 : Math.sign(x) * 1.7;
    const dx = cover - x;
    const len = Math.hypot(dx, z);
    const ux = dx / len;
    const uz = -z / len;
    const cx = x + ux * dist + (w.offset ?? 0);
    const cz = z + uz * dist;
    const step = WALL_STEP;
    const hole = w.gap ?? 0;
    this.wallLine = { x: cx, z: cz, ux, uz, half: ((w.count - 1) * step + hole) / 2 + SHOULDER };
    const used = new Set<number>([1]);
    const number = (): number => {
      let n = 2;
      while (used.has(n)) n = 2 + Math.floor(Math.random() * 20);
      used.add(n);
      return n;
    };
    const half = Math.ceil(w.count / 2);
    for (let i = 0; i < w.count; i++) {
      const o = (i - (w.count - 1) / 2) * step + (hole ? (i < half ? -hole / 2 : hole / 2) : 0);
      const toy = this.stage.addToy(new Toy(randomLook(w.kit, number()), 10 + i));
      const px = cx - uz * o;
      const pz = cz + ux * o;
      toy.place(px, pz, Math.atan2(x - px, z - pz));
      toy.play('wall', { at: Math.random() * 1.5 }).snap();
      this.wall.push(toy);
      this.wallBase.push({ x: px, z: pz, delay: range(0.02, 0.1) });
    }
    if (w.lying) {
      const toy = this.stage.addToy(new Toy(randomLook(w.kit, number()), 30));
      const bx = cx + ux * 0.62;
      const bz = cz + uz * 0.62;
      // Stretched along the wall, with the back to the ball.
      const yaw = Math.atan2(-ux, -uz) + Math.PI;
      const tall = 0.85;
      toy.place(bx - uz * -tall, bz + ux * -tall, yaw);
      toy.group.rotation.z = Math.PI / 2;
      toy.group.position.y = 0.24;
      toy.play('lying').snap();
      this.lying = toy;
    }
  }

  /** The next attempt starts at once. */
  rush(): void {
    this.hurry = true;
  }

  setVisible(on: boolean): void {
    for (const t of [this.kicker, this.keeper, ...this.wall]) t.group.visible = on;
    if (this.lying) this.lying.group.visible = on;
    for (const r of this.rings) r.mesh.visible = on;
  }

  /** Sets the scene behind an intro card, before the first attempt. */
  preview(): void {
    this.prepare();
    this.stopInput();
    this.phase = 'idle';
  }

  /** Runs one attempt and resolves after its celebration. The ones that are rewound never happened. */
  async take(): Promise<ShotResult> {
    for (;;) {
      this.prepare();
      const r = await this.play();
      if (!this.back) return r;
      await this.rewind();
    }
  }

  /** Takes the last kick back: one "Rebobinar" less, the books as they were and the film run backwards. */
  async rewind(): Promise<void> {
    const { stage } = this;
    this.back = false;
    stage.rewinds?.spend();
    this.echo.undo?.();
    stage.control.regret();
    await stage.rewind();
    this.hurry = true;
  }

  /** Plays a finish nobody aims: the ball is already on its way to a head. Rewound, it takes a new cross. */
  async takeHeader(shot: HeadedShot): Promise<ShotResult> {
    this.reset();
    this.stage.tape.load(this.stage.cast);
    this.stage.tape.roll();
    this.header = shot;
    this.phase = 'run';
    this.runT = 0;
    this.body.adopt(clamp(shot.from.x * 0.16, -1.1, 1.1), 0.6);
    // The runner may already be in the air when the ball gets there.
    if (this.kicker.playing !== 'header') this.kicker.play('header', { stiffness: 26 });
    const r = await this.play();
    if (!this.back) return r;
    await this.rewind();
    return { ...r, rewound: true };
  }

  private async play(): Promise<ShotResult> {
    const { stage } = this;
    stage.scenelet = this;
    stage.onBall = (e) => this.onBall(e);
    const outcome = new Promise<Outcome>((resolve) => {
      this.finish = resolve;
    });
    const guard = stage.untilCancelled();
    try {
      const o = await Promise.race([outcome, guard.promise]);
      const result = this.describe(o);
      this.echo = this.onOutcome?.(result) ?? {};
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

  private reset(): void {
    this.stage.resetTime();
    this.stage.calm();
    this.echo = {};
    this.back = false;
    this.wallPass = this.wallHit = this.aimed = null;
    this.finger = this.golden = false;
    this.shot = null;
    this.header = null;
    this.flight = 0;
    this.sinceTouch = -1;
    this.touched = { keeper: false, wall: false, wood: false };
    this.crossing = null;
    this.ringPoints = 0;
    this.starHit = false;
    this.goalAt = null;
    this.drama = false;
    this.settled = false;
    this.guess = null;
    this.lean = this.leanTo = 0;
    this.brain = { decided: false, corrected: false, at: 0, ex: 0, ey: 0 };
    this.body.held = false;
    for (const r of this.rings) r.hit = false;
  }

  private prepare(): void {
    const { stage, setup } = this;
    const { x, z } = setup;
    this.reset();
    this.placeBall();
    this.phase = 'aim';
    this.limit = setup.timeLimit ?? 0;

    if (this.live) this.body.adopt(this.keeperHome(), 0.7);
    else this.body.reset(this.keeperHome(), setup.keeperOut ?? (setup.penalty ? 0.3 : 0.7));
    this.kicker.mood = 'smile';
    this.kicker.brow = 0.6;
    this.kicker.gaze.x = 0;
    this.kicker.gaze.y = 0;
    this.kicker.twist.hips = this.kicker.twist.spine = this.kicker.twist.lean = 0;
    this.kicker.play('focus');
    if (!this.live) this.kicker.snap();
    for (const t of this.wall) {
      t.group.position.y = 0;
      t.mood = 'smile';
      t.play('wall').snap();
    }
    if (this.presser) {
      const { toy, from } = this.presser;
      if (!this.live) toy.place(from.x, from.z, Math.atan2(this.spot.x - from.x, this.spot.z - from.z));
      toy.play('run');
      if (!this.live) toy.snap();
    }
    stage.pitch.focus(x * 0.9, Math.max(6, z - 1.5));
    stage.pitch.setWind(Math.hypot(setup.wind?.x ?? 0, setup.wind?.z ?? 0));
    stage.engine.focusShadows(x * 0.45, z * 0.45, Math.max(11, z * 0.62));
    stage.goal.setNetOpacity(0.92);
    stage.stadium.behindGoal.visible = true;
    stage.director.set(
      aimShot(
        stage.engine,
        () => this.spot,
        () => this.lean,
        () => this.orbit,
      ),
      this.hurry ? 0.24 : this.live ? 0.95 : 0.7,
    );
    this.hurry = false;
    // Players brought by a pass keep moving until the kick: this is where the film takes them back to.
    if (this.live) stage.tape.load(stage.cast);
    stage.hud.wind(setup.wind ?? null);
    stage.control.begin({
      origin: () => this.spot,
      base: () => this.base(),
      maxAz: (side) => {
        const d = Math.hypot(this.spot.x, this.spot.z);
        // The goal looks narrower from the side.
        const wide = Math.atan2(HALF_W * (this.spot.z / d) + 3.9, d);
        // Turned to one side, there is more room to aim to the other.
        return Math.max(0.16, wide - Math.sign(side) * this.orbit);
      },
      stats: this.stats,
      guided: !setup.lesson,
      turn: setup.orbit
        ? (by): void => {
            this.orbitTo = clamp(this.orbitTo + by, -MAX_ORBIT, MAX_ORBIT);
          }
        : undefined,
      onStep: (step) => {
        this.onStep?.(step);
        this.leanTo = step === 'strike' ? 1 : 0;
        // The aim has been taken from here: the view stays still.
        if (step === 'strike') this.orbitTo = this.orbit;
        if (this.phase === 'aim') this.kicker.play(step === 'strike' ? 'ready' : 'focus', { stiffness: 12 });
      },
      onKick: (aim, strike) => this.shoot(aim, strike),
    });
  }

  /** Yaw of a centred aim: towards the goal, plus the steps taken around the ball. */
  private base(): number {
    return yawOf(-this.spot.x, -this.spot.z) + this.orbit;
  }

  private keeperHome(): number {
    const { x, z, penalty, lesson } = this.setup;
    if (lesson) return -2.1;
    if (penalty) return 0;
    // Covers the angle and leans to the side the wall leaves open.
    const open = this.setup.wall ? (x === 0 ? 0.55 : -Math.sign(x) * 0.5) : 0;
    return clamp((x / z) * 1.5 + open, -1.9, 1.9);
  }

  private placeBall(): void {
    const { stage, setup } = this;
    stage.resetBall(this.spot.x, this.spot.z);
    stage.ball.wind.x = setup.wind?.x ?? 0;
    stage.ball.wind.z = setup.wind?.z ?? 0;
    this.placeKicker();
  }

  private placeKicker(): void {
    const { x, z } = this.spot;
    const yaw = Math.atan2(-x, -z) - this.orbit;
    const { portrait } = this.stage.engine;
    const side = portrait ? 0.92 : 1.25;
    const back = portrait ? 0.8 : 1.25;
    // To the left of the ball and a couple of steps back: right-footed.
    const kx = x + Math.cos(yaw) * side - Math.sin(yaw) * back;
    const kz = z - Math.sin(yaw) * side - Math.cos(yaw) * back;
    this.stance = { x: kx, z: kz, yaw: yaw - 0.35 };
    if (!this.live) this.kicker.place(kx, kz, yaw - 0.35);
  }

  /** Turned around the ball, the kicker can end up in front of the goal or the wall: then we see through. */
  private clearView(real: number): void {
    const { stage, kicker, wallLine } = this;
    let covers = false;
    if (this.phase === 'aim' && this.setup.orbit) {
      const { camera, height } = stage.engine;
      const { x, z } = kicker.group.position;
      const head = stage.toScreen(x, 1.95, z);
      const depth = Math.hypot(camera.position.x - x, camera.position.z - z);
      const half = (0.42 * height) / (2 * Math.tan((camera.fov * Math.PI) / 360) * depth);
      const hides = (cx: number, cz: number, ux: number, uz: number, reach: number): boolean => {
        const a = stage.toScreen(cx - ux * reach, 0.7, cz - uz * reach);
        const b = stage.toScreen(cx + ux * reach, 0.7, cz + uz * reach);
        return head.y < Math.max(a.y, b.y) && head.x + half > Math.min(a.x, b.x) && head.x - half < Math.max(a.x, b.x);
      };
      covers = hides(0, 0, 1, 0, POST_X) || (!!wallLine && hides(wallLine.x, wallLine.z, -wallLine.uz, wallLine.ux, wallLine.half));
    }
    const to = covers ? 0.3 : 1;
    if (Math.abs(this.solid - to) < 0.005) this.solid = to;
    else this.solid = damp(this.solid, to, 11, real);
    kicker.fade(this.solid);
  }

  /** After a pass the kicker walks to the ball instead of appearing next to it. */
  private walkToStance(dt: number): void {
    const g = this.kicker.group;
    const dx = this.stance.x - g.position.x;
    const dz = this.stance.z - g.position.z;
    const d = Math.hypot(dx, dz);
    const step = Math.min(d, 4.2 * dt);
    if (d > 0.01) {
      g.position.x += (dx / d) * step;
      g.position.z += (dz / d) * step;
    }
    const turn = this.stance.yaw - g.rotation.y;
    g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 9 * dt);
  }

  /** The rest of the defence closes in, shoulder to the ball, until the kick. */
  private moveGuards(dt: number): void {
    for (const { toy, to } of this.guards) {
      const p = toy.group.position;
      const dx = to.x - p.x;
      const dz = to.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.12) {
        const step = Math.min(d, 3.4 * dt);
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        toy.play('run');
      } else if (toy.playing !== 'hop') toy.play('hop');
      const turn = Math.atan2(this.spot.x - p.x, this.spot.z - p.z) - toy.group.rotation.y;
      toy.group.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 9 * dt);
    }
  }

  private stopInput(): void {
    this.stage.control.stop();
    this.stage.input.use(null);
  }

  // Kick and flight -----------------------------------------------------------

  private shoot(aim: Aim, strike: Strike): void {
    if (this.phase !== 'aim') return;
    this.shot = launchKick(aim, strike, this.base(), this.stats);
    if (!this.live) this.stage.tape.load(this.stage.cast);
    this.stage.tape.roll();
    this.phase = 'run';
    this.runT = 0;
    this.leanTo = 0;
    this.stopInput();
    this.stage.hud.hint(null);
    this.stage.hud.pressure(null);
    this.threat.hide();
    this.stage.resetTime();
    const p = this.kicker.group.position;
    this.runFrom = { x: p.x, z: p.z };
    this.kicker.play('run', { stiffness: 22 });
    // A penalty keeper may gamble on a side just before contact.
    if (this.setup.penalty && Math.random() < this.skill.guess) {
      const h = this.setup.history ?? [];
      const read = h.length ? h.reduce((a, b) => a + Math.sign(b), 0) / h.length : 0;
      const right = Math.random() < 0.5 + read * 0.32 * this.setup.keeperLevel;
      this.guess = { x: (right ? 1 : -1) * range(1.9, 2.9), y: range(0.4, 1.7) };
    }
  }
  private guess: { x: number; y: number } | null = null;

  private launch(): void {
    const { stage, shot } = this;
    const { ball, fx, audio, director } = stage;
    const auto = this.header;
    let v: V3;
    let w: V3;
    let power: number;
    if (auto) {
      const from = copy3(v3(), auto.from);
      ball.reset(from);
      w = v3(-8, 0, 0);
      v = solveAim(from, v3(auto.target.x, auto.target.y, 0), auto.speed, w, v3()).v;
      power = 0.5;
    } else if (shot) ({ v, w, aim: { power } } = shot);
    else return;
    this.phase = 'flight';
    this.flight = 0;
    ball.capsules = [...this.keeper.capsules, ...this.wall.flatMap((t) => t.capsules), ...this.guards.flatMap((g) => g.toy.capsules), ...(this.lying?.capsules ?? [])];
    ball.launch(v, w);
    audio.kick(power);
    if (!auto) fx.particles.turf(this.spot, ball.v, 14);
    if (stage.fire && !auto) fx.trail.start(1.6, '#ff7a1f', 0.2);
    else fx.trail.start(clamp(0.35 + power * 0.6));
    director.shake(power * 0.2);
    // A header keeps the view it was aimed with.
    if (!auto) director.set(followShot(stage.engine, stage.ballAt, copy3(v3(), this.spot)), 0.45);
    this.brain.at = this.skill.reaction * range(0.88, 1.12);
    this.brain.ex = gauss() * this.skill.error * 0.7;
    this.brain.ey = gauss() * this.skill.error * 0.4;

    // The director peeks at the clean flight to know if this one is special.
    const end = flyTo(0, ball.p, ball.v, ball.w, ball.wind);
    if (end.hit) this.aimed = { x: end.x, y: Math.max(BALL_R, end.y) };
    const ax = Math.abs(end.x);
    const corner = ax > 2.35 && ax < POST_X + 0.25 && end.y > 1.55 && end.y < BAR_Y + 0.25;
    const frame = (Math.abs(ax - POST_X) < 0.24 && end.y > 0 && end.y < BAR_Y) || (Math.abs(end.y - BAR_Y) < 0.24 && ax < POST_X);
    this.drama = end.hit && (corner || frame);
    this.golden = end.hit && isCorner(end) && ax < HALF_W && end.y < BAR_Y - 0.08;
    this.dramaAt = { x: clamp(end.x, -POST_X, POST_X), y: clamp(end.y, 0.4, BAR_Y) };

    const jump = this.setup.wall?.jump ?? 0;
    this.wall.forEach((t, i) => {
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
          if (r.spec.star) this.starHit = true;
          else this.ringPoints += r.spec.points;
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
          if (!this.touched.wall && !this.lying?.capsules.includes(e.capsule)) {
            const toy = this.wall.find((t) => t.capsules.includes(e.capsule));
            if (toy) this.wallHit = { height: this.stage.ball.p.y, needed: Math.max(...toy.capsules.map((c) => Math.max(c.a.y, c.b.y) + c.r)) + BALL_R };
            const at = (this.wall[0] ?? this.guards.find((g) => g.toy.capsules.includes(e.capsule))?.toy)?.group.position;
            if (at && this.stage.ball.v.z > -6) this.stage.director.set(watchShot(this.stage.engine.camera.position, { x: e.p.x * 0.6 + at.x * 0.4, y: 0, z: at.z }), 0.5);
          }
          this.touched.wall = true;
          this.drama = false;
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
    if (first && stretch > 0.6) this.finger = true;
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
    this.stage.fx.line.hide();
    this.stage.tape.mark();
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
      if (p.t > skill.commit) {
        // Plenty of time: side steps under the ball and keeps reading it.
        body.shuffle(clamp(p.x, -2.1, 2.1), dt, 0.5 + skill.speed * 0.17);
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
    // A slow ball gives time to read it: the doubts fade while it is watched.
    const seen = clamp((this.flight - this.brain.at - 0.4) / 0.8);
    const k = lerp(this.skill.readCurve, 1, seen);
    // Every keeper sees the dip coming; the side spin is what fools them.
    const w = v3(ball.w.x, ball.w.y * k, ball.w.z);
    const end = reachPlane(this.body.z + 0.1, ball.p, ball.v, w, v3());
    if (!end.hit) return null;
    const { ex, ey } = this.brain;
    const doubt = errorScale * (1 - seen * 0.85);
    return { x: end.x + ex * doubt, y: Math.max(0.15, end.y + ey * doubt), t: end.t };
  }

  update(dt: number, real: number): void {
    const { stage, setup } = this;
    this.lean = damp(this.lean, this.leanTo, 7, real);
    if (this.phase === 'aim') {
      if (Math.abs(this.orbitTo - this.orbit) > 1e-4) {
        this.orbit = damp(this.orbit, this.orbitTo, 14, real);
        this.placeKicker();
      }
      if (setup.timeLimit) this.updateClock(dt, real);
      if (this.live) this.walkToStance(dt);
      this.moveGuards(dt);
      this.body.shuffle(this.body.homeX + Math.sin(performance.now() / 700) * 0.28, dt);
      if (setup.rush) this.body.homeZ = Math.min(this.spot.z - 4.6, this.body.homeZ + setup.rush * dt);
      this.kicker.gaze.y = -0.3;
    }

    this.clearView(real);

    if (this.phase === 'run') this.updateRun(dt);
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
    // Nobody stands in the way of the camera.
    const eye = stage.engine.camera.position;
    if (this.live)
      for (const t of [...this.mates, ...this.guards.map((g) => g.toy), ...(this.presser ? [this.presser.toy] : [])]) t.group.visible = Math.hypot(t.group.position.x - eye.x, t.group.position.z - eye.z) > 2.6;

    if (this.phase === 'flight' || this.phase === 'after') {
      this.keeper.updateCapsules(dt);
      for (const t of this.wall) t.updateCapsules(dt);
      for (const g of this.guards) g.toy.updateCapsules(dt);
      this.lying?.updateCapsules(dt);
    }
    if (this.body.held) {
      this.keeper.handWorld('L', this.handL);
      this.keeper.handWorld('R', this.handR);
      this.body.grip(stage.ball.p, this.handL, this.handR);
      copy3(stage.ball.prev, stage.ball.p);
    }
  }

  private updateClock(dt: number, real: number): void {
    const { stage, setup } = this;
    // Picking the spot on the ball happens in bullet time.
    if (stage.control.busy) stage.slow(stage.control.phase === 'strike' ? 0.4 : 0.6, 0.12);
    this.limit -= dt;
    const e = 1 - clamp(this.limit / setup.timeLimit!);
    stage.hud.pressure(e, 'Pateá');
    if (this.presser) {
      const { toy, from } = this.presser;
      const g = toy.group;
      const dx = from.x - this.spot.x;
      const dz = from.z - this.spot.z;
      const d = Math.hypot(dx, dz) || 1;
      g.position.x = lerp(from.x, this.spot.x + (dx / d) * 0.8, e);
      g.position.z = lerp(from.z, this.spot.z + (dz / d) * 0.8, e);
      const turn = Math.atan2(-dx, -dz) - g.rotation.y;
      g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 9 * dt);
      if (toy.playing !== 'run') toy.play('run');
      this.threat.show(g.position, this.spot, e, real);
    }
    if (this.limit > 0) return;
    this.stopInput();
    stage.hud.pressure(null);
    this.threat.hide();
    this.presser?.toy.play('slide');
    this.settle('tiempo');
  }

  private updateRun(dt: number): void {
    this.runT += dt;
    if (this.header) {
      copy3(this.stage.ball.p, this.header.from);
      copy3(this.stage.ball.prev, this.header.from);
      if (this.runT >= HEADER_HOLD) this.launch();
      return;
    }
    const k = clamp(this.runT / RUN);
    const { x, z } = this.spot;
    const yaw = Math.atan2(-x, -z) - this.orbit - (this.shot?.aim.az ?? 0) * 0.5;
    const px = x + Math.cos(yaw) * 0.27 - Math.sin(yaw) * 0.16;
    const pz = z - Math.sin(yaw) * 0.27 - Math.cos(yaw) * 0.16;
    const g = this.kicker.group;
    const e = k * k * (2 - k);
    g.position.x = lerp(this.runFrom.x, px, e);
    g.position.z = lerp(this.runFrom.z, pz, e);
    let turn = yaw - g.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    g.rotation.y += turn * (1 - Math.exp(-14 * dt));
    if (k >= 1 && this.kicker.playing === 'run') this.kicker.play(KICKS[styleOf(this.shot!.strike)], { stiffness: 34 });
    if (this.guess && !this.brain.decided && this.runT > RUN + KICK_CONTACT - 0.12) {
      this.brain.decided = true;
      this.body.dive(this.guess.x, this.guess.y, this.skill.speed * 0.95);
    }
    if (this.runT >= RUN + KICK_CONTACT) this.launch();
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
    if (stage.fire && !this.header && this.sinceTouch < 0) stage.fx.particles.flame(ball.p, dt > 0.004 ? 3 : 1);
    this.watchWall();
    if (this.golden && ball.p.z < 9 && this.sinceTouch < 0) {
      this.golden = false;
      if (!stage.fire) stage.fx.trail.tint(1.7, '#ffc21f', 0.18);
    }
    if (this.drama && ball.p.z < 5.2) {
      this.drama = false;
      stage.slow(0.26, 0.85);
      stage.director.set(cornerShot(stage.engine, this.dramaAt.x, this.dramaAt.y, stage.ballAt), 0.32);
    }
    const gone = ball.p.z < -1.2 && !ball.inMouth;
    const away = this.sinceTouch > (ball.p.z < 2.5 ? 1.05 : 0.65);
    const dead = this.flight > 0.6 && ball.speed() < 0.5;
    if (!gone && !away && !dead && this.flight < 4.6) return;
    if (this.touched.keeper) this.settle('atajada');
    else if (this.touched.wood) this.settle('palo');
    else if (this.touched.wall) this.settle('barrera');
    else this.settle('afuera');
  }

  /** Notes on which side of the wall the ball went by. */
  private watchWall(): void {
    const w = this.wallLine;
    if (!w || this.wallPass || this.touched.wall) return;
    const { p } = this.stage.ball;
    const dx = p.x - w.x;
    const dz = p.z - w.z;
    if (dx * w.ux + dz * w.uz < 0) return;
    const aside = dx * -w.uz + dz * w.ux;
    this.wallPass = { outside: Math.abs(aside) - w.half, side: Math.sign(aside) || 1 };
  }

  // Result ----------------------------------------------------------------------

  private describe(outcome: Outcome): ShotResult {
    const at = this.goalAt ? { x: this.goalAt.x, y: this.goalAt.y } : this.crossing;
    const strike = this.shot?.strike ?? { x: 0, y: 0 };
    const power = this.shot?.aim.power ?? 0;
    const goal = outcome === 'gol';
    // Where a straight ball would have gone in, to see how much this one bent.
    const straight = this.spot.x + Math.tan(this.shot?.yaw ?? 0) * this.spot.z;
    const wall: WallPass | null = this.wallPass && at ? { ...this.wallPass, bend: at.x - straight } : null;
    return {
      outcome,
      at,
      corner: goal && isCorner(at),
      ring: goal ? this.ringPoints : 0,
      star: goal && this.starHit,
      wood: !!this.touched.wood,
      curl: strike.x,
      power,
      strike,
      kmh: Math.round((this.shot?.speed ?? this.header?.speed ?? 0) * 3.6),
      feats: goal ? goalFeats({ at, wood: !!this.touched.wood, penalty: !!this.setup.penalty, power, strike, wall }) : [],
      miss: goal || outcome === 'tiempo' ? null : this.missOf(outcome, power, strike),
    };
  }

  private missOf(o: Outcome, power: number, strike: Strike): Miss {
    const kind: MissFacts['kind'] = o === 'palo' ? (this.touched.wood === 'bar' ? 'travesano' : 'palo') : o === 'atajada' || o === 'barrera' ? o : 'afuera';
    const at = kind === 'afuera' ? this.crossing : this.aimed;
    const m = readMiss({ kind, at, finger: this.finger, height: this.wallHit?.height, needed: this.wallHit?.needed, power, strike, lying: !!this.lying });
    if (this.guards.length && o === 'barrera') return { title: call('block'), note: this.header ? '' : 'Buscá el hueco entre los defensores', near: false };
    return this.header ? { ...m, note: this.header.note ?? m.note } : m;
  }

  /** The line that fits the goal: where it went in, then how it was hit. */
  private goalCall(r: ShotResult): string {
    if (r.feats.length) return featCall(r.feats);
    if (this.header) return call('header');
    if (Math.abs(r.curl) > 0.5) return call('curl');
    if (r.strike.y < -0.6 && r.power < 0.58) return call('chip');
    if (r.at && r.at.y < 0.6 && Math.abs(r.at.x) > 2.5) return call('low');
    return call('goal');
  }

  private async epilogue(r: ShotResult): Promise<void> {
    const { stage, kicker, keeper, echo, setup } = this;
    const { hud, audio } = stage;
    stage.fx.trail.stop();
    if (r.outcome === 'gol') {
      const special = r.feats.length > 0;
      const mult = multOf(r.feats);
      hud.cheer({ title: this.goalCall(r), tone: 'goal', sub: `${r.kmh} km/h`, feats: r.feats, coins: echo.coins ?? 0, fire: !!echo.fire && !echo.ignited, seconds: special ? 2.6 : 1.7 });
      if (special) audio.special(mult);
      stage.celebrateGoal(special ? 1 : 0.7, setup.fans ?? [setup.shooter.kit.base, setup.shooter.kit.second]);
      if (special) stage.fx.particles.sparks({ x: clamp(r.at?.x ?? 0, -3.4, 3.4), y: clamp(r.at?.y ?? 1, 0.4, 2.3), z: 0.2 }, 40, ['#ffd02e', '#ffe98a', '#ffffff']);
      if (echo.ignited) hud.ignite();
      kicker.mood = 'open';
      keeper.mood = 'sad';
      kicker.play('jumpFist');
      await stage.waitOrTap(special ? 1.6 : setup.quick ? 1.05 : 1.1, 0.35);
      if (setup.quick && !special) return;
      const clip: ClipName = pick(CELEBRATIONS);
      kicker.play(clip);
      kicker.group.rotation.y = 0;
      stage.resetTime();
      stage.closeUp(kicker, 0, 0.7);
      await stage.waitOrTap(setup.quick ? 1.2 : 1.6, 0.25);
      return;
    }
    kicker.mood = 'sad';
    const { outcome, miss } = r;
    const undo = !!echo.undo && echo.next !== 'end';
    // With a decision to make, what went wrong stays on the screen.
    const seconds = undo && stage.canRewind ? 60 : 2.2;
    if (outcome === 'tiempo') hud.toast(call('late'), 'miss', 'Pateá antes de que se cierre el aro rojo', seconds);
    else if (miss) hud.toast(miss.title, outcome === 'atajada' ? 'save' : 'miss', miss.note, seconds);
    audio.gasp();
    kicker.play(Math.random() < 0.6 ? 'headHold' : 'slump');
    if (outcome === 'atajada') keeper.mood = 'smile';
    for (const t of this.wall) t.mood = 'smile';
    if (echo.next === 'retry') {
      this.back = (await stage.again({ label: 'Reintentar', note: echo.note, anywhere: true, rewind: undo ? UNDO_NOTE : undefined })) === 'rewind';
      hud.hushAll();
      this.hurry = true;
    } else if (undo) {
      this.back = await stage.offer(UNDO_NOTE, echo.next === 'over');
      hud.hushAll();
    } else await stage.waitOrTap(echo.next === 'end' ? 0.6 : 1.35, 0.35);
  }

  dispose(): void {
    this.stopInput();
    for (const r of this.rings) {
      r.mesh.removeFromParent();
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    for (const t of [this.kicker, this.keeper, ...this.wall]) this.stage.removeToy(t);
    if (this.lying) this.stage.removeToy(this.lying);
    if (this.presser) this.stage.removeToy(this.presser.toy);
    for (const t of [...this.guards.map((g) => g.toy), ...this.mates]) this.stage.removeToy(t);
    this.threat.dispose();
    this.stage.hud.wind(null);
    this.stage.hud.pressure(null);
  }

  /** Coaches both steps on the first kick of a new player. */
  showGuide(goal: KickGoal | null = null): void {
    if (this.phase === 'aim') this.stage.control.teach(goal);
  }
}
