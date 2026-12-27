import { Vector3 } from 'three';
import { KeeperBody } from '../../actors/keeper';
import { KICKS, KICK_CONTACT } from '../../actors/pose';
import { Toy, randomLook, type HairStyle, type Look } from '../../actors/toy';
import { cornerShot, keeperShot, portraitShot } from '../../camera/director';
import { isTouch } from '../../core/profile';
import { clamp, copy3, gauss, lerp, pick, range, smooth, v3 } from '../../core/math';
import { spinVector, type KickStyle } from '../../input/kick';
import { zoneOfKey } from '../../input/keys';
import type { SwipePoint } from '../../input/pointer';
import type { BallEvent } from '../../physics/ball';
import { BALL_R, BAR_Y, HALF_W, PENALTY_DIST } from '../../physics/constants';
import { flyTo, solveAim } from '../../physics/solver';
import { call, featCall } from '../../ui/strings';
import type { ZoneId } from '../../ui/hud';
import type { Kit } from '../data/teams';
import { saveFeats, type FeatId } from '../feats';
import type { SaveData } from '../save';
import type { Echo } from './shoot';
import type { Scenelet, Stage } from '../stage';

export interface DefendSetup {
  shooter: Look;
  keeperKit: Kit;
  /** 0..1: pace, placement, and how well the kicker hides the shot. */
  level: number;
  fans?: readonly string[];
  /** Six panels or free taps. Asked on every touch: it can change from the pause menu. */
  mode: () => SaveData['keeper'];
  /** How far and fast the player dives. 1 without training. */
  reach?: number;
  /** Where the kicker is sent to shoot, for the lesson. */
  script?: { x: number; y: number };
  /** Points out where that shot is going. */
  mark?: boolean;
}

export interface DefendResult {
  outcome: 'gol' | 'atajada' | 'palo' | 'afuera';
  zone: ZoneId | null;
  target: ZoneId;
  feats: FeatId[];
}

/** Zones as the player sees them from behind the net: row 0 is the top. */
const COLS = [-1, 0, 1] as const;
const SPLIT_X = 1.22;
const SPLIT_Y = 1.22;

/** The camera looks towards +z, so the left of the screen is world +x. */
export const zoneOf = (x: number, y: number): ZoneId => {
  const col = x > SPLIT_X ? 0 : x < -SPLIT_X ? 2 : 1;
  return ((y > SPLIT_Y ? 0 : 3) + col) as ZoneId;
};
export const zoneCenter = (z: ZoneId): { x: number; y: number } => {
  const col = z % 3;
  return { x: -COLS[col]! * 2.55, y: z < 3 ? (col === 1 ? 2.15 : 1.95) : col === 1 ? 0.45 : 0.42 };
};

/** Metres that the panels stick out over the bar and under the line on an upright screen, for the thumb. */
const TALL = 0.95;

/** Corners of a panel on the goal plane, clockwise from the top left of the screen. */
const panelCorners = (z: ZoneId, extra: number): [number, number][] => {
  const cut = [HALF_W, SPLIT_X, -SPLIT_X, -HALF_W];
  const col = z % 3;
  const [l, r] = [cut[col]!, cut[col + 1]!];
  const [top, low] = z < 3 ? [BAR_Y + extra, SPLIT_Y] : [SPLIT_Y, -extra];
  return [
    [l, top],
    [r, top],
    [r, low],
    [l, low],
  ];
};
/** A free dive goes to any point that the gloves can reach. */
const freePoint = (p: { x: number; y: number }): { x: number; y: number } => ({ x: clamp(p.x, -3.45, 3.45), y: clamp(p.y, 0.2, 2.35) });

export const keepHint = (mode: SaveData['keeper']): string => (mode === 'libre' ? 'Tocá el punto exacto del arco donde querés volar' : 'Tocá una de las seis zonas para volar. Ojo: a veces miente');

/** Hip speed of the player's keeper, in m/s. */
const DIVE_SPEED = 6.4;
/** A late but right reaction flies a bit faster than that. */
const REFLEX = 9.6;
/** Diving this long before the kick is committing: a good kicker will see it. */
const WAY_EARLY = -0.8;
/** The kicker is far away, and small on a phone: the body speaks louder than a real one would. */
const LOUD = { near: 1.35, far: 1.9 };
/** Seen from behind the net, a tall haircut would hide the ball, or hide itself behind the crossbar. */
const FLAT: readonly HairStyle[] = ['corto', 'rapado', 'pelado', 'largo', 'gorra'];
const combed = (look: Look): Look => (FLAT.includes(look.style) ? look : { ...look, style: 'corto', headband: null });
/** While a finger is this fresh, a swipe still redirects the dive. */
const REDIRECT = 0.17;

