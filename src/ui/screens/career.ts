import type { App } from '../../app';
import { DIVISIONS, ME, ROUNDS, divisionOf, nextRival, repBonus, rivalsOf, sorted, type CareerState, type Row } from '../../game/career';
import { lockerKit } from '../../game/data/shop';
import { rivalKit, teamById } from '../../game/data/teams';
import { button, h, icon } from '../dom';
import { jersey } from '../widgets';
import { backBar } from './result';

export function standings(c: CareerState, table: readonly Row[] = c.table): HTMLElement {
  const names = new Map(rivalsOf(c.team, c.division).map((r) => [r.id, r.name]));
  const top = c.division === DIVISIONS.length - 1;
  return h(
    'table.standings',
    h('thead', h('tr', h('th', ''), h('th.name', 'Equipo'), h('th', 'PJ'), h('th', 'DG'), h('th', 'Pts'))),
    h(
      'tbody',
      ...sorted(table).map((r, i) =>
        h(
          'tr',
          { class: `${r.id === ME ? 'mine' : ''} ${i < 2 && !top ? 'up' : ''}` },
          h('td', i + 1),
          h('td.name', r.id === ME ? teamById(c.team).name : (names.get(r.id) ?? '')),
          h('td', r.played),
          h('td', r.gf - r.ga > 0 ? `+${r.gf - r.ga}` : r.gf - r.ga),
          h('td', h('b', r.pts)),
        ),
      ),
    ),
  );
}

export function careerScreen(app: App, c: CareerState): Promise<'play' | 'locker' | 'back'> {
  const d = divisionOf(c);
  const rival = nextRival(c);
  const mine = lockerKit(app.save.data.equipped.kit, c.team);
  const top = c.division === DIVISIONS.length - 1;
  return app.ask<'play' | 'locker' | 'back'>((done) =>
    h(
      'div.panel-screen',
      backBar(app, d.name, () => done('back')),
      h(
        'div.panel.career',
        h(
          'ol.ladder',
          { 'aria-label': 'Etapas' },
          ...DIVISIONS.map((x, i) => h('li', { class: i < c.division ? 'done' : i === c.division ? 'now' : '' }, h('i'), h('span', x.short))),
        ),
        h(
          'div.next-tie',
          h('small.round-label', `Temporada ${c.season}, fecha ${c.round + 1} de ${ROUNDS}`),
          h('div.versus', h('span', jersey(mine, 'big'), h('b', teamById(c.team).name)), h('em', 'vs'), h('span', jersey(rivalKit(mine, rival), 'big'), h('b', rival.name))),
        ),
        standings(c),
        h('p.fine', top ? 'El primero se lleva la copa.' : 'Los dos primeros avanzan de etapa.', ' ', `Reputación ${c.rep}`, repBonus(c.rep) > 0 ? ` (+${Math.round(repBonus(c.rep) * 100)} % de monedas)` : ''),
        h(
          'div.row.sticky',
          button(icon('shirt'), {
            cls: 'paper square',
            aria: 'Vestuario',
            onTap: () => {
              app.stage.audio.tap();
              done('locker');
            },
          }),
          button(`Jugar la fecha ${c.round + 1}`, {
            cls: 'sol grow',
            onTap: () => {
              app.stage.audio.tap();
              done('play');
            },
          }),
        ),
      ),
    ),
  );
}
