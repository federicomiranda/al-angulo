import { Vector3 } from 'three';
import { KeeperBody } from '../../actors/keeper';
import { KICK_CONTACT } from '../../actors/pose';
import { Toy, randomLook, type Look } from '../../actors/toy';
import { cornerShot, keeperShot, portraitShot } from '../../camera/director';
import { clamp, copy3, gauss, lerp, range, v3 } from '../../core/math';
import { BASE_STATS, shotSpin } from '../../input/curve';
import type { SwipePoint } from '../../input/curve';
import type { BallEvent } from '../../physics/ball';
import { BALL_R, GOAL_H, HALF_W, PENALTY_DIST } from '../../physics/constants';
import { flyTo, solveAim } from '../../physics/solver';
import { call } from '../../ui/strings';
import type { ZoneId } from '../../ui/hud';
import type { Kit } from '../data/teams';
import type { Scenelet, Stage } from '../stage';

export interface DefendSetup {
  shooter: Look;
  keeperKit: Kit;
  /** 0..1: pace, placement, and how well the kicker hides the shot. */
  level: number;
  fans?: readonly string[];
}

export interface DefendResult {
  outcome: 'gol' | 'atajada' | 'palo' | 'afuera';
  zone: ZoneId | null;
  target: ZoneId;
}

/** Zones as the player sees them from behind the net: row 0 is the top. */
const COLS = [-1, 0, 1] as const;
const SPLIT_X = 1.22;
const SPLIT_Y = 1.22;

/** The camera looks towards +z, so the left of the screen is world +x. */
const zoneOf = (x: number, y: number): ZoneId => {
  const col = x > SPLIT_X ? 0 : x < -SPLIT_X ? 2 : 1;
  return ((y > SPLIT_Y ? 0 : 3) + col) as ZoneId;
};
const zoneCenter = (z: ZoneId): { x: number; y: number } => {
  const col = z % 3;
  return { x: -COLS[col]! * 2.55, y: z < 3 ? (col === 1 ? 2.15 : 1.95) : col === 1 ? 0.45 : 0.42 };
};

const KEYS: Record<string, ZoneId> = { q: 0, w: 1, e: 2, a: 3, s: 4, d: 5 };

/** Hip speed of the player's keeper, in m/s. */
const DIVE_SPEED = 6.1;

const RUN_FROM = { x: 1.5, z: PENALTY_DIST + 4.3 };

/** One rival penalty: read the kicker, pick a zone, fly. */
export class DefendPlay implements Scenelet {
  readonly kicker: Toy;
  readonly keeper: Toy;
  private readonly body: KeeperBody;
  private phase: 'intro' | 'wait' | 'run' | 'flight' | 'after' = 'intro';
  private t = 0;
  private runTime = 1.2;
  private aim = { x: 0, y: 0 };
  private faked = false;
  private eyesLie = false;
  private zone: ZoneId | null = null;
  private diveAt = 0;
  private flight = 0;
  private sinceTouch = -1;
  private touched = { keeper: false, wood: false };
  private settled = false;
  private finish: ((o: DefendResult['outcome']) => void) | null = null;
  private press: { x: number; y: number; timer: number } | null = null;
  private readonly handL = new Vector3();
  private readonly handR = new Vector3();
  onOutcome: ((r: DefendResult) => void) | null = null;

  constructor(
    private readonly stage: Stage,
    private readonly setup: DefendSetup,
  ) {
    this.kicker = stage.addToy(new Toy(setup.shooter, 0));
    this.keeper = stage.addToy(new Toy(randomLook(setup.keeperKit, 1, { gloves: '#ffffff', hero: true }), 1));
    this.body = new KeeperBody(this.keeper);
  }

  setVisible(on: boolean): void {
    this.kicker.group.visible = on;
    this.keeper.group.visible = on;
  }

