import type { App } from '../../app';
import { LEVELS, STAR_CLASS, STAR_PASS, STAR_SPARE, classText, goalText, spareText, starCount } from '../../game/data/levels';
import { button, h, icon } from '../dom';
import { stars } from '../widgets';
import { backBar } from './result';

/** One line per star, ticked or not. */
export const checklist = (rows: readonly [boolean | null, string][]): HTMLElement =>
  h('ul.checks', ...rows.map(([ok, text]) => h('li', { class: ok ? 'ok' : '' }, icon('star', ok ? 'on' : ''), text)));

export function levelsScreen(app: App): Promise<number | null> {
  const { levels } = app.save.data;
  const open = app.save.levelsOpen;
  return app.ask<number | null>((done) => {
    const grid = h(
      'div.levels',
      ...LEVELS.map((l, i) => {
        const locked = i >= open;
        const { mask } = levels[i]!;
        const next = i === open - 1 && !mask;
        return button([h('b', i + 1), h('span', l.name), locked ? icon('lock') : stars(starCount(mask))], {
          cls: `level${locked ? ' locked' : ''}${next ? ' next' : ''}${mask === 7 ? ' full' : ''}`,
          disabled: locked,
          aria: `Nivel ${i + 1}: ${l.name}${locked ? ', bloqueado' : `, ${starCount(mask)} de 3 estrellas`}`,
          onTap: () => {
            app.stage.audio.tap();
            done(i);
          },
        });
      }),
    );
    requestAnimationFrame(() => grid.querySelector('.next')?.scrollIntoView({ block: 'center' }));
    return h('div.panel-screen', backBar(app, 'Tiros Libres', () => done(null), h('span.coins', icon('star', 'on'), h('b', `${app.save.stars}/${LEVELS.length * 3}`))), h('div.panel', grid));
  });
}

export function levelIntro(app: App, i: number): Promise<boolean> {
  const l = LEVELS[i]!;
  const { mask } = app.save.data.levels[i]!;
  const facts: [string, string][] = [['Distancia', `${Math.round(Math.hypot(l.x, l.z))} m`]];
  if (l.wall) facts.push(['Barrera', `${l.wall.count}${l.wall.gap ? ', partida' : l.wall.jump >= 0.15 ? ', saltan' : ''}${l.wall.lying ? ' y uno acostado' : ''}`]);
  if (l.wind) facts.push(['Viento', `${Math.round(Math.hypot(l.wind.x, l.wind.z) * 3.6)} km/h`]);
  if (l.rings) facts.push(['Aros', `+${Math.max(...l.rings.map((r) => r.points))}`]);
  return app.ask<boolean>((done) =>
    h(
      'div.modal.low',
      { role: 'dialog', 'aria-label': l.name },
      h(
        'div.card',
        h('div.level-head', h('b.level-number', i + 1), h('h2', l.name)),
        checklist([[!!(mask & STAR_PASS), goalText(l)], [!!(mask & STAR_SPARE), spareText(l)], [!!(mask & STAR_CLASS), classText(i)]]),
        h('div.facts', ...facts.map(([k, v]) => h('span', h('small', k), h('b', v)))),
        h('p', l.tip),
        h(
          'div.row',
          button(icon('back'), {
            cls: 'paper square',
            aria: 'Volver a los niveles',
            onTap: () => {
              app.stage.audio.back();
              done(false);
            },
          }),
          button('Patear', {
            cls: 'sol grow',
            onTap: () => {
              app.stage.audio.tap();
              done(true);
            },
          }),
        ),
      ),
    ),
  );
}