const RUN_FROM = { x: 1.5, z: PENALTY_DIST + 4.3 };

/**
 * What the body language gives away. Each cue is drawn on its own, so none of
 * them is a sure thing, and better kickers hide or fake more.
 */
export interface Tells {
  /** Side of a quick glance: -1, 1, or 0 when the eyes stay on the ball. */
  glance: number;
  /** Moment of the glance, as a share of the run-up. */
  glanceAt: number;
  /** Side the hips open to at the last steps. */
  hips: number;
  /** How visible that is, 0..1. */
  hipsShow: number;
  /** Trunk: leaning back often means high. Same odds as the hips. */
  lean: number;
  /** Seconds of a stutter step before the kick. */
  stutter: number;
}

/** `side` is the sign of the target, 0 for the middle; `high` its height. */
export function drawTells(level: number, side: number, high: boolean, rng: () => number = Math.random): Tells {
  const other = side === 0 ? (rng() < 0.5 ? 1 : -1) : -side;
  const honest = (p: number, truth: number): number => (rng() < p ? truth : other);
  const looks = rng() < lerp(0.75, 0.42, level);
  return {
    // Early rounds: a glance that is right more often than not. Finals: mostly bait.
    glance: looks ? honest(lerp(0.74, 0.3, level), side) : 0,
    glanceAt: 0.12 + rng() * 0.22,
    hips: honest(lerp(0.88, 0.62, level), side),
    hipsShow: lerp(0.62, 0.24, level) * (0.75 + rng() * 0.5),
    lean: (rng() < lerp(0.85, 0.6, level) ? high : !high) ? -1 : 1,
    stutter: rng() < lerp(0.05, 0.5, level) ? 0.14 + rng() * 0.2 : 0,
  };
}

/** One rival penalty: read the kicker, trust your gut, fly. */
export class DefendPlay implements Scenelet {
  readonly kicker: Toy;
  readonly keeper: Toy;
  private readonly body: KeeperBody;
  private phase: 'intro' | 'wait' | 'run' | 'flight' | 'after' = 'intro';
  private t = 0;
  private runTime = 1.2;
  private aim = { x: 0, y: 0 };
  private tells: Tells = drawTells(0, 0, false);
  private style: KickStyle = 'seco';
  private faked = false;
  private zone: ZoneId | null = null;
  /** Exact spot the gloves were sent to. */
  private spot = { x: 0, y: 0 };
  /** Tapped by hand, instead of picked from the panels. */
  private free = false;
  /** Seconds from the kick to the dive; negative is before it. */
  private diveAt = 0;
  private flight = 0;
  private sinceTouch = -1;
  private touched = { keeper: false, wood: false };
  private settled = false;
  private finish: ((o: DefendResult['outcome']) => void) | null = null;
  private press: { x: number; y: number; t: number } | null = null;
  /** The mode the hint on screen talks about. */
  private hinted: SaveData['keeper'] | null = null;
  private readonly handL = new Vector3();
  private readonly handR = new Vector3();
  onOutcome: ((r: DefendResult) => Echo | void) | null = null;
  private echo: Echo = {};
  /** The last goal is being taken back. */
  private back = false;
  private readonly reach: number;
  /** Size of the screen the panels were last drawn for. */
  private drawn = '';

  constructor(
    private readonly stage: Stage,
    private readonly setup: DefendSetup,
  ) {
    this.kicker = stage.addToy(new Toy(combed(setup.shooter), 0));
    this.keeper = stage.addToy(new Toy(combed(randomLook(setup.keeperKit, 1, { gloves: '#ffffff', hero: true })), 1));
    this.body = new KeeperBody(this.keeper, 'keeperLow');
    this.reach = this.body.span = setup.reach ?? 1;
  }

  setVisible(on: boolean): void {
    this.kicker.group.visible = on;
    this.keeper.group.visible = on;
  }

  /** One penalty of theirs. A goal can be rewound: the kicker comes back with another idea. */
  async face(hint: string | null = null): Promise<DefendResult> {
    let r = await this.play(hint, false);
    while (this.back) {
      await this.rewind();
      r = await this.play(null, true);
    }
    return r;
  }

