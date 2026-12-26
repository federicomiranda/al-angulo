import { ConeGeometry, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { KICK_CONTACT } from '../../actors/pose';
import { Toy, randomLook, type Look } from '../../actors/toy';
import { passShot } from '../../camera/director';
import { clamp, copy3, damp, lerp, range, v3, type V3 } from '../../core/math';
import { readSwipe, type SwipePoint } from '../../input/curve';
import { BALL_R, MAX_SIDE_SPIN } from '../../physics/constants';
import { solvePass } from '../../physics/solver';
import type { Kit } from '../data/teams';
import type { Scenelet, Stage } from '../stage';

export interface PassSetup {
  passer: Look;
  mate: Look;
  rivalKit: Kit;
  keeperKit: Kit;
  /** 0..1: how many defenders and how fast they close the lane. */
  level: number;
}

export interface PassResult {
  ok: boolean;
  reason: 'control' | 'cortado' | 'largo' | 'offside';
  at: { x: number; z: number };
}

interface Marker {
  toy: Toy;
  home: { x: number; z: number };
  /** Where the pass caught this defender. */
  stand: { x: number; z: number };
  speed: number;
  wake: number;
}

/** Through ball: bend it between the defenders into the runner's path. */
export class PassPlay implements Scenelet {
  readonly mate: Toy;
  /** Waits on the line, and stays there for the finish. */
  readonly keeper: Toy;
  private readonly passer: Toy;
  private readonly rivals: Marker[] = [];
  private readonly marks = new Group();
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly arrows: Mesh<ConeGeometry, MeshBasicMaterial>[] = [];
  private readonly from: V3;
  private readonly runStart: { x: number; z: number };
  private readonly runEnd: { x: number; z: number };
  private phase: 'intro' | 'aim' | 'kick' | 'roll' | 'after' = 'intro';
  private t = 0;
  private mateSpeed = 0;
  private dragging = false;
  private plan: { v: V3; w: V3 } | null = null;
  private rollTime = 0;
  /** Where the runner was when the pass left. */
  private kickZ = 0;
  private dribble: { x: number; z: number } | null = null;
  private finish: ((r: PassResult) => void) | null = null;
  private readonly runTime: number;
  /** How far a defender steps out to cut the pass, in metres. */
  private readonly reach: number;

  constructor(
    private readonly stage: Stage,
    setup: PassSetup,
  ) {
    const side = Math.random() < 0.5 ? -1 : 1;
    // An upright phone sees a narrower strip of pitch: the play shrinks with it.
    const w = stage.engine.portrait ? 0.62 : 1;
    this.from = v3(-side * range(1.5, 4) * w, BALL_R, range(31, 33));
    this.runStart = { x: side * range(4.7, 6.8) * w, z: range(24, 25.5) };
    this.runEnd = { x: side * range(2.4, 4.4) * w, z: range(11.5, 13) };
    this.runTime = lerp(4.4, 3.4, setup.level);
    this.reach = lerp(0.75, 1.25, setup.level) * lerp(1, w, 0.8);
    this.passer = stage.addToy(new Toy(setup.passer, 0));
    this.mate = stage.addToy(new Toy(setup.mate, 2));
    this.keeper = stage.addToy(new Toy(randomLook(setup.keeperKit, 1, { gloves: '#ffffff', hero: true }), 1));
    this.keeper.place(0, 0.7, 0);
    this.keeper.play('keeperReady').snap();

    const count = setup.level < 0.3 ? 2 : setup.level < 0.7 ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const toy = stage.addToy(new Toy(randomLook(setup.rivalKit, 2 + i), 20 + i));
      const home = { x: (lerp(-6.5, 6.5, i / (count - 1)) + range(-0.7, 0.7)) * w, z: range(20.5, 22.8) };
      // Nobody stands exactly on the runner's first steps.
      if (Math.abs(home.x - this.runStart.x) < 1.6 * w) home.x -= side * 2.1 * w;
      this.rivals.push({ toy, home, stand: home, speed: lerp(2.7, 4.3, setup.level), wake: range(0.22, 0.42) });
    }

    this.ring = new Mesh(new RingGeometry(0.5, 0.66, 36), new MeshBasicMaterial({ color: '#ffd02e', transparent: true, opacity: 0.95, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.marks.add(this.ring);
    const dx = this.runEnd.x - this.runStart.x;
    const dz = this.runEnd.z - this.runStart.z;
    const yaw = Math.atan2(dx, dz);
    for (let i = 1; i <= 6; i++) {
      const a = new Mesh(new ConeGeometry(0.24, 0.6, 3), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }));
      a.rotation.set(Math.PI / 2, 0, 0);
      a.scale.z = 0.08;
      const holder = new Group();
      holder.rotation.y = yaw;
      holder.position.set(this.runStart.x + (dx * i) / 6.4, 0.06, this.runStart.z + (dz * i) / 6.4);
      holder.add(a);
      this.arrows.push(a);
      this.marks.add(holder);
    }
    stage.engine.scene.add(this.marks);
  }

  async play(hint: string): Promise<PassResult> {
    const { stage } = this;
    stage.resetTime();
    stage.calm();
    stage.resetBall(this.from.x, this.from.z);
    const yaw = Math.atan2(this.runEnd.x - this.from.x, this.runEnd.z - this.from.z);
    this.passer.place(this.from.x - 0.55, this.from.z + 0.75, yaw);
    this.passer.play('idle').snap();
    this.mate.place(this.runStart.x, this.runStart.z, Math.atan2(this.runEnd.x - this.runStart.x, this.runEnd.z - this.runStart.z));
    this.mate.play('hop').snap();
    for (const r of this.rivals) {
      r.toy.place(r.home.x, r.home.z, Math.atan2(this.from.x - r.home.x, this.from.z - r.home.z));
      r.toy.play('hop', { at: Math.random() * 0.6 }).snap();
    }
    stage.pitch.focus(this.from.x * 0.7, this.from.z - 3);
    stage.engine.focusShadows(0, 21, 17);
    stage.goal.setNetOpacity(0.92);
    stage.stadium.behindGoal.visible = true;
    stage.scenelet = this;
    stage.onBall = null;
    stage.director.set(passShot(stage.engine, () => this.from), 0.8);
    stage.hud.hint(hint);
    stage.hud.toast('¡METELA!', 'info', 'Al claro, delante de tu compañero', 1);

    const result = new Promise<PassResult>((resolve) => {
      this.finish = resolve;
    });
    const guard = stage.untilCancelled();
    try {
      await stage.wait(1.15, true);
      this.phase = 'aim';
      this.t = 0;
      this.mate.play('run');
      stage.input.use({
        start: (x, y) => this.phase === 'aim' && this.grab(x, y),
        move: (p) => this.onDrag(p),
        end: (p) => this.onRelease(p),
        cancel: () => this.drop(),
      });
      const r = await Promise.race([result, guard.promise]);
      await this.epilogue(r);
      return r;
    } finally {
      guard.release();
      this.drop();
      stage.input.use(null);
      stage.scenelet = null;
      stage.hud.timer(null);
      stage.hud.hint(null);
    }
  }

  private grab(x: number, y: number): boolean {
    const b = this.stage.toScreen(this.from.x, BALL_R, this.from.z);
    const ok = Math.hypot(x - b.x, y - b.y) < Math.max(78, Math.min(this.stage.engine.width, this.stage.engine.height) * 0.19);
    if (ok) this.dragging = true;
    return ok;
  }

  private drop(): void {
    this.dragging = false;
    this.stage.hud.swipe(null);
    this.stage.hud.power(null);
    this.stage.fx.dots.hide();
  }

  private compute(path: readonly SwipePoint[]): { v: V3; w: V3; power: number } | null {
    const { stage } = this;
    const a = stage.toScreen(this.from.x, BALL_R, this.from.z);
    const b = stage.toScreen(this.runEnd.x, BALL_R, this.runEnd.z);
    const f = readSwipe(path, Math.max(90, Math.hypot(a.x - b.x, a.y - b.y)));
    if (!f.valid) return null;
    const g = stage.pickGround(f.end.x, f.end.y);
    if (!g || g.z > this.from.z - 1) return null;
    const target = v3(clamp(g.x, -24, 24), BALL_R, Math.max(2, g.z));
    const pass = solvePass(this.from, target, lerp(2.6, 9.5, f.power), f.curl * MAX_SIDE_SPIN * 0.6);
    return { v: pass.v, w: pass.w, power: f.power };
  }

  private onDrag(path: readonly SwipePoint[]): void {
    if (this.phase !== 'aim') return;
    const { hud, fx } = this.stage;
    hud.hint(null);
    hud.swipe(path);
    const plan = this.compute(path);
    hud.power(plan?.power ?? 0);
    if (!plan) {
      fx.dots.hide();
      return;
    }
    // Same promise as with shots: only the start of the roll is shown.
    const pts: V3[] = [];
    const s = Math.hypot(plan.v.x, plan.v.z);
    for (let i = 0; i < 40; i++) {
      const d = i * 0.42;
      pts.push(v3(this.from.x + (plan.v.x / s) * d, 0.12, this.from.z + (plan.v.z / s) * d));
    }
    fx.dots.show(pts, 0.32);
  }

  private onRelease(path: readonly SwipePoint[]): void {
    const plan = this.phase === 'aim' ? this.compute(path) : null;
    this.drop();
    if (!plan) return;
    this.plan = plan;
    this.phase = 'kick';
    this.t = 0;
    this.stage.input.use(null);
    this.stage.hud.timer(null);
    this.passer.group.position.set(this.from.x - 0.27, 0, this.from.z + 0.2);
    this.passer.group.rotation.y = Math.atan2(plan.v.x, plan.v.z);
    this.passer.play('kick', { stiffness: 34 });
  }

  update(dt: number, real: number): void {
    const { stage } = this;
    const { ball } = stage;
    if (this.dragging && this.phase === 'aim') stage.slow(0.3, 0.12);
    this.t += dt;
    const mp = this.mate.group.position;
    this.ring.position.set(mp.x, 0.05, mp.z);
    const beat = performance.now() / 1000;
    this.arrows.forEach((a, i) => {
      a.material.opacity = this.phase === 'roll' ? Math.max(0, a.material.opacity - real * 3) : 0.35 + 0.55 * Math.max(0, Math.sin(beat * 5 - i * 0.8));
    });

    if (this.phase === 'aim' || this.phase === 'kick') {
      this.runAlong(dt);
      if (this.phase === 'aim') {
        const left = 1 - this.progress();
        stage.hud.timer(left);
        // The runner stops a few centimetres short of the mark.
        if (left <= 0.02) this.settle({ ok: false, reason: 'offside', at: { x: mp.x, z: mp.z } });
      }
      for (const r of this.rivals) this.jockey(r, dt);
    }
    if (this.phase === 'kick' && this.t >= KICK_CONTACT && this.plan) {
      ball.launch(this.plan.v, this.plan.w);
      stage.audio.pass();
      stage.fx.trail.start(0.5);
      stage.director.set(passShot(stage.engine, () => ({ x: lerp(ball.p.x, mp.x, 0.4), y: 0, z: Math.max(17, lerp(ball.p.z, mp.z, 0.4) + 3) })), 0.5);
      this.phase = 'roll';
      this.rollTime = 0;
      this.kickZ = mp.z;
    }
    if (this.phase === 'roll') this.updateRoll(dt);
    if (this.dribble) this.carry(dt);
  }

  /** A couple of touches towards goal, so the finish starts in motion. */
  private carry(dt: number): void {
    const { ball } = this.stage;
    const g = this.mate.group;
    this.move(this.mate, this.dribble!, 5.4, dt);
    const yaw = g.rotation.y;
    const push = 0.55 + Math.abs(Math.sin(this.t * 7)) * 0.3;
    const x = g.position.x + Math.sin(yaw) * push;
    const z = g.position.z + Math.cos(yaw) * push;
    ball.w.x = (z - ball.p.z) / Math.max(dt, 1e-3) / BALL_R;
    ball.w.z = -(x - ball.p.x) / Math.max(dt, 1e-3) / BALL_R;
    ball.p.x = damp(ball.p.x, x, 14, dt);
    ball.p.z = damp(ball.p.z, z, 14, dt);
    ball.p.y = BALL_R;
    copy3(ball.prev, ball.p);
    this.stage.spinBall(dt);
    for (const r of this.rivals) this.move(r.toy, { x: g.position.x + r.home.x * 0.25, z: g.position.z + 2.2 }, r.speed * 0.7, dt);
  }

  private progress(): number {
    const p = this.mate.group.position;
    return clamp((this.runStart.z - p.z) / (this.runStart.z - this.runEnd.z));
  }

  private runAlong(dt: number): void {
    const len = Math.hypot(this.runEnd.x - this.runStart.x, this.runEnd.z - this.runStart.z);
    this.mateSpeed = damp(this.mateSpeed, len / this.runTime, 5, dt);
    this.move(this.mate, this.runEnd, this.mateSpeed, dt);
  }

  private jockey(r: Marker, dt: number): void {
    const p = r.toy.group.position;
    // Drops back slowly, always looking at the ball.
    p.z = Math.max(r.home.z - 3, p.z - 0.45 * dt);
    p.x += Math.sin(this.t * 2 + r.home.x) * 0.25 * dt;
  }

  private move(toy: Toy, to: { x: number; z: number }, speed: number, dt: number): number {
    const p = toy.group.position;
    const dx = to.x - p.x;
    const dz = to.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return d;
    const step = Math.min(d, speed * dt);
    p.x += (dx / d) * step;
    p.z += (dz / d) * step;
    const want = Math.atan2(dx, dz);
    let diff = want - toy.group.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    toy.group.rotation.y += diff * Math.min(1, 10 * dt);
    return d;
  }

  /**
   * First point of the ball's path a runner can reach in time. With `beyond`
   * the runner waits for a point past that line, unless the ball dies first.
   */
  private meet(p: { x: number; z: number }, speed: number, beyond = Infinity): { x: number; z: number; t: number } {
    const { ball } = this.stage;
    let x = ball.p.x;
    let z = ball.p.z;
    let vx = ball.v.x;
    let vz = ball.v.z;
    const h = 0.05;
    for (let t = 0; t < 3; t += h) {
      const s = Math.hypot(vx, vz) || 1;
      if ((z < beyond || s < 2) && Math.hypot(x - p.x, z - p.z) <= speed * t + 0.35) return { x, z, t };
      const k = Math.max(0, 1 - ((1.35 + 0.0125 * s * s) * h) / s);
      vx *= k;
      vz *= k;
      x += vx * h;
      z += vz * h;
    }
    return { x, z, t: 3 };
  }

  private updateRoll(dt: number): void {
    const { stage, mate } = this;
    const { ball } = stage;
    this.rollTime += dt;
    const mp = mate.group.position;
    const sprint = 6.6;
    // Runs onto the ball: collects it ahead of where the pass found him.
    const target = this.meet(mp, sprint, this.kickZ - 3);
    const need = Math.hypot(target.x - mp.x, target.z - mp.z) / Math.max(0.15, target.t);
    this.mateSpeed = damp(this.mateSpeed, clamp(need * 1.04, 3.2, sprint), 5, dt);
    this.move(mate, target, this.mateSpeed, dt);
    const near = Math.hypot(ball.p.x - mp.x, ball.p.z - mp.z);
    if (near < 0.62) {
      const at = finishSpot(mp);
      this.dribble = at;
      this.settle({ ok: true, reason: 'control', at });
      return;
    }
    for (const r of this.rivals) {
      if (this.rollTime < r.wake) {
        r.stand = { x: r.toy.group.position.x, z: r.toy.group.position.z };
        continue;
      }
      const rp = r.toy.group.position;
      const m = this.meet(rp, r.speed);
      // Only steps in for balls that pass close: the gaps are there to be used.
      const reach = Math.hypot(m.x - r.stand.x, m.z - r.stand.z);
      const beaten = ball.p.z < rp.z - 0.6;
      if (!beaten && reach < this.reach && m.t < 0.9) {
        r.toy.play('run');
        this.move(r.toy, m, r.speed, dt);
      } else if (beaten) {
        r.toy.play('run');
        this.move(r.toy, { x: mp.x, z: mp.z + 1.4 }, r.speed * 0.8, dt);
      }
      if (Math.hypot(ball.p.x - rp.x, ball.p.z - rp.z) < 0.5) {
        r.toy.play('slide');
        this.settle({ ok: false, reason: 'cortado', at: { x: rp.x, z: rp.z } });
        return;
      }
    }
    const lost = ball.p.z < 3.5 || Math.abs(ball.p.x) > 22 || this.rollTime > 5 || (ball.speed() < 0.6 && near > 3);
    if (lost) this.settle({ ok: false, reason: 'largo', at: { x: ball.p.x, z: ball.p.z } });
  }

  private settle(r: PassResult): void {
    if (this.phase === 'after') return;
    this.phase = 'after';
    this.finish?.(r);
  }

  private async epilogue(r: PassResult): Promise<void> {
    const { stage } = this;
    const { hud, audio, ball } = stage;
    stage.fx.trail.stop();
    if (r.ok) {
      ball.active = false;
      audio.pass();
      hud.toast('¡QUÉ PASE!', 'goal', 'Ahora definí', 1);
      stage.slow(0.55, 0.35);
      this.mate.play('run');
      await stage.wait(0.75, true);
      this.dribble = null;
      return;
    }
    this.mate.mood = 'sad';
    this.mate.play('slump');
    if (r.reason === 'offside') {
      audio.whistle();
      hud.toast('¡OFFSIDE!', 'miss', 'Hay que largarla antes');
    } else if (r.reason === 'cortado') {
      ball.active = false;
      audio.body();
      hud.toast('¡LA CORTARON!', 'miss', 'Buscá el hueco o dale comba');
    } else hud.toast('¡MUY LARGA!', 'miss', 'Un poco menos de fuerza');
    audio.gasp();
    await stage.waitOrTap(1.6, 0.6);
  }

  /** `keepCast` leaves the runner and the keeper on the pitch for the finish. */
  dispose(keepCast = false): void {
    this.marks.removeFromParent();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    for (const a of this.arrows) {
      a.geometry.dispose();
      a.material.dispose();
    }
    this.stage.removeToy(this.passer);
    if (!keepCast) {
      this.stage.removeToy(this.mate);
      this.stage.removeToy(this.keeper);
    }
    for (const r of this.rivals) this.stage.removeToy(r.toy);
  }
}

/** Where the runner sets the ball up: a few touches on, inside shooting range. */
function finishSpot(p: { x: number; z: number }): { x: number; z: number } {
  const z = clamp(p.z - 2.4, 9.5, 19);
  // Wide receptions drift inside, where there is an angle to shoot.
  const x = clamp(p.x * (z / Math.max(p.z, 1)), -8.5, 8.5);
  return { x, z };
}
