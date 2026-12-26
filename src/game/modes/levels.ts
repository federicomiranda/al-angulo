import type { App } from '../../app';
import { aimShot } from '../../camera/director';
import { LevelBoard } from '../../ui/widgets';
import { checklist, levelIntro, levelsScreen } from '../../ui/screens/levels';
import { resultScreen } from '../../ui/screens/result';
import { LEVELS, amount, bestKick, bonusMet, bonusText, checksFor, scoreOf, spareText, starsOf } from '../data/levels';
import { BOOTS } from '../data/shop';
import { TEAMS, keeperKit, rivalKit } from '../data/teams';
import { heroLook } from '../menu';
import { ShootPlay } from '../plays/shoot';

type Next = 'retry' | 'next' | 'list';

export async function levelsMode(app: App): Promise<void> {
  let level: number | null = null;
  let intro = true;
  for (;;) {
    if (level === null) {
      app.toMenu('far');
      level = await levelsScreen(app);
      if (level === null) return;
    }
    const next = await playLevel(app, level, intro);
    intro = next !== 'retry';
    if (next === 'next') level = Math.min(level + 1, LEVELS.length - 1);
    else if (next === 'list') {
      level = null;
      await app.wipe(() => {
        app.stage.clearToys();
        app.homeStadium();
        app.toMenu('far', 0);
      });
    }
  }
}

async function playLevel(app: App, i: number, intro: boolean): Promise<Next> {
  const { stage, save } = app;
  const spec = LEVELS[i]!;
  const hero = heroLook(save.data);
  const boots = BOOTS.find((b) => b.id === save.data.equipped.boots)!;
  const rival = rivalKit(hero.kit, TEAMS[(i * 5 + 3) % TEAMS.length]!);
  const board = new LevelBoard(`Nivel ${i + 1}`, spec.goal.n, spec.goal.type === 'puntos' ? 'pts' : spec.goal.type, spec.kicks);
  let play!: ShootPlay;
  await app.wipe(() => {
    app.setPlaying(true);
    stage.clearToys();
    stage.setStadium(spec.stadium);
    stage.audio.ambience(0.3 + i * 0.02);
    play = new ShootPlay(stage, {
      x: spec.x,
      z: spec.z,
      shooter: hero,
      keeperKit: keeperKit(rival, hero.kit),
      keeperLevel: spec.keeper,
      stats: boots.stats,
      wall: spec.wall ? { ...spec.wall, kit: rival } : undefined,
      wind: spec.wind,
      rings: spec.rings,
      adjust: 1.5,
      fans: [hero.kit.base, hero.kit.second],
    });
    play.preview();
    stage.director.set(aimShot(stage.engine, () => ({ x: spec.x, y: 0.15, z: spec.z })), 0);
    stage.hud.top.replaceChildren(board.el);
  });

  try {
    if (intro && !(await levelIntro(app, i))) return 'list';
    let score = 0;
    let left = spec.kicks;
    let bonus = false;
    let guide = !save.data.seen.shoot;
    play.onOutcome = (r) => {
      left--;
      const add = scoreOf(spec, r);
      score += add;
      const extra = bonusMet(spec.bonus, r);
      if (r.outcome === 'gol' && !add) stage.hud.hint(`Lindo gol, pero acá suman ${amount(spec, 2).slice(2)}`);
      else if (extra && !bonus) stage.hud.hint('Estrella extra: cumpliste el desafío');
      bonus ||= extra;
      board.update(score, left, bonus);
      save.update((d) => {
        d.seen.shoot = true;
        if (r.outcome === 'gol') d.stats.goals++;
        if (r.corner) d.stats.corners++;
      });
    };
    while (left > 0 && score < spec.goal.n) {
      if (guide) void stage.wait(0.9, true).then(() => play.showGuide(), () => {});
      guide = false;
      if (score + bestKick(spec) * left < spec.goal.n) break; // Out of reach: no need to make them kick for nothing.
      if (left === 1) stage.hud.toast('Último tiro', 'info', '', 1.2, true);
      await play.take();
      stage.hud.hint(null);
    }

    const checks = checksFor(spec, score, left, bonus);
    const got = starsOf(checks);
    const before = save.data.levels[i]!;
    const gained = Math.max(0, got - before.stars) * 25 + (got ? 10 : 4);
    save.update((d) => {
      d.levels[i] = { stars: Math.max(before.stars, got), best: Math.max(before.best, score) };
      d.coins += gained;
    });
    stage.audio.whistle(2);
    const last = i === LEVELS.length - 1;
    return await resultScreen<Next>(app, {
      tone: got ? 'win' : 'lose',
      title: got ? (last ? '¡Los pasaste todos!' : '¡Nivel superado!') : 'Casi casi',
      line: got
        ? `${amount(spec, score)}${left ? `, y te ${left === 1 ? 'sobró 1 tiro' : `sobraron ${left} tiros`}` : ' con el último tiro'}.`
        : `${score ? `Te quedaste en ${amount(spec, score)}` : 'Esta vez no entró'}. ${spec.tip}`,
      stars: got,
      body: got ? [checklist([[checks.goal, 'Objetivo cumplido'], [checks.bonus, bonusText(spec)], [checks.spare, spareText(spec)]])] : [],
      earned: gained,
      actions: got
        ? [...(last ? [] : [{ label: 'Siguiente nivel', value: 'next' as const }]), { label: 'Repetir', value: 'retry' }, { label: 'Ver niveles', value: 'list', cls: 'link' }]
        : [
            { label: 'Otra vez', value: 'retry' },
            { label: 'Ver niveles', value: 'list', cls: 'link' },
          ],
    });
  } finally {
    play.dispose();
  }
}