  private async rewind(): Promise<void> {
    const { stage } = this;
    this.back = false;
    stage.rewinds?.spend();
    this.echo.undo?.();
    // The film was shot from behind the net.
    this.clearNet();
    await stage.rewind();
  }

  private async play(hint: string | null, again: boolean): Promise<DefendResult> {
    const { stage } = this;
    this.prepare();
    stage.scenelet = this;
    stage.onBall = (e) => this.onBall(e);
    const outcome = new Promise<DefendResult['outcome']>((resolve) => {
      this.finish = resolve;
    });
    const guard = stage.untilCancelled();
    try {
      if (!again) {
        // A look at the kicker's face first: learn who you are up against.
        stage.director.set(portraitShot(stage.engine, () => this.kicker.group.position, Math.PI, 3.1, 1.45), 0.6);
        await stage.waitOrTap(1.25, 0.5);
      }
      this.goToGoal(hint);
      await stage.wait(range(0.75, 1.35));
      stage.audio.whistle();
      await stage.wait(range(0.35, 0.95));
      this.startRun();
      const o = await Promise.race([outcome, guard.promise]);
      const feats = o === 'atajada' ? saveFeats({ hands: this.finger, stretch: this.stretch, target: this.aim }) : [];
      const result: DefendResult = { outcome: o, zone: this.zone, target: zoneOf(this.aim.x, this.aim.y), feats };
      this.echo = this.onOutcome?.(result) ?? {};
      await this.epilogue(result);
      return result;
    } finally {
      guard.release();
      this.stopInput();
      stage.onBall = null;
      stage.scenelet = null;
      stage.hud.panels(null);
      stage.hud.diveSpot(null);
      stage.hud.hint(null);
      this.openNet();
      stage.calm();
    }
  }

  private prepare(): void {
    const { stage } = this;
    stage.resetTime();
    stage.calm();
    stage.resetBall(0, PENALTY_DIST);
    this.phase = 'intro';
    this.t = 0;
    this.flight = 0;
    this.sinceTouch = -1;
    this.touched = { keeper: false, wood: false };
    this.settled = false;
    this.zone = null;
    this.faked = false;
    this.finger = false;
    this.stretch = 0;
    this.echo = {};
    this.body.held = false;
    this.body.reset(0, 0.3);
    const { kicker } = this;
    kicker.place(RUN_FROM.x, RUN_FROM.z, Math.atan2(-RUN_FROM.x, PENALTY_DIST - RUN_FROM.z));
    kicker.mood = 'smile';
    kicker.brow = 0.9;
    kicker.gaze.x = kicker.gaze.y = 0;
    this.relax();
    kicker.play('focus').snap();
    this.chooseShot();
    stage.pitch.focus(0, 6.5);
    stage.engine.focusShadows(0, 7, 13);
  }

  private chooseShot(): void {
    const k = this.setup.level;
    const side = Math.random() < 0.14 ? 0 : Math.random() < 0.5 ? 1 : -1;
    const high = Math.random() < 0.36 + k * 0.1;
    // Better kickers live closer to the posts.
    const x = side === 0 ? range(-0.7, 0.7) : side * lerp(range(1.75, 2.7), range(2.4, 3.15), k);
    const y = high ? lerp(range(1.45, 1.9), range(1.65, 2.1), k) : range(0.25, 0.75);
    const { script } = this.setup;
    this.aim = script ?? { x, y };
    this.tells = drawTells(k, script ? Math.sign(script.x) : side, script ? script.y > SPLIT_Y : high);
    this.runTime = range(1.12, 1.4) - k * 0.16;
    this.style = high ? pick(['seco', 'colocado'] as const) : pick(['seco', 'rasante', 'colocado'] as const);
  }

  private relax(): void {
    const { twist } = this.kicker;
    twist.hips = twist.spine = twist.lean = twist.head = 0;
  }

