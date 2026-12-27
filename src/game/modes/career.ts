import type { App } from '../../app';
import { randomLook, type Look } from '../../actors/toy';
import { clamp, lerp, pick, range } from '../../core/math';
import type { ShotStats } from '../../input/kick';
import { h } from '../../ui/dom';
import { careerScreen, standings } from '../../ui/screens/career';
import { teamScreen } from '../../ui/screens/cup';
import { lockerScreen } from '../../ui/screens/locker';
import { resultScreen } from '../../ui/screens/result';
import { MatchBoard } from '../../ui/widgets';
import { DIVISIONS, ROUNDS, createCareer, divisionOf, filler, finishMatch, finishSeason, nextRival, planMatch, repBonus, type CareerState, type KeyPlay } from '../career';
import { mirrored, type PassPlan, type ShotPlan } from '../data/situations';
import { keeperKit, rivalKit, teamById, type Kit } from '../data/teams';
import { heroLook } from '../menu';
import { DefendPlay, keepHint } from '../plays/defend';
import type { Podium } from '../plays/podium';
import { PassPlay, type PassResult } from '../plays/pass';
import { ShootPlay, type ShootSetup, type ShotResult } from '../plays/shoot';
import { openPodium } from './cup';

/** The hero in the shirt of the career's national team. */
const careerHero = (app: App, c: CareerState): Look => heroLook({ ...app.save.data, team: c.team });

export async function careerMode(app: App): Promise<void> {
  const { save } = app;
  if (!save.data.career) {
    const team = await teamScreen(app, 'Tu selección', (n) => `Empezar con ${n}`);
    if (!team) return;
    save.update((d) => {
      d.team = team;
      d.career = createCareer(team, Math.floor(Math.random() * 1e9));
    });
  }
  for (;;) {
    const c = save.data.career!;
    app.toMenu('far');
    const go = await careerScreen(app, c);
    if (go === 'back') return;
    if (go === 'locker') {
      await lockerScreen(app);
      continue;
    }
    await playMatch(app, c);
    const podium = save.data.career!.round >= ROUNDS ? await closeSeason(app) : null;
    await app.wipe(() => {
      podium?.dispose();
      app.stage.clearToys();
      app.toMenu('far', 0);
    });
  }
}

/** Running commentary between key plays. */
class Ticker {
  readonly el = h('div.ticker', { role: 'log', 'aria-live': 'polite' });
  say(minute: number, text: string, cls = ''): void {
    this.el.prepend(h('p', { class: cls }, h('b', `${minute > 90 ? `90+${minute - 90}` : minute}′`), text));
    while (this.el.children.length > 4) this.el.lastElementChild!.remove();
  }
}

