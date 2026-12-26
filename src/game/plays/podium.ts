import { Vector3 } from 'three';
import { Toy, randomLook, type Look } from '../../actors/toy';
import { clamp } from '../../core/math';
import { Trophy } from '../../world/trophy';
import type { Scenelet, Stage } from '../stage';

const SPOT = { x: 0, z: 10 };

/** Lap of honour: the hero lifts the cup among team-mates and confetti. */
export class Podium implements Scenelet {
  private readonly hero: Toy;
  private readonly mates: Toy[];
  private readonly cup = new Trophy();
  private readonly handL = new Vector3();
  private readonly handR = new Vector3();
  private readonly colors: string[];
  private t = 0;
  private burst = 0;

  constructor(
    private readonly stage: Stage,
    look: Look,
  ) {
    this.colors = [look.kit.base, look.kit.second, '#ffd02e', '#ffffff'];
    this.hero = stage.addToy(new Toy(look));
    this.hero.place(SPOT.x, SPOT.z, 0);
    this.hero.mood = 'open';
    this.hero.play('diveHigh').snap();
    const spots = [
      [-1.55, -0.55, 0.3],
      [1.55, -0.55, -0.3],
      [-2.9, -1.3, 0.45],
      [2.9, -1.3, -0.45],
    ] as const;
    this.mates = spots.map(([x, z, yaw], i) => {
      const t = stage.addToy(new Toy(randomLook(look.kit, [5, 8, 3, 11][i]!)));
      t.place(SPOT.x + x, SPOT.z + z, yaw);
      t.mood = 'open';
      t.play(i % 2 ? 'dance' : 'jumpFist', { at: i * 0.3 }).snap();
      return t;
    });
    stage.engine.scene.add(this.cup.group);
    stage.resetTime();
    stage.resetBall(1, SPOT.z + 0.9);
    stage.stadium.behindGoal.visible = true;
    stage.goal.setNetOpacity(0.92);
    stage.pitch.focus(SPOT.x, SPOT.z);
    stage.engine.focusShadows(SPOT.x, SPOT.z, 8);
    stage.scenelet = this;
    stage.stadium.excitement = 1;
    stage.director.set((out) => {
      const { portrait, aspect } = stage.engine;
      const a = Math.sin(this.t * 0.35) * 0.32;
      const d = portrait ? 6.6 : 5.6;
      out.pos.set(SPOT.x + Math.sin(a) * d, 1.25, SPOT.z + Math.cos(a) * d);
      // Leaves room for the card: below on phones, on the right on wide screens.
      const shift = portrait ? 0 : 0.7 + clamp((aspect - 1.2) / 1) * 0.55;
      out.look.set(SPOT.x + shift, portrait ? 0.35 : 1.25, SPOT.z);
      out.fov = portrait ? 50 : 42;
    }, 0);
  }

  update(dt: number, real: number): void {
    const { stage, hero } = this;
    this.t += real;
    hero.group.position.y = Math.abs(Math.sin(this.t * 4.2)) * 0.16;
    hero.handWorld('L', this.handL);
    hero.handWorld('R', this.handR);
    this.cup.group.position.addVectors(this.handL, this.handR).multiplyScalar(0.5);
    this.cup.group.position.y += 0.03;
    this.cup.group.rotation.set(0, Math.sin(this.t * 1.3) * 0.4, Math.sin(this.t * 2.1) * 0.06);
    this.burst -= dt;
    if (this.burst > 0) return;
    this.burst = 1.5;
    for (const s of [-1, 1]) stage.fx.particles.confetti({ x: s * 3.4, y: 0.4, z: SPOT.z - 1.5 }, { x: -s * 1.6, y: 9, z: 1 }, 45, this.colors);
  }

  dispose(): void {
    if (this.stage.scenelet === this) this.stage.scenelet = null;
    this.cup.dispose();
    this.stage.removeToy(this.hero);
    for (const m of this.mates) this.stage.removeToy(m);
    this.stage.calm();
  }
}
