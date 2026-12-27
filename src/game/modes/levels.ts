import type { App } from '../../app';
import { aimShot } from '../../camera/director';
import { LevelBoard } from '../../ui/widgets';
import { checklist, levelIntro, levelsScreen } from '../../ui/screens/levels';
import { resultScreen } from '../../ui/screens/result';
import { LEVELS, STAR_CLASS, STAR_PASS, STAR_SPARE, amount, bestKick, classText, isClassy, scoreOf, spareText, starCount, starRing, starsFor } from '../data/levels';
import { TEAMS, keeperKit, rivalKit } from '../data/teams';
import { heroLook } from '../menu';
import { ShootPlay } from '../plays/shoot';

type Next = 'retry' | 'next' | 'list';

/** Coins for each star that was not there before, and for passing again. */
const STAR_PRIZE = 25;
const PASS_PRIZE = 10;

export async function levelsMode(app: App): Promise<void> {
  let level: number | null = null;
  for (;;) {
    if (level === null) {
      app.toMenu('far');
      level = await levelsScreen(app);
      if (level === null) return;
    }
    const next = await playLevel(app, level);
    if (next === 'next') level = Math.min(level + 1, LEVELS.length - 1);
    else {
      level = null;
      await app.wipe(() => {
        app.stage.clearToys();
        app.homeStadium();
        app.toMenu('far', 0);
      });
    }
  }
}

/** Stays on the same pitch for as many goes as the player wants. */
async function playLevel(app: App, i: number): Promise<Exclude<Next, 'retry'>> {
  const { stage, save } = app;
  const spec = LEVELS[i]!;
  const hero = heroLook(save.data);
  const rival = rivalKit(hero.kit, TEAMS[(i * 5 + 3) % TEAMS.length]!);
  const star = starRing(i);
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
      stats: app.stats,
      wall: spec.wall ? { ...spec.wall, kit: rival } : undefined,
      wind: spec.wind,
      rings: [...(spec.rings ?? []), ...(star ? [star] : [])],
      orbit: true,
      quick: true,
      fans: [hero.kit.base, hero.kit.second],
    });
    play.preview();
    stage.director.set(aimShot(stage.engine, () => ({ x: spec.x, y: 0.15, z: spec.z })), 0);
    stage.hud.top.replaceChildren(board.el);
  });

  try {
    if (!(await levelIntro(app, i))) return 'list';
    for (;;) {
      const next = await tryLevel(app, i, play, board);
      if (next !== 'retry') return next;
    }
  } finally {
    play.dispose();
  }
}

/** One go at the level, with all its kicks. */
async function tryLevel(app: App, i: number, play: ShootPlay, board: LevelBoard): Promise<Next> {
  const { stage, save } = app;
  const spec = LEVELS[i]!;
  let score = 0;
  let left = spec.kicks;
  let classy = false;
  let guide = !save.data.seen.shoot;
  board.update(0, left, false);
  const over = (): boolean => left === 0 || score >= spec.goal.n || score + bestKick(spec) * left < spec.goal.n;

  play.onOutcome = (r) => {
    const before = { score, left, classy };
    left--;
    const add = scoreOf(spec, r);
    score += add;
    const star = isClassy(r) && !classy;
    classy ||= star;
    if (r.outcome === 'gol' && !add) stage.hud.hint(`Lindo gol, pero acá suman ${amount(spec, 2).slice(2)}`);
    else if (star) stage.hud.hint('Tercera estrella en el bolsillo');
    board.update(score, left, classy);
    const { undo, ...echo } = app.scored(r);
    const back = (): void => {
      undo?.();
      ({ score, left, classy } = before);
      board.update(score, left, classy);
    };
    if (r.outcome === 'gol') return { ...echo, undo: back };
    return { ...echo, undo: back, next: over() ? 'end' : 'retry', note: left === 1 ? 'Último tiro' : `Te quedan ${left} tiros` };
  };
  const kicks = async (): Promise<void> => {
    while (!over()) await kick();
  };
  const kick = async (): Promise<void> => {
    if (guide) void stage.wait(0.9, true).then(() => play.showGuide(), () => {});
    else if (!save.data.seen.orbit) app.teachOrbit();
    guide = false;
    if (left === 1 && spec.kicks > 1) stage.hud.toast('Último tiro', 'info', '', 1.1, 'mid');
    await play.take();
    stage.hud.hint(null);
  };

  await kicks();
  while (!starsFor(spec, score, left, classy)) {
    // No cards and no curtains: straight back to the ball.
    const { goal } = spec;
    stage.hud.hint(score ? `Te quedaste en ${amount(spec, score)} de ${goal.n}. ${spec.tip}` : spec.tip);
    const what = await stage.again({ label: 'Reintentar', note: `Nivel ${i + 1} desde cero`, other: 'Niveles', rewind: 'El último tiro no cuenta' });
    stage.hud.hint(null);
    stage.hud.hushAll();
    if (what === 'rewind') {
      await play.rewind();
      await kicks();
      continue;
    }
    play.rush();
    return what === 'again' ? 'retry' : 'list';
  }
  const got = starsFor(spec, score, left, classy);

  const before = save.data.levels[i]!;
  const mask = before.mask | got;
  const earned = (starCount(mask) - starCount(before.mask)) * STAR_PRIZE + PASS_PRIZE;
  save.update((d) => {
    d.levels[i] = { mask, best: Math.max(before.best, score) };
    d.coins += earned;
  });
  stage.audio.whistle(2);
  const last = i === LEVELS.length - 1;
  const row = (bit: number, text: string): [boolean | null, string] => [!!(mask & bit), text];
  const missing = 3 - starCount(mask);
  return resultScreen<Next>(app, {
    tone: 'win',
    title: last && !before.mask ? '¡Los pasaste todos!' : mask === 7 && before.mask !== 7 ? '¡Tres estrellas!' : '¡Nivel superado!',
    line: `${amount(spec, score)}${left ? `, y te ${left === 1 ? 'sobró 1 tiro' : `sobraron ${left} tiros`}` : ' con el último tiro'}.`,
    stars: starCount(mask),
    body: [checklist([row(STAR_PASS, 'Pasar el nivel'), row(STAR_SPARE, spareText(spec)), row(STAR_CLASS, classText(i))])],
    earned,
    actions: [
      ...(last ? [] : [{ label: 'Siguiente nivel', value: 'next' as const }]),
      { label: missing ? `Ir por ${missing === 1 ? 'la que falta' : `las ${missing} que faltan`}` : 'Repetir', value: 'retry' },
      { label: 'Ver niveles', value: 'list', cls: 'link' },
    ],
  });
}