  async face(hint: string | null = null): Promise<DefendResult> {
    const { stage } = this;
    this.prepare();
    stage.scenelet = this;
    stage.onBall = (e) => this.onBall(e);
    const outcome = new Promise<DefendResult['outcome']>((resolve) => {
      this.finish = resolve;
    });
    const guard = stage.untilCancelled();
    try {
      // A look at the kicker's face first: learn who you are up against.
      stage.director.set(portraitShot(stage.engine, () => this.kicker.group.position, Math.PI, 3.1, 1.45), 0.6);
      await stage.waitOrTap(1.25, 0.5);
      this.goToGoal(hint);
      await stage.wait(range(0.75, 1.35));
      stage.audio.whistle();
      await stage.wait(range(0.35, 0.8));
      this.startRun();
      const o = await Promise.race([outcome, guard.promise]);
      const result: DefendResult = { outcome: o, zone: this.zone, target: zoneOf(this.aim.x, this.aim.y) };
      this.onOutcome?.(result);
      await this.epilogue(result);
      return result;
    } finally {
      guard.release();
      this.stopInput();
      stage.onBall = null;
      stage.scenelet = null;
      stage.engine.pip = null;
      stage.hud.pip(null);
      stage.hud.zones(null);
      stage.hud.hint(null);
      stage.stadium.behindGoal.visible = true;
      stage.goal.setNetOpacity(0.92);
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
    this.body.held = false;
    this.body.reset(0, 0.3);
    const { kicker } = this;
    kicker.place(RUN_FROM.x, RUN_FROM.z, Math.atan2(-RUN_FROM.x, PENALTY_DIST - RUN_FROM.z));
    kicker.mood = 'smile';
    kicker.brow = 0.9;
    kicker.gaze.x = kicker.gaze.y = 0;
    kicker.twist.hips = kicker.twist.spine = kicker.twist.lean = 0;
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
    const x = side === 0 ? range(-0.7, 0.7) : side * lerp(range(1.75, 2.7), range(2.5, 3.2), k);
    const y = high ? lerp(range(1.45, 1.9), range(1.7, 2.12), k) : range(0.25, 0.75);
    this.aim = { x, y };
    this.eyesLie = Math.random() < lerp(0.05, 0.55, k);
    this.runTime = range(1.12, 1.35) - k * 0.18;
  }

  /** Behind the net, with the six zones and a close-up of the kicker. */
  private goToGoal(hint: string | null): void {
    const { stage } = this;
    const { engine, hud } = stage;
    this.phase = 'wait';
    stage.stadium.behindGoal.visible = false;
    stage.goal.setNetOpacity(0.34);
    stage.director.set(keeperShot(engine), 0.7);
    hud.hint(hint);
    const w = engine.portrait ? Math.min(250, engine.width * 0.6) : Math.min(224, engine.width * 0.17);
    const h = engine.portrait ? w * 0.86 : w * 0.8;
    engine.pip = { x: engine.portrait ? (engine.width - w) / 2 : engine.width - w - 92, y: engine.portrait ? 132 : 20, w: Math.round(w), h: Math.round(h) };
    hud.pip(engine.pip);
    this.framePip();
    stage.input.use({
      start: (x, y) => this.onPress(x, y),
      move: (p) => this.onSwipe(p),
      end: (p) => this.onLift(p),
      cancel: () => this.dropPress(),
    });
    addEventListener('keydown', this.onKey);
  }

  private stopInput(): void {
    this.dropPress();
    this.stage.input.use(null);
    removeEventListener('keydown', this.onKey);
  }

  private startRun(): void {
    this.phase = 'run';
    this.t = 0;
    this.kicker.play('run', { stiffness: 20 });
  }

  // Player input ----------------------------------------------------------------

  private readonly onKey = (e: KeyboardEvent): void => {
    const z = KEYS[e.key.toLowerCase()];
    if (z !== undefined) this.dive(z);
  };

  private onPress(x: number, y: number): boolean {
    if (this.zone !== null) return false;
    // A swipe needs a moment to show itself; a still finger is a tap.
    const timer = window.setTimeout(() => this.tapAt(x, y), 95);
    this.press = { x, y, timer };
    return true;
  }

  private onSwipe(path: readonly SwipePoint[]): void {
    if (!this.press) return;
    const p = path[path.length - 1]!;
    const dx = p.x - this.press.x;
    const dy = p.y - this.press.y;
    if (Math.hypot(dx, dy) < 26) return;
    this.dropPress();
    const col = Math.abs(dx) < Math.abs(dy) * 0.42 ? 1 : dx < 0 ? 0 : 2;
    // Mostly sideways swipes go low, as a real dive does.
    this.dive(((dy < -Math.abs(dx) * 0.3 ? 0 : 3) + col) as ZoneId);
  }

  private onLift(path: readonly SwipePoint[]): void {
    if (!this.press) return;
    this.dropPress();
    const p = path[0]!;
    this.tapAt(p.x, p.y);
  }

  private dropPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = null;
  }

  private tapAt(x: number, y: number): void {
    this.dropPress();
    const p = this.stage.pickGoal(x, y);
    if (p) this.dive(zoneOf(p.x, p.y));
  }

  private dive(z: ZoneId): void {
    if (this.zone !== null || (this.phase !== 'run' && this.phase !== 'flight')) return;
    this.zone = z;
    this.stage.hud.pickZone(z);
    this.stage.hud.hint(null);
    const c = zoneCenter(z);
    this.diveAt = this.phase === 'run' ? this.t - (this.runTime + KICK_CONTACT) : this.flight;
    const plan = this.phase === 'flight' ? this.assist(z, c) : { ...c, t: 0 };
    this.body.dive(plan.x, plan.y, DIVE_SPEED, 0.02);
    this.body.pace(plan.t);
    navigator.vibrate?.(12);
    // Diving early shows your cards, and good kickers notice.
    if (this.phase === 'run' && this.diveAt < -0.3 && Math.random() < lerp(0.25, 0.92, this.setup.level)) this.changeMind(z);
  }

