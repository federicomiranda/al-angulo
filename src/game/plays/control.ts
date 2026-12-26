import { clamp, copy3, v3, type V3 } from '../../core/math';
import {
  MIN_POWER,
  STRIKE_REACH,
  launchKick,
  pullLength,
  readPull,
  readStrike,
  sideToAngle,
  type Aim,
  type Kick,
  type Pull,
  type ShotStats,
  type Strike,
} from '../../input/kick';
import type { SwipePoint } from '../../input/pointer';
import { airAcceleration } from '../../physics/ball';
import { BALL_R } from '../../physics/constants';
import type { BallSpot } from '../../world/strikeBall';
import type { Stage } from '../stage';

export interface KickSetup {
  /** Where the ball is right now. */
  origin(): V3;
  /** Yaw of a centred aim. */
  base(): number;
  /** Widest aim to each side, in radians. */
  maxAz(): number;
  /** Metres to the target, for the length of the marks on the grass. */
  reach(): number;
  stats: ShotStats;
  /** Last touch on the kick, such as the gentle help near the posts. */
  refine?(p0: V3, k: Kick): Kick;
  /** The close-up of the ball opened or closed. */
  onStep(step: 'aim' | 'strike'): void;
  onKick(aim: Aim, strike: Strike): void;
}

type Step = 'off' | 'aim' | 'strike';

/** Share of the way to the target that the preview reveals. */
const PREVIEW = 0.26;

/**
 * Two steps, the same for every kick of the game: pull back to choose aim and
 * power, then pick the spot of the ball to strike. Letting go kicks.
 */
export class KickControl {
  private step: Step = 'off';
  private setup: KickSetup | null = null;
  private start: { x: number; y: number } | null = null;
  private pull: Pull | null = null;
  private aim: Aim = { power: 0, az: 0 };
  private hit: Strike = { x: 0, y: 0 };
  private touch: { inside: boolean; x: number; y: number; from: Strike; moved: boolean } | null = null;
  private coach = false;
  private readonly path: V3[] = [];

  constructor(private readonly stage: Stage) {}

  /** True while the finger is choosing something. */
  get busy(): boolean {
    return this.start !== null || this.step === 'strike';
  }
  get phase(): Step {
    return this.step;
  }

  begin(setup: KickSetup): void {
    this.setup = setup;
    this.toAim();
  }

  /** Shows the gestures with a ghost hand until each one is done once. */
  teach(): void {
    this.coach = true;
    if (this.step === 'aim' && !this.start) this.showCoach();
  }

  stop(): void {
    const { hud, fx, input, strikeBall } = this.stage;
    if (this.step !== 'off') input.use(null);
    this.step = 'off';
    this.start = null;
    this.touch = null;
    this.setup = null;
    this.coach = false;
    hud.power(null);
    hud.pull(null);
    hud.strike(null);
    hud.guide(null);
    fx.arrow.hide();
    fx.dots.hide();
    strikeBall.hide();
  }

  // Step 1 ----------------------------------------------------------------------

  private toAim(): void {
    const { stage } = this;
    this.step = 'aim';
    this.start = null;
    this.pull = null;
    this.touch = null;
    stage.hud.strike(null);
    stage.fx.dots.hide();
    stage.fx.arrow.hide();
    stage.strikeBall.hide();
    this.setup!.onStep('aim');
    stage.input.use({
      start: (x, y) => {
        this.start = { x, y };
        stage.hud.guide(null);
        stage.hud.hint(null);
        stage.hud.hush();
        return true;
      },
      move: (p) => this.onPull(p),
      end: (p) => {
        this.onPull(p);
        this.lockAim();
      },
      cancel: () => this.dropPull(),
    });
    if (this.coach) this.showCoach();
  }

