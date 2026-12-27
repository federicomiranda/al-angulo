import { Plane, Raycaster, Vector2, Vector3, type Group, type WebGLRenderer } from 'three';
import type { Toy } from '../actors/toy';
import { Synth } from '../audio/synth';
import { Director, portraitShot } from '../camera/director';
import { Engine } from '../core/engine';
import { clamp, damp, v3, type V3 } from '../core/math';
import { GRAPHICS } from '../core/profile';
import { Effects } from '../fx/particles';
import { Keys, actionOf } from '../input/keys';
import { PointerInput } from '../input/pointer';
import { BallSim, type BallEvent } from '../physics/ball';
import { BALL_R } from '../physics/constants';
import { Hud } from '../ui/hud';
import { BallMesh } from '../world/ball';
import { Goal } from '../world/goal';
import { Pitch } from '../world/pitch';
import { StrikeBall } from '../world/strikeBall';
import { Stadium } from '../world/stadium';
import { stadiumById } from '../world/themes';
import { BALLS } from './data/shop';
import { KickControl } from './plays/control';
import { HeaderControl } from './plays/header';
import { makeProps } from './props';
import type { Stock } from './stock';
import { Tape } from './tape';

/** Thrown into every pending wait when the player leaves a match. */
export class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

interface Waiter {
  left: number;
  real: boolean;
  resolve: () => void;
  reject: (e: Error) => void;
}

export interface Scenelet {
  update(dt: number, real: number): void;
}

/** Share of the grass and of the fans left at each step of quality. */
const GRASS = [1, 0.75, 0.5, 0.3, 0.15];
const FANS = [1, 1, 0.8, 0.6, 0.4];

interface Ground {
  stadium: Stadium;
  pitch: Pitch;
}

/** Seconds that an offer to take a kick back stays, when the game would go on by itself. */
const OFFER = 4;

const GOAL_PLANE = new Plane(new Vector3(0, 0, 1), 0);
const GROUND = new Plane(new Vector3(0, 1, 0), -BALL_R);

/**
 * The shared toy box: one stadium, one goal, one ball. Plays (shoot, save,
 * pass) borrow it, and modes decide which play comes next.
 */
export class Stage {
  readonly engine: Engine;
  readonly director: Director;
  readonly audio: Synth;
  readonly hud: Hud;
  readonly input: PointerInput;
  readonly keys = new Keys();
  readonly fx = new Effects();
  readonly goal = new Goal();
  readonly ball = new BallSim();
  readonly ballMesh = new BallMesh();
  /** The close-up where the player picks the spot to strike. */
  readonly strikeBall: StrikeBall;
  readonly control: KickControl;
  readonly heading: HeaderControl;
  /** The last kick on film, for whoever wants it back. */
  readonly tape: Tape;
  /** "Rebobinar" left to use. */
  rewinds: Stock | null = null;
  pitch!: Pitch;
  stadium!: Stadium;
  paused = false;
  /** Extra per-frame work for whoever owns the stage right now. */
  scenelet: Scenelet | null = null;
  onBall: ((e: BallEvent) => void) | null = null;

  private readonly toys = new Set<Toy>();
  private waiters: Waiter[] = [];
  private timeScale = 1;
  private slowTarget = 1;
  private slowLeft = 0;
  private freeze = 0;
  private netHit = false;
  /** The player's streak is "En Llamas": their ball burns and the stands roar. */
  fire = false;
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly shown = v3();
  private readonly spot = new Vector3();
  private fanColors: readonly string[] = ['#39b6ff', '#ffffff', '#ffd02e'];
  /** Every ground visited so far. Going back to one takes no time. */
  private readonly grounds = new Map<string, Ground>();
  private props: Group | null = null;

  constructor(renderer: WebGLRenderer, ui: HTMLElement, opts: { muted: boolean; stadium: string; ball: string }) {
    this.engine = new Engine(renderer);
    this.director = new Director(this.engine.camera);
    this.audio = new Synth(opts.muted);
    this.hud = new Hud(ui);
    this.input = new PointerInput(renderer.domElement);
    this.strikeBall = new StrikeBall(this.engine);
    this.control = new KickControl(this);
    this.heading = new HeaderControl(this);
    this.tape = new Tape(this.ballMesh.mesh, this.director);
    const { scene } = this.engine;
    scene.add(this.goal.group, this.ballMesh.mesh, this.fx.group);
    this.setStadium(opts.stadium);
    this.setBall(opts.ball);
    this.ball.onEvent = (e) => this.handleBall(e);
    this.engine.onFrame = (dt) => this.update(dt);
    this.engine.onQuality = () => this.thin();
  }