  /** Behind a net that all but disappears, with the kicker right in front. */
  private goToGoal(hint: string | null): void {
    const { stage } = this;
    const { engine, hud } = stage;
    this.phase = 'wait';
    this.clearNet();
    stage.director.set(keeperShot(engine), 0.7);
    hud.hint(hint);
    this.hinted = hint === keepHint(this.setup.mode()) ? this.setup.mode() : null;
    this.drawn = '';
    stage.input.use({
      start: (x, y) => this.onPress(x, y),
      move: (p) => this.onSwipe(p),
      end: () => {
        this.press = null;
      },
      cancel: () => {
        this.press = null;
      },
    });
    stage.keys.use({
      press: (code) => {
        const z = zoneOfKey(code);
        if (z === null) return false;
        this.free = false;
        this.dive(z as ZoneId, zoneCenter(z as ZoneId));
        return true;
      },
    });
  }

  /** Nothing between the camera behind the goal and the kicker. */
  private clearNet(): void {
    const { stage } = this;
    stage.stadium.behindGoal.visible = false;
    stage.goal.setNetOpacity(0.09);
  }

  /** Gives the net and the stand behind it back to the other cameras. */
  private openNet(): void {
    const { stage } = this;
    stage.stadium.behindGoal.visible = true;
    stage.goal.setNetOpacity(0.92);
  }

  private stopInput(): void {
    this.press = null;
    this.stage.input.use(null);
    this.stage.keys.use(null);
  }

  private startRun(): void {
    this.phase = 'run';
    this.t = 0;
    this.stage.tape.load(this.stage.cast);
    this.stage.tape.roll();
    this.kicker.play('run', { stiffness: 20 });
  }

  /** Seconds between the start of the run-up and the boot on the ball. */
  private get kickAt(): number {
    return this.runTime + this.tells.stutter + KICK_CONTACT;
  }

  // Player input ----------------------------------------------------------------

  /** The keeper leaves on the very first touch, wherever it lands. */
  private onPress(x: number, y: number): boolean {
    if (this.zone !== null) return false;
    this.free = this.setup.mode() === 'libre';
    if (this.free) {
      const at = this.stage.pickGoal(x, y, this.body.z);
      if (at) this.dive(zoneOf(at.x, at.y), freePoint(at));
      return true;
    }
    this.press = { x, y, t: this.t };
    const z = this.zoneAt(x, y);
    this.dive(z, zoneCenter(z));
    return true;
  }

  /** A finger that keeps moving was a swipe: the take-off turns with it. */
  private onSwipe(path: readonly SwipePoint[]): void {
    if (!this.press) return;
    const now = path[path.length - 1]!;
    const dx = now.x - this.press.x;
    const dy = now.y - this.press.y;
    if (Math.hypot(dx, dy) < 16) return;
    const late = this.t - this.press.t > REDIRECT;
    this.press = null;
    const col = Math.abs(dx) < Math.abs(dy) * 0.42 ? 1 : dx < 0 ? 0 : 2;
    // Mostly sideways swipes go low, as a real dive does.
    const z = ((dy < -Math.abs(dx) * 0.3 ? 0 : 3) + col) as ZoneId;
    if (this.zone === null) this.dive(z, zoneCenter(z));
    else if (!late && z !== this.zone && !this.settled) this.dive(z, zoneCenter(z), true);
  }

  /** Zone under a pixel. Below the goal counts as low, over it as high. */
  private zoneAt(x: number, y: number): ZoneId {
    const a = this.stage.toScreen(SPLIT_X, SPLIT_Y, 0);
    const b = this.stage.toScreen(-SPLIT_X, SPLIT_Y, 0);
    const col = x < a.x ? 0 : x > b.x ? 2 : 1;
    return ((y < a.y ? 0 : 3) + col) as ZoneId;
  }

  private dive(z: ZoneId, to: { x: number; y: number }, again = false): void {
    if ((this.zone !== null && !again) || (this.phase !== 'run' && this.phase !== 'flight')) return;
    this.zone = z;
    this.spot = to;
    const c = to;
    this.showDive();
    this.stage.hud.hint(null);
    this.diveAt = this.phase === 'run' ? this.t - this.kickAt : this.flight;
    if (again) this.body.redirect();
    if (this.phase === 'flight') {
      const plan = this.assist();
      this.body.dive(plan.x, plan.y, this.reflex(plan), 0);
      this.body.pace(plan.t);
    } else {
      this.body.dive(c.x, c.y, DIVE_SPEED * this.reach, 0);
      // Leaving a touch early still meets the ball: the legs hang in the air.
      if (this.diveAt > -0.45) this.body.pace(-this.diveAt + 0.42);
    }
    navigator.vibrate?.(12);
    // Only a keeper lying down long before the kick lets the kicker choose again.
    if (!again && this.phase === 'run' && this.diveAt < WAY_EARLY && Math.random() < lerp(0.35, 0.9, this.setup.level)) this.changeMind(z);
  }

