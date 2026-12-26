import { isTouch } from '../../core/engine';
import { clamp, type V3 } from '../../core/math';
import {
  MIN_POWER,
  STRIKE_REACH,
  launchKick,
  pullLength,
  readPull,
  readStrike,
  sideToAngle,
  tremble,
  type Aim,
  type Pull,
  type ShotStats,
  type Strike,
} from '../../input/kick';
import { actionOf } from '../../input/keys';
import type { SwipePoint } from '../../input/pointer';
import { BALL_R } from '../../physics/constants';
import { previewPath } from '../../physics/solver';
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
  /** Metres of the flight that the dotted line gives away. */
  preview(): number;
  stats: ShotStats;
  /** The close-up of the ball opened or closed. */
  onStep(step: 'aim' | 'strike'): void;
  onKick(aim: Aim, strike: Strike): void;
}

type Step = 'off' | 'aim' | 'strike';

/** Where the meter wakes up for whoever plays with the keyboard. */
const KEY_POWER = 0.5;

/**
 * Two steps, the same for every kick of the game: pull back to choose aim and
 * power, then pick the spot of the ball to strike. Letting go kicks. The
 * keyboard walks through the same two steps with arrows and space.
 */
/** What a lesson asks for: a stretch of the power meter and a spot on the ball. */
export interface KickGoal {
  power: readonly [number, number];
  strike: Strike;
}

export class KickControl {
  private step: Step = 'off';
  private setup: KickSetup | null = null;
  private start: { x: number; y: number } | null = null;
  private pull: Pull | null = null;
  private aim: Aim = { power: 0, az: 0 };
  private hit: Strike = { x: 0, y: 0 };
  private touch: { inside: boolean; x: number; y: number; from: Strike; moved: boolean } | null = null;
  private coach = false;
  /** Aim driven by the arrows: they hold a value instead of a finger. */
  private keyed: { power: number; side: number; hold: number } | null = null;
  private goal: KickGoal | null = null;
  private clock = 0;
  private readonly path: V3[] = [];

  constructor(private readonly stage: Stage) {}

  /** True while the finger is choosing something. */
  get busy(): boolean {
    return this.start !== null || this.keyed !== null || this.step === 'strike';
  }
  get phase(): Step {
    return this.step;
  }

  begin(setup: KickSetup): void {
    this.setup = setup;
    this.toAim();
  }

  /** Shows the gestures with a ghost hand until each one is done once. A goal adds marks to reach for. */
  teach(goal: KickGoal | null = null): void {
    this.coach = true;
    this.goal = goal;
    if (this.step === 'aim' && !this.start) this.showCoach();
  }