  setStadium(id: string): void {
    if (this.stadium?.spec.id === id) return;
    const { scene } = this.engine;
    if (this.stadium) scene.remove(this.stadium.group, this.pitch.group);
    const spec = stadiumById(id);
    let ground = this.grounds.get(spec.id);
    if (!ground) {
      ground = { stadium: new Stadium(spec, GRAPHICS.crowd), pitch: new Pitch(spec.theme, GRAPHICS.tufts) };
      this.grounds.set(spec.id, ground);
    }
    this.stadium = ground.stadium;
    this.pitch = ground.pitch;
    scene.add(this.stadium.group, this.pitch.group);
    this.engine.applyTheme(spec.theme);
    this.goal.setNight(spec.theme.night);
    this.stadium.setFans(this.fanColors);
    this.thin();
  }

  /** Brings the grass and the stands down to the quality in use. */
  private thin(): void {
    const { quality } = this.engine;
    this.pitch.setDensity(GRASS[quality]!);
    this.stadium.thin(FANS[quality]!);
  }

  /**
   * Compiles one of everything that will show up later. The group is never on
   * the pitch, but it has to stay: it keeps the shaders alive between plays.
   */
  async warmUp(): Promise<void> {
    this.props ??= makeProps();
    await this.engine.warmUp(this.props, this.strikeBall);
  }

  setBall(id: string): void {
    const { design } = BALLS.find((b) => b.id === id) ?? BALLS[0]!;
    this.ballMesh.setDesign(design);
    this.strikeBall.setDesign(design);
  }

  setFans(colors: readonly string[]): void {
    this.fanColors = colors;
    this.stadium.setFans(colors);
  }

  addToy(t: Toy): Toy {
    this.toys.add(t);
    this.engine.scene.add(t.group);
    return t;
  }

  /** Everybody on the pitch. */
  get cast(): Iterable<Toy> {
    return this.toys;
  }

  removeToy(t: Toy): void {
    this.toys.delete(t);
    t.dispose();
  }

  clearToys(): void {
    this.tape.eject();
    for (const t of this.toys) this.removeToy(t);
  }

  // Time ------------------------------------------------------------------

  /** Slows the world for a moment of real time, easing in and out. */
  slow(factor: number, seconds: number): void {
    this.slowTarget = factor;
    this.slowLeft = seconds;
  }

  /** Holds the world still for a blink. Only for impacts: the net, a post. */
  hitStop(seconds: number): void {
    this.freeze = Math.max(this.freeze, seconds);
  }

  resetTime(): void {
    this.freeze = 0;
    this.slowLeft = 0;
    this.slowTarget = 1;
    this.timeScale = 1;
  }

  /** Waits in game time, or in real time when `real` is set. */
  wait(seconds: number, real = false): Promise<void> {
    if (this.cancelled) return Promise.reject(new Cancelled());
    return new Promise((resolve, reject) => {
      this.waiters.push({ left: seconds, real, resolve, reject });
    });
  }