  private showCoach(): void {
    const { engine, hud } = this.stage;
    const { width: w, height: h, portrait } = engine;
    if (this.step === 'aim') {
      const y = h * (portrait ? 0.6 : 0.52);
      hud.guide('pull', { x: w * 0.5, y }, Math.min(pullLength({ width: w, height: h }, y) * 0.75, h - y - 70));
      hud.hint('Arrastrá hacia atrás: más lejos, más fuerte. A los costados, apuntás');
    } else if (this.step === 'strike') {
      const b = this.ballSpot();
      hud.guide('strike', { x: b.x, y: b.y }, b.r);
      // Above the ball, or beside it when the screen is too low for that.
      const left = b.x - b.r * 1.5;
      const place = b.x > w * 0.6 ? { x: left * 0.6, y: h - 34, width: left * 0.8 } : { x: b.x, y: b.y - b.r * 1.08 - 118, width: Math.min(w - 40, 400) };
      hud.hint('Elegí dónde le pegás y soltá. Abajo sube, a los costados dobla', place);
    }
  }

  private dropPull(): void {
    this.start = null;
    this.pull = null;
    this.stage.hud.power(null);
    this.stage.hud.pull(null);
    this.stage.fx.arrow.hide();
    if (this.coach && this.step === 'aim') this.showCoach();
  }

  private onPull(path: readonly SwipePoint[]): void {
    const { start, setup, stage } = this;
    if (!start || !setup) return;
    const now = path[path.length - 1]!;
    const far = Math.hypot(now.x - start.x, now.y - start.y) > 14;
    // Pull or push is decided once, at the start of the gesture.
    this.pull = readPull(start, now, stage.engine, this.pull && far ? this.pull.mode : undefined);
    this.aim = { power: this.pull.power, az: sideToAngle(this.pull.side, setup.maxAz()) };
    stage.hud.power(this.aim.power);
    stage.hud.pull(start, now);
    this.drawArrow();
  }

  private drawArrow(): void {
    const { setup, stage, aim } = this;
    if (!setup) return;
    if (aim.power < MIN_POWER && this.step === 'aim') stage.fx.arrow.hide();
    else stage.fx.arrow.show(setup.origin(), setup.base() + aim.az, aim.power, setup.reach());
  }

  private lockAim(): void {
    const { stage } = this;
    this.start = null;
    stage.hud.pull(null);
    if (this.aim.power < MIN_POWER) {
      this.dropPull();
      stage.hud.hint('Tirá más para atrás para cargar fuerza');
      return;
    }
    this.toStrike();
  }

  // Step 2 ----------------------------------------------------------------------

  /** Under the thumb upright, to one side lying down: the play stays in view. */
  private ballSpot(): BallSpot {
    const { width: w, height: h, portrait } = this.stage.engine;
    if (portrait) {
      const r = Math.min(w * 0.3, h * 0.145, 170);
      return { x: w / 2, y: h * 0.735, r };
    }
    const r = clamp(h * 0.2, 74, 150);
    return { x: w - r - Math.max(64, w * 0.11), y: h < 560 ? h * 0.6 : h - r * 1.08 - 90, r };
  }

  private toStrike(): void {
    const { stage, setup } = this;
    if (!setup) return;
    this.step = 'strike';
    this.hit = { x: 0, y: 0 };
    this.touch = null;
    const o = setup.origin();
    const c = stage.toScreen(o.x, o.y, o.z);
    const edge = stage.toScreen(o.x, o.y + BALL_R, o.z);
    const spot = this.ballSpot();
    stage.audio.tick();
    navigator.vibrate?.(10);
    stage.hud.power(null);
    stage.hud.hint(null);
    stage.hud.strike(spot, this.aim.power, () => {
      stage.audio.back();
      this.toAim();
    });
    stage.strikeBall.show({ x: c.x, y: c.y, r: Math.max(6, Math.abs(edge.y - c.y)) }, spot);
    setup.onStep('strike');
    this.showStrike();
    stage.input.use({
      start: (x, y) => this.pressBall(x, y),
      move: (p) => this.dragBall(p[p.length - 1]!),
      end: (p) => {
        this.dragBall(p[p.length - 1]!);
        const t = this.touch;
        this.touch = null;
        // A stray tap beside the ball does not kick.
        if (t && (t.inside || t.moved)) this.kick();
        else this.showStrike();
      },
      cancel: () => {
        this.touch = null;
        this.showStrike();
      },
      hover: (x, y) => {
        const b = this.ballSpot();
        if (Math.hypot(x - b.x, y - b.y) > b.r * 1.15) return;
        this.hit = readStrike(x, y, b);
        this.showStrike();
      },
    });
    if (this.coach) this.showCoach();
  }

