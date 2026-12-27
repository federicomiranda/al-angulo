import type { App } from '../../app';
import { aimShot } from '../../camera/director';
import { dailyEnd, dailyScreen } from '../../ui/screens/daily';
import { DailyBoard } from '../../ui/widgets';
import { MEDAL_PRIZES, NEED_TEXT, TRIES, attempt, dayOf, fulfils, goalOf, isOver, today, type DailyState } from '../daily';
import type { HistoricGoal } from '../data/goals';
import { keeperKit } from '../data/teams';
import { heroLook } from '../menu';
import { ShootPlay, UNDO_NOTE } from '../plays/shoot';

/** "Desafío del Día": a goal from history, three tries and a medal. */
export async function dailyMode(app: App): Promise<void> {
  for (;;) {
    const day = dayOf(new Date());
    app.toMenu('far');
    const go = await dailyScreen(app, goalOf(day), today(app.save.data.daily, day), day);
    if (go === 'back') return;
    await playGoal(app, day, go === 'practice');
    await app.wipe(() => {
      app.stage.clearToys();
      app.homeStadium();
      app.toMenu('far', 0);
    });
  }
}

/** Builds the scene of a historic goal: the ball, the wall and the shirts of that day. */
export function historicPlay(app: App, g: HistoricGoal): ShootPlay {
  const { stage, save } = app;
  return new ShootPlay(stage, {
    x: g.x,
    z: g.z,
    penalty: g.kind === 'penal',
    // The player's own face, in the shirt of the goal.
    shooter: { ...heroLook(save.data), kit: g.kit, number: g.number },
    keeperKit: keeperKit(g.rival, g.kit),
    keeperLevel: g.keeper,
    keeperOut: g.keeperOut,
    stats: app.stats,
    wall: g.wall ? { ...g.wall, kit: g.rival } : undefined,
    wind: g.wind,
    orbit: g.kind !== 'penal',
    quick: true,
    fans: [g.kit.base, g.kit.second],
  });
}

async function playGoal(app: App, day: number, practice: boolean): Promise<void> {
  const { stage, save } = app;
  const g = goalOf(day);
  const board = new DailyBoard(g, practice);
  let play!: ShootPlay;
  await app.wipe(() => {
    app.setPlaying(true);
    stage.clearToys();
    stage.setStadium(g.stadium);
    stage.setFans([g.kit.base, g.kit.second, '#ffffff', g.rival.base]);
    stage.audio.ambience(0.75);
    play = historicPlay(app, g);
    play.preview();
    stage.director.set(aimShot(stage.engine, () => ({ x: g.x, y: 0.15, z: g.z })), 0);
    stage.hud.top.replaceChildren(board.el);
  });
  const now = (): DailyState => today(save.data.daily, day);
  let first = true;
  try {
    for (;;) {
      board.update(practice ? [] : now().tries);
      if (first) stage.hud.toast(g.title, 'info', g.need === 'gol' ? (practice ? 'Sin apuro, es práctica' : 'Tenés tres intentos') : NEED_TEXT[g.need], 1.5, 'mid');
      if (!save.data.seen.shoot) void stage.wait(0.9, true).then(() => play.showGuide(), () => {});
      else if (!save.data.seen.orbit && g.kind !== 'penal') app.teachOrbit();
      else if (first) stage.hud.hint(g.tip);
      first = false;
      let good = false;
      let goal = false;
      let note = '';
      play.onOutcome = (r) => {
        goal = r.outcome === 'gol';
        good = fulfils(g.need, { goal, curl: r.curl, feats: r.feats });
        const echo = app.scored(r);
        if (goal && !good) stage.hud.hint(`Gol, pero no así. ${NEED_TEXT[g.need]}`);
        // Nothing is at stake here: going again is free.
        if (practice) return goal ? echo : { ...echo, undo: undefined, next: 'retry', note: 'Practicando' };
        const before = now();
        const next = attempt(before, good, r.feats);
        save.update((d) => {
          d.daily = next;
          if (next.medal) d.coins += MEDAL_PRIZES[next.medal];
        });
        board.update(next.tries);
        const left = TRIES - next.tries.length;
        note = left === 1 ? 'Te queda un intento' : `Te quedan ${left} intentos`;
        const undo = (): void => {
          echo.undo?.();
          save.update((d) => {
            d.daily = before;
          });
          board.update(before.tries);
        };
        return { ...echo, undo, next: isOver(next) ? 'over' : 'retry', note };
      };
      await play.take();
      stage.hud.hint(null);
      if (practice) {
        if (!good) continue;
        const what = await stage.again({ label: 'Otra vez', note: 'Practicando', other: 'Volver' });
        if (what === 'other') return;
        play.rush();
        continue;
      }
      // It went in, but not the way it was asked for: that is a try gone as well.
      if (goal && !good && stage.canRewind) {
        const over = isOver(now());
        stage.hud.hint(`Gol, pero no así. ${NEED_TEXT[g.need]}`);
        const what = await stage.again({ label: over ? 'Seguir' : 'Reintentar', note: over ? undefined : note, offer: over, rewind: UNDO_NOTE });
        stage.hud.hint(null);
        if (what === 'rewind') await play.rewind();
        else play.rush();
      }
      if (!isOver(now())) continue;
      const go = await dailyEnd(app, g, now(), day);
      if (go === 'back') return;
      // Without a medal, the goal stays there to be learnt.
      practice = true;
      board.practice();
    }
  } finally {
    play.dispose();
    stage.setFans(['#39b6ff', '#ffffff', '#ffd02e']);
  }
}
