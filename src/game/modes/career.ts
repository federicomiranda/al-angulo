import type { App } from '../../app';
import { randomLook } from '../../actors/toy';
import { clamp, pick, range } from '../../core/math';
import { h } from '../../ui/dom';
import { careerScreen, clubScreen, standings } from '../../ui/screens/career';
import { lockerScreen } from '../../ui/screens/locker';
import { resultScreen } from '../../ui/screens/result';
import { MatchBoard } from '../../ui/widgets';
import { DIVISIONS, ROUNDS, createCareer, divisionOf, filler, finishMatch, finishSeason, nextRival, planMatch, repBonus, type CareerState, type PlayType } from '../career';
import { BALLS, BOOTS, KITS, STADIUM_ITEMS } from '../data/shop';
import { keeperKit, rivalKit } from '../data/teams';
import { heroLook } from '../menu';
import { DefendPlay } from '../plays/defend';
import type { Podium } from '../plays/podium';
import { PassPlay } from '../plays/pass';
import { ShootPlay } from '../plays/shoot';
import { openPodium } from './cup';

const PLAY_TITLES: Record<PlayType, [string, string]> = {
  pase: ['Pase filtrado', 'Metela entre los centrales y definí.'],
  tirolibre: ['Tiro libre', 'La barrera está armada. Dale rosca.'],
  penal: ['¡Penal para vos!', 'Todo el estadio te mira.'],
  atajar: ['Penal en contra', 'Ahora te toca el arco.'],
};

