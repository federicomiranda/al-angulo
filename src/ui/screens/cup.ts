import type { App } from '../../app';
import { CUP_PRIZES, ROUND_NAMES, myMatch, rivalOf, winnerOf, type CupState } from '../../game/cup';
import { TEAMS, teamById, type Team } from '../../game/data/teams';
import { button, h } from '../dom';
import { coins, jersey } from '../widgets';
import { backBar } from './result';

export function teamScreen(app: App): Promise<string | null> {
  let selected = app.save.data.team;
  let kind: Team['kind'] = teamById(selected).kind;
  return app.ask<string | null>((done) => {
    const grid = h('div.teams', { role: 'listbox', 'aria-label': 'Equipos' });
    const cta = h('div.sticky');
    const toggle = h('div.tabs.two');
    const render = (): void => {
      toggle.replaceChildren(
        ...(['seleccion', 'club'] as const).map((k) =>
          button(k === 'seleccion' ? 'Selecciones' : 'Clubes', {
            cls: `tab${k === kind ? ' on' : ''}`,
            onTap: () => {
              app.stage.audio.tick();
              kind = k;
              if (teamById(selected).kind !== k) selected = TEAMS.find((t) => t.kind === k)!.id;
              render();
            },
          }),
        ),
      );
      grid.replaceChildren(
        ...TEAMS.filter((t) => t.kind === kind).map((t) => {
          const b = button([jersey(t.kit), h('span', t.name)], {
            cls: `team${t.id === selected ? ' on' : ''}`,
            onTap: () => {
              app.stage.audio.tick();
              selected = t.id;
              render();
            },
          });
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', String(t.id === selected));
          return b;
        }),
      );
      cta.replaceChildren(
        button(`Jugar con ${teamById(selected).name}`, {
          cls: 'sol wide',
          onTap: () => {
            app.stage.audio.tap();
            done(selected);
          },
        }),
      );
    };
    render();
    return h('div.panel-screen', backBar(app, 'Elegí equipo', () => done(null)), h('div.panel', toggle, grid, cta));
  });
}

/** The whole draw on one screen, with the player's path highlighted. */
export function bracketScreen(app: App, cup: CupState): Promise<'play' | 'back' | 'new'> {
  const over = cup.status !== 'on';
  return app.ask<'play' | 'back' | 'new'>((done) => {
    const cols = [8, 4, 2, 1].map((n, r) => {
      const list = cup.rounds[r];
      return h(
        'div.bracket-col',
        { class: r === cup.round && !over ? 'now' : '' },
        h('h3', ROUND_NAMES[r]!),
        h(
          'div.bracket-list',
          ...Array.from({ length: n }, (_, i) => {
            const m = list?.[i];
            const slot = (id: string | undefined, score: number | undefined): HTMLElement => {
              if (!id) return h('span.slot.empty', '');
              const t = teamById(id);
              const lost = m?.score && winnerOf(m) !== id;
              return h('span.slot', { class: `${id === cup.team ? 'mine' : ''} ${lost ? 'lost' : ''}`, title: t.name }, jersey(t.kit), h('b', t.short), h('i', score === undefined ? '' : score));
            };
            return h('div.tie', slot(m?.a, m?.score?.[0]), slot(m?.b, m?.score?.[1]));
          }),
        ),
      );
    });
    const me = teamById(cup.team);
    const rival = teamById(rivalOf(cup));
    const last = myMatch(cup);
    const footer = over
      ? h(
          'div.next-tie',
          h('p', cup.status === 'champion' ? `¡${me.name} campeón!` : `${me.name} quedó afuera en ${ROUND_NAMES[cup.round]!.toLowerCase()}${last?.score ? ` (${last.score.join('-')})` : ''}`),
          button('Jugar otra copa', { cls: 'sol wide', onTap: () => done('new') }),
        )
      : h(
          'div.next-tie',
          h('div.versus', h('span', jersey(me.kit, 'big'), h('b', me.name)), h('em', 'vs'), h('span', jersey(rival.kit, 'big'), h('b', rival.name))),
          h('div.prize', 'Premio', coins(CUP_PRIZES[cup.round]!)),
          button(`Jugar ${ROUND_NAMES[cup.round]!.toLowerCase()}`, {
            cls: 'sol wide',
            onTap: () => {
              app.stage.audio.tap();
              done('play');
            },
          }),
          button('Empezar otra copa', { cls: 'link', onTap: () => done('new') }),
        );
    return h('div.panel-screen', backBar(app, 'Copa de Penales', () => done('back')), h('div.panel.bracket-panel', h('div.bracket', ...cols), footer));
  });
}