  private changeMind(z: ZoneId): void {
    if (zoneOf(this.aim.x, this.aim.y) % 3 !== z % 3) return;
    const s = zoneCenter(z).x;
    this.aim.x = s === 0 ? (Math.random() < 0.5 ? -1 : 1) * range(1.9, 2.8) : -Math.sign(s) * range(1.6, 2.6);
    this.faked = true;
  }

  /** Hips fast enough to arrive with the ball, up to what a body can do. */
  private reflex(plan: { x: number; t: number }): number {
    if (plan.t <= 0) return DIVE_SPEED * this.reach;
    const hips = Math.max(0, Math.abs(plan.x - this.keeper.group.position.x) - 0.95);
    return clamp(hips / Math.max(0.08, plan.t), DIVE_SPEED * this.reach, REFLEX * this.reach);
  }

  /**
   * The right panel at the right time guides the gloves to the real ball. A
   * free tap goes where it was tapped, and only the last few inches are given.
   */
  private assist(): { x: number; y: number; t: number } {
    const c = this.spot;
    const { ball } = this.stage;
    const end = flyTo(this.body.z + 0.1, ball.p, ball.v, ball.w, ball.wind);
    if (!end.hit) return { ...c, t: 0 };
    const miss = Math.hypot(end.x - c.x, end.y - c.y);
    const near = this.free ? clamp(1 - (miss - 0.4 * this.reach) / 0.45) : zoneOf(end.x, end.y) === this.zone ? 1 : clamp(1 - (miss - 0.75 * this.reach) / 0.55);
    return { x: lerp(c.x, end.x, near * 0.94), y: lerp(c.y, clamp(end.y, 0.2, 2.45), near * 0.94), t: end.t };
  }

  // Simulation --------------------------------------------------------------------

  private launch(): void {
    const { stage, setup } = this;
    const { ball } = stage;
    this.phase = 'flight';
    this.flight = 0;
    const k = setup.level;
    const sigma = lerp(0.32, 0.17, k) + (this.faked ? 0.12 : 0);
    const tx = this.aim.x + gauss() * sigma;
    const ty = Math.max(BALL_R, this.aim.y + gauss() * sigma * 0.7);
    // Real pace from boot to net: nothing slows down for the keeper.
    const speed = lerp(20.5, 27.5, k) * range(0.95, 1.05);
    const bend = this.style === 'colocado' ? range(8, 30) : gauss() * 6;
    const w = spinVector(0, { top: 6, side: bend });
    const plan = solveAim(ball.p, v3(tx, ty, 0), speed, w, v3());
    ball.capsules = this.keeper.capsules;
    ball.launch(plan.v, w);
    stage.audio.kick(0.8);
    stage.fx.particles.turf(ball.p, ball.v, 10);
    stage.fx.trail.start(0.6);
    if (this.zone !== null && this.diveAt > -0.4) {
      const t = this.assist();
      this.body.adjust(t.x, t.y, 0.8);
      this.body.pace(t.t);
    }
  }

  private onBall(e: BallEvent): void {
    if (this.phase !== 'flight') return;
    const { stage, body } = this;
    if (e.type === 'goal') this.settle('gol');
    else if (e.type === 'post' || e.type === 'bar') {
      this.touched.wood = true;
      this.sinceTouch = 0;
    } else if (e.type === 'hit' && e.capsule.owner === 1) {
      const { ball } = stage;
      const first = !this.touched.keeper;
      this.touched.keeper = true;
      this.sinceTouch = 0;
      if (e.capsule.tag !== 'hand') {
        ball.v.z = Math.max(ball.v.z, 1.5);
        return;
      }
      if (first && body.extension < 0.7 && Math.random() < 0.6) {
        ball.active = false;
        body.hold();
        this.settle('atajada');
        return;
      }
      ball.v.z = Math.max(ball.v.z, range(2.5, 5));
      ball.v.x = ball.v.x * 0.4 + (Math.sign(ball.p.x) || 1) * range(1.5, 4);
      ball.v.y = Math.max(ball.v.y * 0.6, range(1, 3.5));
      stage.fx.particles.sparks(ball.p, 18, ['#ffffff', '#ffe98a']);
      stage.director.shake(0.35);
      if (first && body.extension > 0.6) {
        this.finger = true;
        this.stretch = body.extension;
        stage.hud.panels(null);
        stage.hud.diveSpot(null);
        this.openNet();
        stage.director.set(cornerShot(stage.engine, ball.p.x, ball.p.y, stage.ballAt), 0.001);
      }
    }
  }
  private finger = false;
  private stretch = 0;

