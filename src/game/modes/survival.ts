import type { App } from '../../app';
import { aimShot } from '../../camera/director';
import { survivalEnd } from '../../ui/screens/survival';
import { SurvivalBoard } from '../../ui/widgets';
import { TEAMS, keeperKit, rivalKit } from '../data/teams';
import { heroLook } from '../menu';
import { ShootPlay } from '../plays/shoot';
import { survivalStage } from '../survival';

/** "Muerte Súbita Infinita": score and go on, miss and it is over. */
export async function survivalMode(app: App): Promise<void> {
  while ((await run(app)) === 'again');
}

async function run(app: App): Promise<'again' | 'menu'> {
  const { stage, save } = app;
  const seed = Math.floor(Math.random() * 1e6);
  const hero = heroLook(save.data);
  const record = save.data.survival.best;
  const board = new SurvivalBoard(record);
  let goals = 0;
  let coins = 0;
  for (;;) {
    const spec = survivalStage(goals, seed);
    const rival = rivalKit(hero.kit, TEAMS[(seed + goals * 5) % TEAMS.length]!);
    let play!: ShootPlay;
    await app.wipe(() => {
      if (goals === 0) {
        app.setPlaying(true);
        app.homeStadium();
        stage.hud.top.replaceChildren(board.el);
        board.update(0);
      }
      stage.clearToys();
      stage.audio.ambience(Math.min(1.1, 0.4 + goals * 0.05));
      play = new ShootPlay(stage, {
        ...spec,
        shooter: hero,
        keeperKit: keeperKit(rival, hero.kit),
        keeperLevel: spec.keeper,
        stats: app.stats,
        wall: spec.wall ? { ...spec.wall, kit: rival } : undefined,
        orbit: true,
        quick: true,
        fans: [hero.kit.base, hero.kit.second],
      });
      play.preview();
      stage.director.set(aimShot(stage.engine, () => ({ x: spec.x, y: 0.15, z: spec.z })), 0);
    });
    try {
      if (goals === 0) stage.hud.toast('Muerte súbita', 'info', 'El que erra, se va', 1.3, 'mid');
      else if (goals === record && record > 0) stage.hud.toast('Este es para el récord', 'info', '', 1.3, 'mid');
      if (!save.data.seen.shoot) void stage.wait(0.9, true).then(() => play.showGuide(), () => {});
      else if (!save.data.seen.orbit) app.teachOrbit();
      play.onOutcome = (r) => {
        const echo = app.scored(r);
        if (r.outcome !== 'gol') return { ...echo, next: 'over' };
        goals++;
        coins += echo.coins ?? 0;
        board.update(goals);
        // Written goal by goal: closing the page does not lose a record.
        save.update((d) => {
          d.survival.best = Math.max(d.survival.best, goals);
        });
        return echo;
      };
      const { outcome, miss } = await play.take();
      if (outcome === 'gol') continue;
      stage.audio.whistle(1);
      return await survivalEnd(app, { goals, record, coins, miss });
    } finally {
      play.dispose();
    }
  }
}