  private changeMind(z: ZoneId): void {
    if (zoneOf(this.aim.x, this.aim.y) % 3 !== z % 3) return;
    const s = zoneCenter(z).x;
    this.aim.x = s === 0 ? (Math.random() < 0.5 ? -1 : 1) * range(1.9, 2.8) : -Math.sign(s) * range(1.6, 2.6);
    this.faked = true;
  }

  /** The right zone at the right time guides the gloves to the real ball. */
  private assist(z: ZoneId, c: { x: number; y: number }): { x: number; y: number; t: number } {
    const { ball } = this.stage;
    const end = flyTo(this.body.z + 0.1, ball.p, ball.v, ball.w, ball.wind);
    if (!end.hit) return { ...c, t: 0 };
    const near = zoneOf(end.x, end.y) === z ? 1 : clamp(1 - (Math.hypot(end.x - c.x, end.y - c.y) - 0.75) / 0.55);
    return { x: lerp(c.x, end.x, near * 0.94), y: lerp(c.y, clamp(end.y, 0.2, 2.45), near * 0.94), t: end.t };
  }

  // Simulation --------------------------------------------------------------------

  private launch(): void {
    const { stage, setup } = this;
    const { ball } = stage;
    this.phase = 'flight';
    this.flight = 0;
    const k = setup.level;
    const sigma = lerp(0.34, 0.16, k) + (this.faked ? 0.12 : 0);
    const tx = this.aim.x + gauss() * sigma;
    const ty = Math.max(BALL_R, this.aim.y + gauss() * sigma * 0.7);
    const speed = lerp(19.5, 27.5, k) * range(0.94, 1.05);
    const w = shotSpin(clamp(gauss() * 0.3, -0.8, 0.8), 0.5, BASE_STATS);
    const plan = solveAim(ball.p, v3(tx, ty, 0), speed, w, v3());
    ball.capsules = this.keeper.capsules;
    ball.launch(plan.v, w);
    stage.audio.kick(0.7);
    stage.fx.particles.turf(ball.p, ball.v, 10);
    stage.fx.trail.start(0.7);
    // The reaction window: the world holds its breath for a moment.
    if (this.zone === null) stage.slow(lerp(0.45, 0.66, k), lerp(0.6, 0.34, k));
    else {
      const c = zoneCenter(this.zone);
      if (this.diveAt > -0.32) {
        const t = this.assist(this.zone, c);
        this.body.adjust(t.x, t.y, 0.8);
        this.body.pace(t.t);
      }
    }
  }

  private onBall(e: BallEvent): void {
    if (this.phase !== 'flight') return;
    const { stage, body } = this;
    if (e.type === 'goal') this.settle('gol');
    else if (e.type === 'post' || e.type === 'bar') {
      this.touched.wood = true;
      this.sinceTouch = 0;
      stage.slow(0.3, 0.45);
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
      if (first && body.extension > 0.6) {
        this.finger = true;
        stage.slow(0.2, 0.8);
        stage.goal.setNetOpacity(0.92);
        stage.stadium.behindGoal.visible = true;
        stage.engine.pip = null;
        stage.hud.pip(null);
        stage.hud.zones(null);
        stage.director.set(cornerShot(stage.engine, ball.p.x, ball.p.y, stage.ballAt), 0.001);
      }
    }
  }
  private finger = false;

  private settle(o: DefendResult['outcome']): void {
    if (this.settled) return;
    this.settled = true;
    this.phase = 'after';
    this.finish?.(o);
  }

  update(dt: number): void {
    const { stage, body } = this;
    this.t += dt;
    if (this.phase === 'wait') this.drawZones();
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
    if (stage.engine.pip) this.framePip();
  }