  private settle(o: DefendResult['outcome']): void {
    if (this.settled) return;
    this.settled = true;
    this.stage.tape.mark();
    this.phase = 'after';
    this.finish?.(o);
  }

  update(dt: number): void {
    const { stage, body } = this;
    this.t += dt;
    if (this.phase === 'wait') this.drawPanels();
    if (this.phase === 'run') this.updateRun();
    if (this.phase === 'flight' || this.phase === 'after') this.flight += dt;
    if (this.phase === 'flight') {
      const { ball } = stage;
      if (this.sinceTouch >= 0) this.sinceTouch += dt;
      const gone = ball.p.z < -0.9 && !ball.inMouth;
      if (gone || this.sinceTouch > 0.7 || (this.flight > 0.8 && ball.speed() < 0.5) || this.flight > 3.5) {
        this.settle(this.touched.keeper ? 'atajada' : this.touched.wood ? 'palo' : 'afuera');
      }
    }
    if (this.phase === 'wait' || this.phase === 'intro') body.shuffle(Math.sin(this.t * 1.7) * 0.22, dt);
    body.update(dt);
    body.lookAt(stage.ballAt());
    if (this.phase === 'flight' || this.phase === 'after') this.keeper.updateCapsules(dt);
    if (body.held) {
      this.keeper.handWorld('L', this.handL);
      this.keeper.handWorld('R', this.handR);
      body.grip(stage.ball.p, this.handL, this.handR);
      copy3(stage.ball.prev, stage.ball.p);
    }
  }

  /** Run-up with whatever the kicker lets out: eyes, hips and trunk. */
  private updateRun(): void {
    const { kicker, tells } = this;
    this.drawPanels();
    // The stutter freezes the approach for a blink, three quarters of the way in.
    const hold = this.runTime * 0.74;
    const t = this.t < hold ? this.t : Math.max(hold, this.t - tells.stutter);
    const T = this.runTime;
    const k = clamp(t / T);
    // The kicker faces -z, so its own left (+gaze) is world -x.
    const looking = tells.glance !== 0 && k > tells.glanceAt && k < tells.glanceAt + 0.2;
    kicker.gaze.x = looking ? -tells.glance * 0.85 : 0;
    kicker.gaze.y = looking ? 0.1 : -0.7;
    kicker.twist.head = looking ? -tells.glance * 0.8 : 0;
    const loud = this.stage.engine.portrait ? LOUD.far : LOUD.near;
    const hips = clamp((k - 0.62) / 0.3) * tells.hipsShow * loud;
    kicker.twist.hips = -tells.hips * 0.55 * hips;
    kicker.twist.spine = -tells.hips * 0.2 * hips;
    kicker.twist.lean = (tells.lean < 0 ? -0.24 : 0.16) * clamp((k - 0.72) / 0.24) * tells.hipsShow * loud;

    // Curved approach that ends with the plant foot next to the ball.
    const ease = k < 0.1 ? 0 : (k - 0.1) / 0.9;
    const px = 0.27;
    const pz = PENALTY_DIST + 0.18;
    const bow = Math.sin(ease * Math.PI) * 0.25;
    kicker.group.position.x = lerp(RUN_FROM.x, px, ease) + bow;
    kicker.group.position.z = lerp(RUN_FROM.z, pz, ease);
    const from = Math.atan2(-RUN_FROM.x, PENALTY_DIST - RUN_FROM.z);
    const start = from < 0 ? from + Math.PI * 2 : from;
    kicker.group.rotation.y = lerp(start, Math.PI, smooth(ease));
    const stopped = this.t >= hold && this.t < hold + tells.stutter;
    if (stopped && kicker.playing === 'run') kicker.play('hop', { stiffness: 20 });
    else if (!stopped && kicker.playing === 'hop') kicker.play('run', { stiffness: 24 });
    if (k >= 1 && !kicker.playing.startsWith('kick')) kicker.play(KICKS[this.style], { stiffness: 30 });
    if (this.t >= this.kickAt) this.launch();
  }