async function playMatch(app: App, c: CareerState): Promise<void> {
  const { stage, save } = app;
  const d = divisionOf(c);
  const rival = nextRival(c);
  const team = teamById(c.team);
  const hero = careerHero(app, c);
  const away = rivalKit(hero.kit, rival);
  const plan = planMatch(c);
  const fans = [hero.kit.base, hero.kit.second];
  const board = new MatchBoard({ short: team.short, kit: hero.kit }, { short: rival.short, kit: away });
  const ticker = new Ticker();
  let gf = 0;
  let ga = 0;
  let mine = 0;
  let minute = 0;
  const level = clamp(d.level + (rival.rating - 3) * 0.03, 0.05, 0.95);

  const crowdView = (): void => {
    stage.clearToys();
    app.menu.backdrop();
  };

  await app.wipe(() => {
    app.setPlaying(true);
    crowdView();
    stage.setFans([...fans, '#ffffff', away.base]);
    stage.hud.top.replaceChildren(board.el);
    board.update(0, 0, 0);
    stage.audio.ambience(0.45 + c.division * 0.12);
  });

  const unmountTicker = app.mount(ticker.el);
  try {
    stage.audio.whistle();
    ticker.say(0, `Arranca el partido contra ${rival.name}.`);

    const advance = async (to: number): Promise<void> => {
      ticker.el.hidden = false;
      while (minute < to) {
        minute++;
        board.update(gf, ga, minute);
        await stage.wait(minute > 90 ? 0.12 : 0.032, true);
        if (plan.rivalGoals.includes(minute)) {
          ga++;
          board.update(gf, ga, minute);
          ticker.say(minute, `Gol de ${rival.name}.`, 'bad');
          stage.audio.gasp();
          await stage.wait(0.9, true);
        } else if (plan.mateGoals.includes(minute)) {
          gf++;
          board.update(gf, ga, minute);
          ticker.say(minute, '¡Gol nuestro! La empujó el nueve.', 'good');
          stage.audio.roar(0.6);
          await stage.wait(0.9, true);
        } else if (minute === 45) {
          ticker.say(45, 'Final del primer tiempo.');
          stage.audio.whistle(2);
          await stage.wait(0.7, true);
        } else if (minute % 11 === 4) ticker.say(minute, filler());
      }
    };

    for (const play of plan.plays) {
      await advance(play.minute);
      const { situation } = play;
      const late = minute >= 90;
      ticker.say(minute, situation.name, 'key');
      stage.hud.toast(situation.name, 'info', situation.tip, 1.9);
      stage.audio.whistle();
      await stage.waitOrTap(1.9, 0.7);
      ticker.el.hidden = true;

      let goal = false;
      if (situation.play.kind === 'atajar') {
        const defend = await swap(app, () => new DefendPlay(stage, { shooter: randomLook(away, 9, { hero: true }), keeperKit: keeperKit(hero.kit, away), level, fans, reach: app.reach, mode: () => save.data.keeper }));
        try {
          defend.onOutcome = (r) => {
            const echo = app.saved(r);
            if (r.outcome !== 'gol') return echo;
            ga++;
            board.update(gf, ga, minute);
            const undo = (): void => {
              ga--;
              board.update(gf, ga, minute);
            };
            return { ...echo, undo };
          };
          const r = await defend.face(save.data.seen.keep ? null : keepHint(save.data.keeper));
          ticker.say(minute, r.outcome === 'gol' ? `Penal y gol de ${rival.name}.` : '¡No entró el penal de ellos!', r.outcome === 'gol' ? 'bad' : 'good');
        } finally {
          defend.dispose();
        }
      } else {
        goal = await attack(app, play, level, { hero, away, boots: app.stats, fans, onGoal: () => board.update(gf + 1, ga, minute) });
        if (goal) {
          gf++;
          mine++;
        }
        const cheer = late ? ['En la última. Se cae la cancha.', 'Agónico.'] : ['Imparable.', 'Qué definición.', 'A cobrar.'];
        ticker.say(minute, goal ? `¡Gol tuyo! ${pick(cheer)}` : 'Se fue la chance.', goal ? 'good' : '');
      }
      board.update(gf, ga, minute);
      await app.wipe(crowdView);
    }
    await advance(Math.max(95, minute + 1));
    stage.audio.whistle(3);
    ticker.say(minute, 'Final del partido.');
    await stage.wait(0.8, true);
  } finally {
    unmountTicker();
    stage.setFans(['#39b6ff', '#ffffff', '#ffd02e']);
  }

  const won = gf > ga;
  const draw = gf === ga;
  const earned = Math.round((d.win * (won ? 1 : draw ? 0.45 : 0.2) + mine * 8) * (1 + repBonus(c.rep)));
  const next = finishMatch(c, gf, ga);
  save.update((x) => {
    x.career = next;
    x.coins += earned;
  });
  if (won) stage.celebrateGoal(0.8, fans);
  await resultScreen(app, {
    tone: won ? 'win' : draw ? 'draw' : 'lose',
    title: won ? '¡Ganaste!' : draw ? 'Empate' : 'Derrota',
    line: `${team.name} ${gf}, ${rival.name} ${ga}.`,
    body: [standings(next)],
    earned,
    actions: [{ label: 'Seguir', value: null }],
  });
}

/** Clears the pitch behind the wipe and builds the cast of the next play. */
async function swap<T>(app: App, build: () => T): Promise<T> {
  let made!: T;
  await app.wipe(() => {
    app.stage.scenelet = null;
    app.stage.clearToys();
    made = build();
  });
  return made;
}

interface AttackCast {
  hero: Look;
  away: Kit;
  boots: ShotStats;
  fans: string[];
  onGoal: () => void;
}

/** Plays one attacking situation to the end. Resolves with true if it was a goal. */
export async function attack(app: App, key: KeyPlay, level: number, o: AttackCast): Promise<boolean> {
  const { play } = key.flip ? mirrored(key.situation) : key.situation;
  if (play.kind === 'tiro') return finish(app, o, (base) => shotSetup(play, base, level, o.away), level);
  if (play.kind === 'pase') return passMove(app, play, level, o);
  return false;
}

type Base = Pick<ShootSetup, 'shooter' | 'keeperKit' | 'keeperLevel' | 'stats' | 'fans'>;
const baseSetup = (o: AttackCast, level: number): Base => ({ shooter: o.hero, keeperKit: keeperKit(o.away, o.hero.kit), keeperLevel: level, stats: o.boots, fans: o.fans });

function shotSetup(plan: ShotPlan, base: Base, level: number, away: Kit): ShootSetup {
  const j = (v: number): number => range(-v, v);
  const { wall } = plan;
  return {
    ...base,
    x: plan.penalty ? 0 : plan.ball.x + j(1),
    z: plan.penalty ? 11 : plan.ball.z + j(0.8),
    penalty: plan.penalty,
    orbit: plan.orbit,
    rush: plan.rush ? plan.rush * lerp(0.9, 1.25, level) : undefined,
    timeLimit: plan.clock ? plan.clock - level * 1.4 : undefined,
    presser: plan.clock ? away : undefined,
    // The wall gets taller and longer with the stage of the career.
    wall: wall ? { ...wall, count: Math.min(5, wall.count + (level > 0.25 ? 1 : 0) + (level > 0.6 ? 1 : 0)), jump: wall.jump ? wall.jump + level * 0.34 : 0, lying: wall.jump > 0 && level > 0.55 && Math.random() < 0.4, kit: away } : undefined,
  };
}