  /** Run-up with its tells: the eyes first, then the hips, then the lean. */
  private updateRun(): void {
    const { kicker, setup, aim } = this;
    this.drawZones();
    const T = this.runTime;
    const k = clamp(this.t / T);
    const clarity = lerp(1, 0.42, setup.level);
    const s = Math.abs(aim.x) < SPLIT_X ? 0 : Math.sign(aim.x);
    // The kicker faces -z, so its own left (+gaze) is world -x.
    const eyes = this.eyesLie ? (s === 0 ? 1 : -s) : s;
    const look = k > 0.12 && k < 0.5;
    kicker.gaze.x = look ? -eyes : 0;
    kicker.gaze.y = look ? (aim.y > SPLIT_Y ? 0.8 : -0.2) : -0.7;
    const hips = clamp((k - 0.52) / 0.3);
    kicker.twist.hips = -s * 0.62 * hips * clarity;
    kicker.twist.spine = -s * 0.25 * hips * clarity;
    const lean = clamp((k - 0.66) / 0.26);
    kicker.twist.lean = (aim.y > SPLIT_Y ? -0.36 : 0.2) * lean * clarity;

    // Curved approach that ends with the plant foot next to the ball.
    const ease = k < 0.12 ? 0 : (k - 0.12) / 0.88;
    const px = 0.27;
    const pz = PENALTY_DIST + 0.18;
    const bow = Math.sin(ease * Math.PI) * 0.25;
    kicker.group.position.x = lerp(RUN_FROM.x, px, ease) + bow;
    kicker.group.position.z = lerp(RUN_FROM.z, pz, ease);
    const straight = Math.PI;
    const from = Math.atan2(-RUN_FROM.x, PENALTY_DIST - RUN_FROM.z);
    const start = from < 0 ? from + Math.PI * 2 : from;
    kicker.group.rotation.y = lerp(start, straight - s * 0.2 * hips * clarity, smoothK(ease));
    if (this.t >= T && kicker.playing !== 'kick') kicker.play('kick', { stiffness: 30 });
    if (this.t >= T + KICK_CONTACT) this.launch();
  }

  private framePip(): void {
    const cam = this.stage.engine.pipCamera;
    const p = this.kicker.group.position;
    cam.fov = 32;
    cam.position.set(p.x * 0.75, 1.35, p.z - 4.3);
    cam.lookAt(p.x, 1.02, p.z);
    cam.updateMatrixWorld();
  }

  private drawZones(): void {
    const { stage } = this;
    const xs = [HALF_W, SPLIT_X, -SPLIT_X, -HALF_W];
    const ys = [GOAL_H, SPLIT_Y, 0];
    const gap = 0.07;
    const quads = [];
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 3; c++) {
        const x0 = xs[c]! - gap;
        const x1 = xs[c + 1]! + gap;
        const y0 = ys[r]! - gap;
        const y1 = ys[r + 1]! + gap;
        quads.push([stage.toScreen(x0, y0, 0), stage.toScreen(x1, y0, 0), stage.toScreen(x1, y1, 0), stage.toScreen(x0, y1, 0)]);
      }
    stage.hud.zones(quads);
    if (this.zone !== null) stage.hud.pickZone(this.zone);
  }

  private async epilogue(r: DefendResult): Promise<void> {
    const { stage, keeper, kicker } = this;
    const { hud, audio } = stage;
    this.stopInput();
    hud.zones(null);
    stage.fx.trail.stop();
    kicker.twist.hips = kicker.twist.spine = kicker.twist.lean = 0;
    if (r.outcome === 'gol') {
      hud.toast(call('against'), 'miss', this.zone === null ? 'Te quedaste parado' : this.missNote(r));
      audio.gasp();
      kicker.mood = 'open';
      kicker.play('jumpFist');
      keeper.mood = 'sad';
      await stage.waitOrTap(1.6, 0.6);
      return;
    }
    const saved = r.outcome === 'atajada';
    hud.toast(saved ? (this.finger ? call('myFinger') : call('mySave')) : call(r.outcome === 'palo' ? 'rivalWood' : 'rivalMiss'), 'goal');
    this.finger = false;
    stage.celebrateGoal(saved ? 0.9 : 0.6, this.setup.fans ?? []);
    kicker.mood = 'sad';
    kicker.play('headHold');
    keeper.mood = 'open';
    await stage.waitOrTap(1.25, 0.5);
    if (!saved) return;
    stage.resetTime();
    stage.engine.pip = null;
    hud.pip(null);
    stage.stadium.behindGoal.visible = true;
    stage.goal.setNetOpacity(0.92);
    if (!this.body.held) {
      this.body.reset(this.keeper.group.position.x * 0.6, 0.6);
      keeper.mood = 'open';
      keeper.play('jumpFist');
    }
    stage.closeUp(keeper, 0, 0.6);
    await stage.waitOrTap(1.5, 0.35);
  }

  private missNote(r: DefendResult): string {
    if (this.faked) return 'Te adelantaste y cambió el palo';
    if (r.zone !== null && r.zone === r.target) return this.diveAt > 0.12 ? 'Bien leído, pero llegaste tarde' : 'Casi. Era ahí';
    return 'Mirale la cadera, no los ojos';
  }

  dispose(): void {
    this.stopInput();
    this.stage.removeToy(this.kicker);
    this.stage.removeToy(this.keeper);
  }
}

const smoothK = (k: number): number => k * k * (3 - 2 * k);