  /** Thin lines over the goal: enough to choose, never in the way. */
  private drawPanels(): void {
    const { stage } = this;
    const { width, height, portrait } = stage.engine;
    const { script, mark, mode } = this.setup;
    // Once the camera is in place, the lines stay where they are.
    const key = stage.director.still ? `${mode()} ${width} ${height} ${this.zone}` : '';
    if (key && key === this.drawn) return;
    this.drawn = key;
    const lit = mark && script && this.zone === null ? script : null;
    // Changed from the pause menu, right in the middle of a penalty.
    if (this.hinted && this.hinted !== mode() && this.zone === null) stage.hud.hint(keepHint((this.hinted = mode())));
    if (mode() === 'libre') {
      stage.hud.panels(null);
      if (this.zone === null) stage.hud.diveSpot(lit && stage.toScreen(lit.x, lit.y, 0), true);
    } else {
      if (this.zone === null) stage.hud.diveSpot(null);
      stage.hud.panels(([0, 1, 2, 3, 4, 5] as ZoneId[]).map((z) => panelCorners(z, portrait ? TALL : 0).map(([x, y]) => stage.toScreen(x, y, 0))), !isTouch, lit && zoneOf(lit.x, lit.y));
    }
    if (this.zone !== null) this.showDive();
  }

  private showDive(): void {
    const { hud } = this.stage;
    if (this.free) hud.diveSpot(this.stage.toScreen(this.spot.x, this.spot.y, this.body.z));
    else if (this.zone !== null) hud.pickPanel(this.zone);
  }

  private async epilogue(r: DefendResult): Promise<void> {
    const { stage, keeper, kicker } = this;
    const { hud, audio } = stage;
    this.stopInput();
    hud.panels(null);
    hud.diveSpot(null);
    stage.fx.trail.stop();
    this.relax();
    if (r.outcome === 'gol') {
      const { echo } = this;
      hud.toast(call('against'), 'miss', this.zone === null ? 'Te quedaste parado' : this.missNote(r), echo.undo && stage.canRewind ? 60 : 1.7);
      audio.gasp();
      kicker.mood = 'open';
      kicker.play('jumpFist');
      keeper.mood = 'sad';
      if (!echo.undo) await stage.waitOrTap(1.35, 0.45);
      else {
        this.back = await stage.offer('Ese gol no cuenta', echo.next === 'over');
        hud.hushAll();
      }
      return;
    }
    const { echo } = this;
    const saved = r.outcome === 'atajada';
    const special = r.feats.length > 0;
    if (saved) {
      hud.cheer({ title: special ? featCall(r.feats) : this.finger ? call('myFinger') : call('mySave'), tone: 'save', sub: '', feats: r.feats, coins: echo.coins ?? 0, fire: !!echo.fire && !echo.ignited, seconds: special ? 2.5 : 1.7 });
      if (special) audio.special(2);
      if (echo.ignited) hud.ignite();
    } else hud.toast(call(r.outcome === 'palo' ? 'rivalWood' : 'rivalMiss'), 'goal');
    this.finger = false;
    stage.celebrateGoal(special ? 1 : saved ? 0.85 : 0.6, this.setup.fans ?? []);
    kicker.mood = 'sad';
    kicker.play('headHold');
    keeper.mood = 'open';
    await stage.waitOrTap(special ? 1.5 : 1.1, 0.35);
    if (!saved) return;
    stage.resetTime();
    this.openNet();
    if (!this.body.held) {
      this.body.reset(this.keeper.group.position.x * 0.6, 0.6);
      keeper.mood = 'open';
      keeper.play('jumpFist');
    }
    stage.closeUp(keeper, 0, 0.6);
    await stage.waitOrTap(1.35, 0.25);
  }

  private missNote(r: DefendResult): string {
    if (this.faked) return 'Te acostaste antes y te esperó';
    if (r.zone !== null && r.zone % 3 === r.target % 3) {
      if (this.diveAt < -0.45) return 'Era ahí, pero saliste muy antes';
      return this.diveAt > 0.12 ? 'Bien leído, llegaste tarde' : 'Casi. Era ahí';
    }
    return pick(['Te engañó', 'Era el otro palo', 'La escondió bien']);
  }

  dispose(): void {
    this.stopInput();
    this.stage.removeToy(this.kicker);
    this.stage.removeToy(this.keeper);
  }
}