  stop(): void {
    const { hud, fx, input, strikeBall } = this.stage;
    if (this.step !== 'off') {
      input.use(null);
      this.stage.keys.use(null);
    }
    this.step = 'off';
    this.keyed = null;
    this.start = null;
    this.touch = null;
    this.setup = null;
    this.coach = false;
    this.goal = null;
    hud.powerGoal(null);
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
    this.keyed = null;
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
        this.keyed = null;
        this.engage();
        return true;
      },
      move: (p) => this.onPull(p),
      end: (p) => {
        this.onPull(p);
        this.lockAim();
      },
      cancel: () => this.dropPull(),
    });
    stage.keys.use({ press: (code) => this.pressKey(code) });
    if (this.coach) this.showCoach();
  }

  /** The player got going: notices and lessons get out of the way. */
  private engage(): void {
    const { hud } = this.stage;
    hud.guide(null);
    hud.hint(null);
    hud.hush();
  }

  private showCoach(): void {
    const { engine, hud } = this.stage;
    const { width: w, height: h, portrait } = engine;
    if (this.step === 'aim') {
      const y = h * (portrait ? 0.6 : 0.52);
      const { goal } = this;
      hud.powerGoal(goal?.power ?? null);
      hud.guide('pull', { x: w * 0.5, y }, Math.min(pullLength({ width: w, height: h }, y) * (goal ? (goal.power[0] + goal.power[1]) / 2 : 0.75), h - y - 70), !goal);
      hud.hint(goal ? `Arrastrá hacia atrás hasta la marca verde y soltá${isTouch ? '' : ' (o usá ↑ y Espacio)'}` : 'Arrastrá hacia atrás: más lejos, más fuerte. A los costados, apuntás');
    } else if (this.step === 'strike') {
      const b = this.ballSpot();
      const { goal } = this;
      if (goal) hud.guide('spot', { x: b.x + goal.strike.x * b.r, y: b.y - goal.strike.y * b.r }, b.r);
      else hud.guide('strike', { x: b.x, y: b.y }, b.r);
      // Above the ball, or beside it when the screen is too low for that.
      const left = b.x - b.r * 1.5;
      const place = b.x > w * 0.6 ? { x: left * 0.6, y: h - 34, width: left * 0.8 } : { x: b.x, y: b.y - b.r * 1.08 - 118, width: Math.min(w - 40, 400) };
      hud.hint(goal ? `Tocá el punto de abajo y soltá: por ahí la pelota sube${isTouch ? '' : ' (o ↓ y Espacio)'}` : 'Elegí dónde le pegás y soltá. Abajo sube, a los costados dobla', place);
    }
  }

  private dropPull(): void {
    this.start = null;
    this.keyed = null;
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
    stage.hud.pull(start, now);
    this.setAim(this.pull.power, this.pull.side);
  }

  private setAim(power: number, side: number): void {
    const { setup, stage } = this;
    if (!setup) return;
    this.aim = { power, az: sideToAngle(side, setup.maxAz()) + tremble(power, this.clock, setup.stats) };
    stage.hud.power(power);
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
    this.keyed = null;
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
    stage.hud.strike(spot, this.aim.power, () => this.reaim());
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
      // The mouse previews a spot before it is pressed.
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
    const k = launchKick(this.aim, hit, setup.base(), setup.stats);
    stage.fx.dots.show(previewPath(p0, k.v, k.w, stage.ball.wind, setup.preview(), this.path));
    this.drawArrow();
  }

  private kick(): void {
    const { setup, aim, hit } = this;
    if (!setup) return;
    const { onKick } = setup;
    this.stop();
    onKick({ ...aim }, { ...hit });
  }

  // Keyboard ----------------------------------------------------------------------

  private pressKey(code: string): boolean {
    const a = actionOf(code);
    if (this.start || this.touch) return false;
    if (this.step === 'aim') {
      if (a === 'left' || a === 'right' || a === 'up' || a === 'down') {
        if (!this.keyed) {
          this.keyed = { power: KEY_POWER, side: 0, hold: 0 };
          this.engage();
        }
        return true;
      }
      if (a === 'ok') {
        // The first press only wakes the meter up.
        if (this.keyed) this.lockAim();
        else {
          this.keyed = { power: KEY_POWER, side: 0, hold: 0 };
          this.engage();
        }
        return true;
      }
      if (a === 'undo' && this.keyed) {
        this.dropPull();
        return true;
      }
      return false;
    }
    if (this.step !== 'strike') return false;
    if (a === 'ok') this.kick();
    else if (a === 'undo') this.reaim();
    else if (a !== 'left' && a !== 'right' && a !== 'up' && a !== 'down') return false;
    return true;
  }

  private reaim(): void {
    this.stage.audio.back();
    this.toAim();
  }

  /** Arrows move slowly at first and then faster, for fine and wide changes alike. */
  private walk(real: number): void {
    const { keys } = this.stage;
    const dx = keys.axis('left', 'right');
    const dy = keys.axis('down', 'up');
    this.held = dx || dy ? this.held + real : 0;
    if (!dx && !dy) return;
    const pace = 0.3 + 0.7 * clamp((this.held - 0.12) / 0.5);
    if (this.keyed) {
      this.keyed.side = clamp(this.keyed.side + dx * pace * 1.1 * real, -1, 1);
      this.keyed.power = clamp(this.keyed.power + dy * pace * 0.6 * real);
    } else if (this.step === 'strike') {
      this.engage();
      this.hit = within({ x: this.hit.x + dx * pace * 1.5 * real, y: this.hit.y + dy * pace * 1.5 * real });
    }
  }
  private held = 0;

  /** Keeps the marks glued to a ball that moves and to a window that resizes. */
  update(real: number): void {
    const { stage } = this;
    stage.strikeBall.update(real, this.hit);
    if (this.step === 'off') return;
    this.clock += real;
    this.walk(real);
    if (this.step === 'aim') {
      if (this.keyed) this.setAim(this.keyed.power, this.keyed.side);
      else if (this.start && this.pull) this.setAim(this.pull.power, this.pull.side);
      return;
    }
    stage.strikeBall.move(this.ballSpot());
    this.showStrike();
  }

  /** Kicks straight away. Used by the tests that play on their own. */
  force(aim: Aim, strike: Strike): void {
    this.aim = aim;
    this.hit = within(strike);
    this.kick();
  }
}

/** The boot cannot hit the very edge. */
function within(s: Strike): Strike {
  const d = Math.hypot(s.x, s.y);
  return d > STRIKE_REACH ? { x: (s.x / d) * STRIKE_REACH, y: (s.y / d) * STRIKE_REACH } : s;
}