/** Runs a shot, counting it for the save and the board. */
async function take(app: App, play: ShootPlay, onGoal: () => void, go: (p: ShootPlay) => Promise<ShotResult> = (p) => p.take()): Promise<ShotResult> {
  const { stage, save } = app;
  play.onOutcome = (r) => {
    if (r.outcome === 'gol') onGoal();
    return app.scored(r);
  };
  if (!save.data.seen.shoot) void stage.wait(0.9, true).then(() => play.showGuide(), () => {});
  try {
    return await go(play);
  } finally {
    play.dispose();
  }
}

const finish = async (app: App, o: AttackCast, setup: (base: Base) => ShootSetup, level: number): Promise<boolean> =>
  (await take(app, await swap(app, () => new ShootPlay(app.stage, setup(baseSetup(o, level)))), o.onGoal)).outcome === 'gol';

/** Share of the keeper's level that is left in open play. */
const OPEN_PLAY = 0.5;

/** A pass and its finish. Whatever goes wrong before a shot from the ground is rewound to the start of the move. */
async function passMove(app: App, plan: PassPlan, level: number, o: AttackCast): Promise<boolean> {
  for (;;) {
    const end = await runMove(app, plan, level, o);
    if (end !== 'rewound') return end === 'goal';
  }
}

async function runMove(app: App, plan: PassPlan, level: number, o: AttackCast): Promise<'goal' | 'lost' | 'rewound'> {
  const { stage, save } = app;
  // The keeper has just been pulled across by the pass: not as set as for a free kick.
  const base = { ...baseSetup(o, level), keeperLevel: level * OPEN_PLAY };
  const wall = plan.finish === 'pared';
  const friend = randomLook(o.hero.kit, wall ? 9 : 8, { hero: true });
  const pass = await swap(
    app,
    () => new PassPlay(stage, { plan, passer: wall ? o.hero : friend, mate: wall ? friend : o.hero, rivalKit: o.away, keeperKit: base.keeperKit, level, stats: o.boots, headerHint: save.data.seen.head ? undefined : 'Tocá un ángulo del arco justo cuando se cierra el aro' }),
  );
  let r: PassResult;
  try {
    r = await pass.play({ hint: plan.cue, teach: !save.data.seen.pass });
    save.update((d) => {
      d.seen.pass = true;
    });
  } catch (e) {
    pass.dispose();
    throw e;
  }
  if (!r.ok) {
    pass.dispose();
    return r.rewound ? 'rewound' : 'lost';
  }

  // Same pitch, same players, same ball: the finish picks up exactly where the pass ended.
  const kicker = r.reason === 'pared' ? pass.passer : pass.mate;
  const cast = { kicker, keeper: pass.keeper, ...pass.toys };
  pass.dispose([kicker, pass.keeper, ...cast.guards, ...cast.mates]);
  const at = { x: r.at.x, z: r.at.z };
  if (r.header) {
    const { header } = r;
    save.update((d) => {
      d.seen.head = true;
    });
    return endOf(await take(app, new ShootPlay(stage, { ...base, ...at }, cast), o.onGoal, (p) => p.takeHeader(header)));
  }
  const clock = r.reason === 'control' ? 4.8 - level * 1.5 : 3.8 - level * 1.1;
  const rush = r.reason === 'control' ? plan.rush : undefined;
  return endOf(await take(app, new ShootPlay(stage, { ...base, ...at, timeLimit: clock, rush }, cast), o.onGoal));
}

const endOf = (r: ShotResult): 'goal' | 'lost' | 'rewound' => (r.rewound ? 'rewound' : r.outcome === 'gol' ? 'goal' : 'lost');

async function closeSeason(app: App): Promise<Podium | null> {
  const { save, stage } = app;
  const before = save.data.career!;
  const end = finishSeason(before);
  const top = before.division === DIVISIONS.length - 1;
  const earned = end.champion ? 150 + before.division * 80 : end.promoted ? 90 + before.division * 50 : 20;
  save.update((d) => {
    d.career = end.career;
    d.coins += earned;
  });
  const podium = end.champion ? await openPodium(app, careerHero(app, before)) : null;
  if (end.promoted && !end.champion) stage.celebrateGoal(1, ['#ffd02e', '#ffffff']);
  await resultScreen(app, {
    tone: end.champion || end.promoted ? 'win' : 'draw',
    title: end.champion && top ? '¡Campeón del mundo!' : end.champion ? '¡Campeón!' : end.promoted ? '¡Avanzaste de etapa!' : `Terminaste ${end.place}.º`,
    line: end.promoted ? `La temporada que viene jugás la etapa ${DIVISIONS[end.career.division]!.name}.` : top ? 'Otra temporada para defender la camiseta.' : 'Los dos primeros avanzan. La próxima es tuya.',
    body: [standings(before)],
    earned,
    podium: end.champion,
    actions: [{ label: 'Nueva temporada', value: null }],
  });
  return podium;
}
