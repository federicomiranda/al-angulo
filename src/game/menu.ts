import { TAU, clamp, damp, lerp, v3 } from '../core/math';
import { BOOTS, lockerKit } from './data/shop';
import { Toy, type Look } from '../actors/toy';
import { BALL_R } from '../physics/constants';
import type { CameraShot } from '../camera/director';
import type { SaveData } from './save';
import type { Scenelet, Stage } from './stage';

/** The player's own character, dressed with whatever is equipped. */
export function heroLook(d: SaveData, over: Partial<Look> = {}): Look {
  const kit = lockerKit(d.equipped.kit, d.team);
  const boots = (BOOTS.find((b) => b.id === d.equipped.boots) ?? BOOTS[0]!).color;
  return { kit, number: 10, skin: '#e9b48c', hair: '#3a251b', style: 'jopo', beard: null, headband: null, boots, gloves: null, hero: true, ...over };
}

const SPOT = { x: 0, z: 14 };

/** Keepy-uppies in the middle of the box while the player browses. */
export class MenuScene implements Scenelet {
  private toy: Toy;
  private key = '';
  private t = 0;
  private close = 0;
  private closeTo = 0;
  private turn = 0;

  constructor(private readonly stage: Stage) {
    this.toy = stage.addToy(new Toy(heroLook(DEFAULT)));
    this.key = '';
  }

  enter(d: SaveData, mode: 'home' | 'shop' | 'far', blend = 0.9): void {
    const { stage } = this;
    stage.resetTime();
    stage.calm();
    this.dress(d);
    this.closeTo = mode === 'shop' ? 1 : 0;
    stage.resetBall(SPOT.x, SPOT.z + 0.5);
    stage.pitch.focus(0, 14);
    stage.pitch.setWind(0);
    stage.engine.focusShadows(0, 10, 13);
    stage.stadium.behindGoal.visible = true;
    stage.goal.setNetOpacity(0.92);
    stage.scenelet = this;
    stage.director.set(mode === 'far' ? this.wide : this.shot, blend);
  }

  dress(d: SaveData): void {
    const key = `${d.team}|${d.equipped.kit}|${d.equipped.boots}`;
    if (key === this.key && this.toy.group.parent) return;
    this.key = key;
    this.stage.removeToy(this.toy);
    this.toy = this.stage.addToy(new Toy(heroLook(d)));
    this.toy.place(SPOT.x, SPOT.z, 0);
    this.toy.play('juggle').snap();
  }

  leave(): void {
    this.stage.removeToy(this.toy);
    if (this.stage.scenelet === this) this.stage.scenelet = null;
  }

  private readonly shot: CameraShot = (out) => {
    const { engine } = this.stage;
    const p = engine.portrait;
    const wide = clamp((engine.aspect - 1.2) / 1);
    const sway = Math.sin(this.t * 0.25) * 0.28;
    const d = lerp(p ? 7.6 : 5.4, p ? 5.4 : 4.4, this.close);
    out.pos.set(SPOT.x + Math.sin(sway) * d, 1.55, SPOT.z + Math.cos(sway) * d);
    // The panel takes the bottom on phones and the left side on wide screens.
    const shift = p ? 0 : -lerp(1.15, 1.75, wide);
    out.look.set(SPOT.x + shift, p ? lerp(0.62, -0.05, this.close) : 1.0, SPOT.z);
    out.fov = p ? 46 : 42;
  };

  /** Empty pitch seen from afar: the backdrop for match commentary. */
  backdrop(): void {
    const { stage } = this;
    this.leave();
    stage.resetTime();
    stage.resetBall(0, 11);
    stage.stadium.behindGoal.visible = true;
    stage.goal.setNetOpacity(0.92);
    stage.pitch.focus(0, 14);
    stage.engine.focusShadows(0, 8, 13);
    stage.director.set(this.wide, 0);
  }

  private readonly wide: CameraShot = (out) => {
    const a = performance.now() * 0.00005 + 0.4;
    out.pos.set(Math.sin(a) * 9, 5.2, 27 + Math.cos(a) * 3);
    out.look.set(0, 2.4, 0);
    out.fov = this.stage.engine.portrait ? 56 : 42;
  };

  update(dt: number, real: number): void {
    this.t += real;
    this.close = damp(this.close, this.closeTo, 4, real);
    this.turn = damp(this.turn, this.closeTo * Math.sin(this.t * 0.6) * 0.7, 3, real);
    this.toy.group.rotation.y = this.turn;
    this.toy.gaze.y = -0.5;
    const { ball } = this.stage;
    const phase = (this.toy.phase * TAU) % TAU;
    // The right foot meets the ball at a quarter turn and the left at three.
    const half = ((phase + TAU - TAU / 4) % TAU) / TAU;
    const k = (half * 2) % 1;
    const fromRight = half < 0.5;
    const side = 0.13;
    const lx = lerp(fromRight ? -side : side, fromRight ? side : -side, k);
    const lz = 0.56;
    const c = Math.cos(this.turn);
    const s = Math.sin(this.turn);
    const p = v3(SPOT.x + lx * c + lz * s, 0.66 + 1.76 * k * (1 - k), SPOT.z - lx * s + lz * c);
    p.y = Math.max(BALL_R, p.y);
    Object.assign(ball.prev, p);
    Object.assign(ball.p, p);
    ball.w.x = fromRight ? -5 : -7;
    this.stage.spinBall(dt);
  }
}

const DEFAULT = { team: 'arg', equipped: { kit: 'debut', boots: 'lona', ball: 'clasica', stadium: 'sol' } } as SaveData;