  /** A promise that only rejects, when the player leaves mid-play. */
  untilCancelled(): { promise: Promise<never>; release: () => void } {
    let waiter: Waiter;
    const promise = new Promise<never>((_, reject) => {
      waiter = { left: Infinity, real: true, resolve: () => {}, reject };
      if (this.cancelled) reject(new Cancelled());
      else this.waiters.push(waiter);
    });
    promise.catch(() => {});
    return {
      promise,
      release: () => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
      },
    };
  }

  /** Wait that a tap can cut short after a small grace period. */
  async waitOrTap(seconds: number, grace = 0.45): Promise<void> {
    await this.wait(Math.min(grace, seconds), true);
    if (seconds <= grace) return;
    const tap = new Promise<void>((resolve) => {
      this.input.use({
        start: () => {
          resolve();
          return false;
        },
        move: () => {},
        end: () => {},
        cancel: () => {},
      });
    });
    const timer = this.wait(seconds - grace, true);
    timer.catch(() => {});
    try {
      await Promise.race([tap, timer]);
    } finally {
      this.input.use(null);
    }
  }

  /**
   * Waits for the player to go again. The button shows at once, and with
   * `anywhere` a tap on the pitch is enough. The space bar always works. With
   * `rewind`, the kick can be taken back: it says what no longer counts.
   */
  async again(o: { label: string; note?: string; other?: string; anywhere?: boolean; rewind?: string; offer?: boolean; seconds?: number }): Promise<'again' | 'other' | 'rewind'> {
    const guard = this.untilCancelled();
    const count = this.rewinds?.count() ?? 0;
    const rewind = o.rewind && this.rewinds ? { count, note: o.rewind } : undefined;
    try {
      return await Promise.race([
        guard.promise,
        new Promise<'again' | 'other' | 'rewind'>((resolve) => {
          const go = (what: 'again' | 'other' | 'rewind'): void => {
            if (what !== 'rewind') this.audio.tap();
            resolve(what);
          };
          this.hud.again({ ...o, rewind }, go);
          const born = performance.now();
          this.keys.use({
            press: (code) => {
              const a = actionOf(code);
              if (a === 'ok') go('again');
              else if (a === 'undo' && rewind && count > 0) go('rewind');
              else return false;
              return true;
            },
          });
          if (o.seconds) this.offerLeft = { left: o.seconds, of: o.seconds, done: () => resolve('again') };
          if (!o.anywhere) return;
          // The finger that was still on the glass does not count, and less with something at stake.
          const grace = o.offer ? 700 : 220;
          this.input.use({
            start: () => {
              if (performance.now() - born > grace) go('again');
              return false;
            },
            move: () => {},
            end: () => {},
            cancel: () => {},
          });
        }),
      ]);
    } finally {
      guard.release();
      this.offerLeft = null;
      this.hud.again(null);
      this.keys.use(null);
      this.input.use(null);
    }
  }
  private offerLeft: { left: number; of: number; done: () => void } | null = null;

  /**
   * After a mistake the game would walk away from: a chance to take it back.
   * `last` is for the one that ends it all, which waits for an answer. With
   * none left, everything goes on at its usual pace.
   */
  async offer(note: string, last = false): Promise<boolean> {
    if (this.canRewind) return (await this.again({ label: 'Seguir', rewind: note, offer: true, anywhere: !last, seconds: last ? undefined : OFFER })) === 'rewind';
    this.hud.again({ rewind: { count: 0, note } });
    try {
      await this.waitOrTap(last ? 0.9 : 1.35, 0.35);
    } finally {
      this.hud.again(null);
    }
    return false;
  }

  get canRewind(): boolean {
    return (this.rewinds?.count() ?? 0) > 0;
  }

  /** Runs the last kick backwards, down to the moment it was taken. */
  async rewind(): Promise<void> {
    this.resetTime();
    this.calm();
    this.goal.reset();
    this.ball.active = false;
    const calmly = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const seconds = this.tape.back(calmly);
    this.hud.hushAll();
    this.hud.hint(null);
    this.hud.rewinding(true);
    this.audio.rewind(seconds);
    navigator.vibrate?.([12, 30, 12, 30, 12]);
    this.fx.trail.clear();
    if (!calmly) this.fx.trail.start(0.9, '#b79bff', 0.16);
    try {
      await this.wait(seconds, true);
    } finally {
      this.hud.rewinding(false);
      this.fx.trail.clear();
      this.tape.eject();
    }
  }

  /** Stays on until the mode has unwound, so later waits fail as well. */
  cancelled = false;

  /** Rejects every pending wait: the mode's async flow unwinds and stops. */
  cancelAll(): void {
    this.cancelled = true;
    const list = this.waiters;
    this.waiters = [];
    for (const w of list) w.reject(new Cancelled());
  }

  private update(real: number): void {
    this.audio.update(real);
    if (this.paused) return;
    if (this.tape.running) {
      this.updateTape(real);
      return;
    }
    if (this.slowLeft > 0) this.slowLeft -= real;
    else this.slowTarget = 1;
    this.timeScale = damp(this.timeScale, this.slowTarget, this.slowTarget < this.timeScale ? 22 : 7, real);
    const still = Math.min(real, this.freeze);
    this.freeze -= still;
    const dt = (real - still) * this.timeScale;

    this.scenelet?.update(dt, real);
    this.control.update(real);
    for (const t of this.toys) t.update(dt);
    this.ball.update(dt);
    this.ball.renderPosition(this.shown);
    this.ballMesh.update(this.shown, this.ball.w, this.ball.active ? dt : 0);
    this.goal.update(dt, this.ball.netPush);
    this.director.update(real);
    this.fx.particles.update(dt);
    this.fx.trail.update(this.shown, this.engine.camera, this.ball.active);
    this.fx.line.update(this.engine.camera, real);
    this.pitch.update(real);
    this.stadium.update(real);
    this.tape.film(real);
    if (this.offerLeft) {
      const o = this.offerLeft;
      o.left -= real;
      this.hud.againClock(Math.max(0, o.left / o.of));
      if (o.left <= 0) o.done();
    }
    this.tick(dt, real);
  }

  /** Nobody decides anything while the film runs backwards. */
  private updateTape(real: number): void {
    this.tape.step(real, this.shown);
    this.fx.particles.update(real);
    this.fx.trail.update(this.shown, this.engine.camera, true);
    this.pitch.update(real);
    this.stadium.update(real);
    this.tick(real, real);
  }

  private tick(dt: number, real: number): void {
    let due = false;
    for (const w of this.waiters) {
      w.left -= w.real ? real : dt;
      due ||= w.left <= 0;
    }
    if (due) {
      const ready = this.waiters.filter((w) => w.left <= 0);
      this.waiters = this.waiters.filter((w) => w.left > 0);
      for (const w of ready) w.resolve();
    }
  }

  // Ball ------------------------------------------------------------------

  /** Where the ball is drawn this frame. */
  readonly ballAt = (): V3 => this.shown;

  /** Turns the ball mesh when a scene moves it by hand. */
  spinBall(dt: number): void {
    this.ballMesh.update(this.ball.p, this.ball.w, dt);
  }

  resetBall(x: number, z: number): void {
    this.ball.reset(v3(x, BALL_R, z));
    this.ball.capsules = [];
    this.ball.wind.x = this.ball.wind.z = 0;
    this.goal.reset();
    this.netHit = false;
    this.fx.trail.clear();
    this.fx.line.hide();
    this.shown.x = x;
    this.shown.y = BALL_R;
    this.shown.z = z;
  }

  private handleBall(e: BallEvent): void {
    const { audio, fx } = this;
    switch (e.type) {
      case 'bounce':
        audio.bounce(e.speed);
        if (e.speed > 4 && e.p.z > 0) fx.particles.turf(e.p, this.ball.v, 6);
        break;
      case 'post':
      case 'bar':
        audio.clang(e.speed, e.type === 'bar');
        this.goal.rattle(e.speed);
        this.hitStop(clamp(e.speed / 26, 0.35, 1) * 0.09);
        fx.particles.sparks(e.p);
        this.director.shake(clamp(e.speed / 30) * 0.7);
        navigator.vibrate?.(35);
        break;
      case 'net':
        audio.net(e.speed);
        if (this.ball.scored && !this.netHit) {
          this.netHit = true;
          this.hitStop(clamp(e.speed / 26, 0.4, 1) * 0.1);
          this.director.shake(clamp(e.speed / 30) * 0.45);
        }
        break;
      case 'hit':
        if (e.capsule.tag === 'hand') audio.glove();
        else audio.body();
        break;
      default:
        break;
    }
    this.onBall?.(e);
  }

  // Screen <-> world --------------------------------------------------------

  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = this.spot.set(x, y, z).project(this.engine.camera);
    return { x: ((v.x + 1) / 2) * this.engine.width, y: ((1 - v.y) / 2) * this.engine.height };
  }

  private aimRay(x: number, y: number): void {
    this.ndc.set((x / this.engine.width) * 2 - 1, 1 - (y / this.engine.height) * 2);
    this.ray.setFromCamera(this.ndc, this.engine.camera);
  }

  /** Point under a pixel, on the goal plane or on another one `z` metres in front of it. */
  pickGoal(x: number, y: number, z = 0): V3 | null {
    this.aimRay(x, y);
    GOAL_PLANE.constant = -z;
    const p = this.ray.ray.intersectPlane(GOAL_PLANE, this.spot);
    return p ? { x: p.x, y: p.y, z: p.z } : null;
  }

  pickGround(x: number, y: number): V3 | null {
    this.aimRay(x, y);
    const p = this.ray.ray.intersectPlane(GROUND, this.spot);
    return p ? { x: p.x, y: p.y, z: p.z } : null;
  }

  // Shared drama --------------------------------------------------------------

  celebrateGoal(size: number, colors: readonly string[]): void {
    this.audio.roar(size);
    this.stadium.excitement = 1;
    const palette = [...colors, '#ffffff', '#ffd02e'];
    for (const s of [-1, 1]) {
      this.fx.particles.confetti({ x: s * 5.2, y: 0.4, z: 0.6 }, { x: -s * 2.6, y: 9.5, z: 3.4 }, Math.round(50 + size * 45), palette);
    }
    navigator.vibrate?.([30, 40, 60]);
  }

  calm(): void {
    this.stadium.excitement = 0;
  }

  closeUp(toy: Toy, yaw = 0, blend = 0.7): void {
    this.director.set(portraitShot(this.engine, () => toy.group.position, yaw), blend);
  }
}
