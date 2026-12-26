import type { App } from '../../app';
import { aimShot } from '../../camera/director';
import { button, h } from '../../ui/dom';
import { resultScreen } from '../../ui/screens/result';
import { BOOTS } from '../data/shop';
import { TEAMS, keeperKit, rivalKit } from '../data/teams';
import { heroLook } from '../menu';
import { DefendPlay, zoneOf } from '../plays/defend';
import { ShootPlay, type ShotResult } from '../plays/shoot';

const STEPS = ['Apuntá y cargá', 'Elegí el golpe', 'Atajá'] as const;
const PRIZE = 50;
/** Kicks and penalties at most: a lesson, not an exam. */
const TRIES = 2;

/** A free kick that asks for a bit of everything, and what works for it. */
const KICK = { x: 1.5, z: 19, power: [0.53, 0.63] as const, strike: { x: 0, y: -0.6 } };
/** Where the kicker shoots in the last step. */
const PENALTY = { x: -2.5, y: 0.5 };

class LessonBoard {
  readonly el: HTMLElement;
  private readonly items: HTMLElement[];

  constructor(onSkip: () => void) {
    this.items = STEPS.map((name, i) => h('li', h('b', i + 1), h('span', name)));
    this.el = h('div.board.lesson', h('ol', ...this.items), button('Saltar', { cls: 'paper skip', aria: 'Saltar el tutorial', onTap: onSkip }));
  }

  at(step: number): void {
    this.items.forEach((li, i) => {
      li.className = i < step ? 'ok' : i === step ? 'on' : '';
    });
  }
}

const advice = (r: ShotResult): string =>
  r.outcome === 'barrera' ? 'Pegale más abajo, así pasa por arriba' : r.outcome === 'atajada' ? 'Ya casi. Buscá un palo' : 'Frená en la marca verde y pegale en el punto';

/** Three steps with a real ball: aim and power, where to strike, and one save. */
export async function tutorialMode(app: App): Promise<void> {
  const { stage, save } = app;
  const hero = heroLook(save.data);
  const rival = rivalKit(hero.kit, TEAMS[2]!);
  const board = new LessonBoard(() => app.leave());
  const first = !save.data.seen.tutorial;
  let kick: ShootPlay | null = null;
  let keep: DefendPlay | null = null;
  try {
    await app.wipe(() => {
      app.setPlaying(true);
      stage.clearToys();
      stage.audio.ambience(0.3);
      kick = new ShootPlay(stage, {
        x: KICK.x,
        z: KICK.z,
        shooter: hero,
        keeperKit: keeperKit(rival, hero.kit),
        keeperLevel: 0,
        // A straight kick over the wall is a goal.
        lesson: true,
        stats: BOOTS.find((b) => b.id === save.data.equipped.boots)!.stats,
        wall: { count: 3, jump: 0, kit: rival },
        fans: [hero.kit.base, hero.kit.second],
      });
      kick.preview();
      stage.director.set(aimShot(stage.engine, () => ({ x: KICK.x, y: 0.15, z: KICK.z })), 0);
      stage.hud.top.replaceChildren(board.el);
      board.at(0);
    });
    const shot = kick as unknown as ShootPlay;
    shot.onStep = (step) => board.at(step === 'strike' ? 1 : 0);
    stage.hud.toast('Aprendé jugando', 'info', 'Tres pasos y a la cancha', 1.5);
    await stage.waitOrTap(1.5, 0.5);
    for (let i = 0; i < TRIES; i++) {
      board.at(0);
      const pending = shot.take();
      shot.showGuide({ power: KICK.power, strike: KICK.strike });
      const r = await pending;
      if (r.outcome === 'gol' || i === TRIES - 1) break;
      stage.hud.hint(advice(r));
      await stage.wait(1.3, true);
      stage.hud.hint(null);
    }

    await app.wipe(() => {
      shot.dispose();
      kick = null;
      keep = new DefendPlay(stage, {
        shooter: { ...hero, kit: rival, number: 9, gloves: null },
        keeperKit: keeperKit(hero.kit, rival),
        level: 0,
        mode: () => save.data.keeper,
        script: PENALTY,
        mark: true,
      });
      board.at(2);
    });
    const save1 = keep as unknown as DefendPlay;
    for (let i = 0; i < TRIES; i++) {
      const r = await save1.face('Cuando patee, tocá donde titila');
      if (r.outcome !== 'gol' || i === TRIES - 1) break;
      stage.hud.hint(r.zone === null ? 'Tocá el arco apenas sale la pelota' : r.zone === zoneOf(PENALTY.x, PENALTY.y) ? 'Bien ahí, pero un poco antes' : 'Tocá la parte que titila');
      await stage.wait(1.4, true);
      stage.hud.hint(null);
    }
    board.at(3);
    save.update((d) => {
      d.seen = { ...d.seen, tutorial: true, shoot: true, keep: true };
      if (first) d.coins += PRIZE;
    });
    await resultScreen(app, {
      tone: 'win',
      title: '¡A la cancha!',
      line: 'Ya sabés patear y atajar. En el menú, el signo de pregunta te muestra los controles cuando quieras.',
      earned: first ? PRIZE : undefined,
      actions: [{ label: 'Jugar', value: null }],
    });
  } finally {
    // Skipping counts too: nobody has to say no twice.
    save.update((d) => {
      d.seen.tutorial = true;
    });
    (kick as ShootPlay | null)?.dispose();
    (keep as DefendPlay | null)?.dispose();
  }
}