export async function careerMode(app: App): Promise<void> {
  const { save } = app;
  if (!save.data.career) {
    const club = await clubScreen(app);
    if (!club) return;
    save.update((d) => {
      d.career = createCareer(club, Math.floor(Math.random() * 1e9));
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
  const hero = heroLook(save.data);
  const away = rivalKit(hero.kit, rival.kit);
  const plan = planMatch(c);
  const boots = BOOTS.find((b) => b.id === save.data.equipped.boots)!;
  const fans = [hero.kit.base, hero.kit.second];
  const board = new MatchBoard({ short: initials(c.club), kit: hero.kit }, { short: rival.short, kit: away });
  const ticker = new Ticker();
  let gf = 0;
  let ga = 0;
  let mine = 0;
  let minute = 0;
  const level = clamp(d.level + (rival.strength - 3) * 0.03, 0.05, 0.95);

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
      const [title, line] = PLAY_TITLES[play.type];
      const late = play.minute >= 89;
      ticker.say(minute, title, 'key');
      stage.hud.toast(late ? '¡LA ÚLTIMA!' : '¡JUGADA CLAVE!', 'info', `${title}. ${line}`, 1.7);
      stage.audio.whistle();
      await stage.waitOrTap(1.7, 0.7);
      ticker.el.hidden = true;

      let goal = false;
      if (play.type === 'atajar') {
        const defend = await swap(app, () => new DefendPlay(stage, { shooter: randomLook(away, 9, { hero: true }), keeperKit: keeperKit(hero.kit, away), level, fans }));
        try {
          defend.onOutcome = (r) => {
            if (r.outcome === 'gol') ga++;
            board.update(gf, ga, minute);
            save.update((x) => {
              x.seen.keep = true;
              if (r.outcome === 'atajada') x.stats.saves++;
            });
          };
          const r = await defend.face(save.data.seen.keep ? null : 'Tocá una zona o deslizá para volar. Mirale la cadera');
          ticker.say(minute, r.outcome === 'gol' ? `Penal y gol de ${rival.name}.` : '¡No entró el penal de ellos!', r.outcome === 'gol' ? 'bad' : 'good');
        } finally {
          defend.dispose();
        }
      } else {
        goal = await attack(app, play.type, level, { hero, away, boots: boots.stats, fans, onGoal: () => board.update(gf + 1, ga, minute) });
        if (goal) {
          gf++;
          mine++;
        }
        ticker.say(minute, goal ? `¡GOL TUYO! ${pick(['Imparable.', 'La colgaste.', 'Qué definición.'])}` : 'Se fue la chance.', goal ? 'good' : '');
      }
      board.update(gf, ga, minute);
      await app.wipe(crowdView);
    }
    await advance(Math.max(94, minute + 1));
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
    line: `${c.club} ${gf}, ${rival.name} ${ga}.`,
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
  hero: ReturnType<typeof heroLook>;
  away: ReturnType<typeof rivalKit>;
  boots: (typeof BOOTS)[number]['stats'];
  fans: string[];
  onGoal: () => void;
}

async function attack(app: App, type: Exclude<PlayType, 'atajar'>, level: number, o: AttackCast): Promise<boolean> {
  const { stage, save } = app;
  const base = { shooter: o.hero, keeperKit: keeperKit(o.away, o.hero.kit), keeperLevel: level, stats: o.boots, fans: o.fans };
  const run = async (play: ShootPlay): Promise<boolean> => {
    play.onOutcome = (r) => {
      if (r.outcome === 'gol') o.onGoal();
      save.update((d) => {
        d.seen.shoot = true;
        if (r.outcome === 'gol') d.stats.goals++;
        if (r.corner) d.stats.corners++;
      });
    };
    if (!save.data.seen.shoot) void stage.wait(0.9, true).then(() => play.showGuide(), () => {});
    try {
      return (await play.take()).outcome === 'gol';
    } finally {
      play.dispose();
    }
  };

  if (type === 'penal') return run(await swap(app, () => new ShootPlay(stage, { ...base, x: 0, z: 11, penalty: true })));
  if (type === 'tirolibre') {
    const x = range(-8, 8);
    const wall = { count: level < 0.3 ? 3 : level < 0.6 ? 4 : 5, jump: level < 0.2 ? 0 : 0.25 + level * 0.3, kit: o.away };
    return run(await swap(app, () => new ShootPlay(stage, { ...base, x, z: range(17.5, 20) + level * 3, wall, adjust: 1.2 })));
  }

  const pass = await swap(app, () => new PassPlay(stage, { passer: randomLook(o.hero.kit, 8, { hero: true }), mate: o.hero, rivalKit: o.away, keeperKit: base.keeperKit, level }));
  let kept = false;
  try {
    const r = await pass.play(save.data.seen.pass ? 'Deslizá el pase por delante del 10' : 'Deslizá desde la pelota al claro, por delante del 10. Con curva rodeás a los defensores');
    save.update((d) => {
      d.seen.pass = true;
    });
    if (!r.ok) return false;
    kept = true;
    pass.dispose(true);
    const play = new ShootPlay(
      stage,
      { ...base, x: r.at.x, z: r.at.z, timeLimit: 5.2 - level * 1.8 },
      { kicker: pass.mate, keeper: pass.keeper },
    );
    return await run(play);
  } finally {
    if (!kept) pass.dispose();
  }
}

async function closeSeason(app: App): Promise<Podium | null> {
  const { save, stage } = app;
  const before = save.data.career!;
  const best = before.best;
  const end = finishSeason(before);
  const top = before.division === DIVISIONS.length - 1;
  const earned = end.champion ? 150 + before.division * 80 : end.promoted ? 90 + before.division * 50 : 20;
  save.update((d) => {
    d.career = end.career;
    d.coins += earned;
  });
  const podium = end.champion ? await openPodium(app, heroLook(save.data)) : null;
  if (end.promoted && !end.champion) stage.celebrateGoal(1, ['#ffd02e', '#ffffff']);
  const unlocked = end.career.best > best ? [...KITS, ...BOOTS, ...BALLS, ...STADIUM_ITEMS].filter((x) => x.division === end.career.best).map((x) => x.name) : [];
  await resultScreen(app, {
    tone: end.champion || end.promoted ? 'win' : 'draw',
    title: end.champion && top ? '¡Campeón del continente!' : end.champion ? '¡Campeón y ascenso!' : end.promoted ? '¡Ascendiste!' : `Terminaste ${end.place}.º`,
    line: end.promoted ? `La temporada que viene jugás en ${DIVISIONS[end.career.division]!.name}.` : top ? 'Otra temporada para defender el escudo.' : 'Los dos primeros ascienden. La próxima es tuya.',
    body: [standings(before), unlocked.length ? h('p.unlocked', h('b', 'Nuevo en el vestuario: '), unlocked.join(', ')) : null],
    earned,
    podium: end.champion,
    actions: [{ label: 'Nueva temporada', value: null }],
  });
  return podium;
}

const initials = (name: string): string => {
  const words = name.split(/\s+/).filter(Boolean);
  const s = words.length > 1 ? words.map((w) => w[0]).join('') : name;
  return s.slice(0, 3).toUpperCase();
};
