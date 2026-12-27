import type { App } from '../../app';
import { randomLook, type Look } from '../../actors/toy';
import { heroLook } from '../menu';
import { ShootoutBoard } from '../../ui/widgets';
import { bracketScreen, teamScreen } from '../../ui/screens/cup';
import { resultScreen } from '../../ui/screens/result';
import { CUP_PRIZES, ROUND_NAMES, createCup, cupLevel, finishRound, rivalOf, type CupState } from '../cup';
import { keeperKit, rivalKit, teamById } from '../data/teams';
import { DefendPlay, keepHint } from '../plays/defend';
import { Podium } from '../plays/podium';
import { ShootPlay } from '../plays/shoot';
import { Shootout } from '../shootout';

export async function cupMode(app: App): Promise<void> {
  const { save, stage } = app;
  for (;;) {
    let cup = save.data.cup;
    if (!cup) {
      const team = await teamScreen(app);
      if (!team) return;
      cup = createCup(team, Math.floor(Math.random() * 1e9));
      store(app, cup, team);
    }
    app.toMenu('far');
    const go = await bracketScreen(app, cup);
    if (go === 'back') return;
    if (go === 'new') {
      stage.audio.tap();
      store(app, null);
      continue;
    }
    const [mine, theirs] = await playShootout(app, cup);
    const won = mine > theirs;
    const round = cup.round;
    cup = finishRound(cup, mine, theirs);
    const champion = cup.status === 'champion';
    const prize = won ? CUP_PRIZES[round]! : 10;
    app.earn(prize);
    save.update((d) => {
      d.cup = cup;
      if (champion) d.cups++;
    });
    const podium = champion ? await openPodium(app, heroLook(save.data, { kit: teamById(cup.team).kit })) : null;
    await resultScreen(app, {
      tone: won ? 'win' : 'lose',
      title: champion ? '¡Dale campeón!' : won ? '¡Pasaste!' : 'Quedaste afuera',
      line: champion
        ? `${teamById(cup.team).name} levanta la copa. La final terminó ${mine} a ${theirs}.`
        : won
          ? `Ganaste ${mine} a ${theirs}. Ahora viene ${ROUND_NAMES[round + 1]!.toLowerCase()}.`
          : `Fue ${mine} a ${theirs}. En los penales siempre hay revancha.`,
      earned: prize,
      podium: champion,
      actions: [{ label: 'Ver el cuadro', value: null }],
    });
    await app.wipe(() => {
      podium?.dispose();
      stage.clearToys();
      app.toMenu('far', 0);
    });
  }
}

/** Cuts to the trophy scene behind the curtain. */
export async function openPodium(app: App, look: Look): Promise<Podium> {
  const { stage } = app;
  let podium!: Podium;
  await app.wipe(() => {
    stage.clearToys();
    app.setPlaying(false);
    app.menu.leave();
    podium = new Podium(stage, look);
    stage.audio.roar(1);
  });
  return podium;
}

const store = (app: App, cup: CupState | null, team?: string): void =>
  app.save.update((d) => {
    d.cup = cup;
    if (team) d.team = team;
  });

async function playShootout(app: App, cup: CupState): Promise<[number, number]> {
  const { stage, save } = app;
  const me = teamById(cup.team);
  const rival = teamById(rivalOf(cup));
  const away = rivalKit(me.kit, rival);
  const level = cupLevel(cup.round, rival.rating);
  const fans = [me.kit.base, me.kit.second];
  const so = new Shootout(Math.random() < 0.5 ? 'me' : 'rival');
  const board = new ShootoutBoard({ short: me.short, kit: me.kit }, { short: rival.short, kit: away });
  const history: number[] = [];

  let shoot!: ShootPlay;
  let defend!: DefendPlay;
  await app.wipe(() => {
    app.setPlaying(true);
    stage.clearToys();
    stage.setFans([...fans, '#ffffff', away.base]);
    stage.hud.top.replaceChildren(board.el);
    board.update(so.kicks, so.turn);
    stage.audio.ambience(0.55 + cup.round * 0.13);
    shoot = new ShootPlay(stage, {
      x: 0,
      z: 11,
      penalty: true,
      shooter: heroLook(save.data, { kit: me.kit }),
      keeperKit: keeperKit(away, me.kit),
      keeperLevel: level,
      stats: app.stats,
      fans,
      history,
    });
    defend = new DefendPlay(stage, {
      shooter: randomLook(away, 9, { hero: true }),
      keeperKit: keeperKit(me.kit, away),
      level,
      fans,
      reach: app.reach,
      mode: () => save.data.keeper,
    });
    shoot.setVisible(false);
    defend.setVisible(false);
  });

  try {
    let sudden = false;
    let intro = so.first === 'me' ? 'Arrancás pateando vos' : `Arranca pateando ${rival.name}`;
    while (!so.winner) {
      const mine = so.turn === 'me';
      const note = so.suddenDeath ? 'Muerte súbita' : '';
      board.update(so.kicks, so.turn, note);
      shoot.setVisible(mine);
      defend.setVisible(!mine);
      if (intro) {
        stage.hud.toast(ROUND_NAMES[cup.round]!, 'info', intro, 1.6, mine ? 'mid' : 'low');
        intro = '';
      } else if (so.suddenDeath && !sudden) {
        sudden = true;
        stage.hud.toast('Muerte súbita', 'info', 'El que erra, pierde', 1.5, mine ? 'mid' : 'low');
      } else if (so.stake) stage.hud.toast(stakeText(mine, so.stake), 'info', '', 1.3, mine ? 'mid' : 'low');

      if (mine) {
        const first = !save.data.seen.shoot;
        if (first) void stage.wait(0.9, true).then(() => shoot.showGuide(), () => {});
        shoot.onOutcome = (r) => {
          const known = [...history];
          so.add(r.outcome === 'gol');
          if (r.at) history.push(r.at.x);
          if (history.length > 4) history.shift();
          board.update(so.kicks, null, note);
          const echo = app.scored(r);
          const undo = (): void => {
            echo.undo?.();
            so.undo();
            history.splice(0, history.length, ...known);
            board.update(so.kicks, so.turn, note);
          };
          return { ...echo, undo, next: so.winner ? 'over' : undefined };
        };
        await shoot.take();
      } else {
        const hint = save.data.seen.keep ? null : keepHint(save.data.keeper);
        defend.onOutcome = (r) => {
          so.add(r.outcome === 'gol');
          board.update(so.kicks, null, note);
          const echo = app.saved(r);
          const undo = (): void => {
            so.undo();
            board.update(so.kicks, so.turn, note);
          };
          return r.outcome === 'gol' ? { ...echo, undo, next: so.winner ? 'over' : undefined } : echo;
        };
        await defend.face(hint);
      }
    }
    board.update(so.kicks, null);
    stage.audio.whistle(3);
    await stage.wait(0.5, true);
    return [so.score('me'), so.score('rival')];
  } finally {
    shoot.dispose();
    defend.dispose();
    stage.setFans(['#39b6ff', '#ffffff', '#ffd02e']);
  }
}

function stakeText(mine: boolean, stake: 'win' | 'survive'): string {
  if (mine) return stake === 'win' ? 'Si lo metés, pasás' : 'Hay que meterlo';
  return stake === 'win' ? 'Si lo mete, chau' : 'Si la atajás, pasás';
}