  private pressBall(x: number, y: number): boolean {
    const b = this.ballSpot();
    const inside = Math.hypot(x - b.x, y - b.y) < b.r * 1.22;
    if (inside) this.hit = readStrike(x, y, b);
    this.touch = { inside, x, y, from: { ...this.hit }, moved: false };
    this.stage.hud.guide(null);
    this.stage.hud.hint(null);
    this.showStrike();
    return true;
  }

  private dragBall(p: { x: number; y: number }): void {
    const { touch } = this;
    if (!touch) return;
    const b = this.ballSpot();
    if (touch.inside) this.hit = readStrike(p.x, p.y, b);
    else {
      // From outside the ball the finger works like a trackpad, never covering it.
      if (Math.hypot(p.x - touch.x, p.y - touch.y) > 8) touch.moved = true;
      this.hit = readStrike(b.x + touch.from.x * b.r + p.x - touch.x, b.y - touch.from.y * b.r + p.y - touch.y, b);
    }
    this.showStrike();
  }

  private showStrike(): void {
    const { stage, setup, hit } = this;
    if (!setup) return;
    stage.hud.aimStrike(hit, this.ballSpot().r, this.touch !== null);
    const p0 = setup.origin();
    let k = launchKick(this.aim, hit, setup.base(), setup.stats);
    if (setup.refine) k = setup.refine(p0, k);
    this.trace(p0, k, setup.reach() * PREVIEW);
    stage.fx.dots.show(this.path, 1);
    this.drawArrow();
  }

  /** First stretch of the flight. The rest is for the player to imagine. */
  private trace(p0: V3, k: Kick, far: number): void {
    const { path } = this;
    path.length = 0;
    const p = copy3(v3(), p0);
    const v = copy3(v3(), k.v);
    const w = copy3(v3(), k.w);
    const a = v3();
    const h = 1 / 120;
    for (let i = 0; i < 260; i++) {
      airAcceleration(a, v, w, this.stage.ball.wind);
      v.x += a.x * h;
      v.y += a.y * h;
      v.z += a.z * h;
      p.x += v.x * h;
      p.y += v.y * h;
      p.z += v.z * h;
      if (p.y < BALL_R) {
        p.y = BALL_R;
        v.y = 0;
      }
      path.push(copy3(v3(), p));
      if (Math.hypot(p.x - p0.x, p.z - p0.z) >= far) break;
    }
  }

  private kick(): void {
    const { setup, aim, hit } = this;
    if (!setup) return;
    const { onKick } = setup;
    this.stop();
    onKick({ ...aim }, { ...hit });
  }

  /** Keeps the marks glued to a ball that moves and to a window that resizes. */
  update(real: number): void {
    const { stage } = this;
    stage.strikeBall.update(real, this.hit);
    if (this.step === 'aim' && this.start && this.pull) this.drawArrow();
    if (this.step !== 'strike') return;
    stage.strikeBall.move(this.ballSpot());
    this.showStrike();
  }

  /** Kicks straight away. Used by the tests that play on their own. */
  force(aim: Aim, strike: Strike): void {
    this.aim = aim;
    const d = Math.hypot(strike.x, strike.y);
    this.hit = d > STRIKE_REACH ? { x: (strike.x / d) * STRIKE_REACH, y: (strike.y / d) * STRIKE_REACH } : strike;
    this.kick();
  }
}
