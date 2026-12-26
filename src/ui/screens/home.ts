import type { App } from '../../app';
import { DIVISIONS } from '../../game/career';
import { ROUND_NAMES, rivalOf } from '../../game/cup';
import { LEVELS } from '../../game/data/levels';
import { teamById } from '../../game/data/teams';
import { button, h, icon, type ICONS } from '../dom';
import { coins } from '../widgets';

export type HomeChoice = 'copa' | 'libres' | 'carrera' | 'vestuario';

const LETTERS = 'GOLAZO'.split('');

export const logo = (): HTMLElement =>
  h(
    'h1.logo',
    { 'aria-label': 'Golazo Party' },
    h('span.logo-word', { 'aria-hidden': 'true' }, ...LETTERS.map((l, i) => h('span', { style: { '--i': String(i) }, class: l === 'O' && i === 1 ? 'ball' : '' }, l))),
    h('span.logo-ribbon', { 'aria-hidden': 'true' }, 'PARTY'),
  );

export function homeScreen(app: App): Promise<HomeChoice> {
  const { data } = app.save;
  const cup = data.cup?.status === 'on' ? data.cup : null;
  const open = app.save.levelsOpen;
  const total = data.levels.reduce((a, l) => a + l.stars, 0);
  const cupLine = cup ? `${ROUND_NAMES[cup.round]} contra ${teamById(rivalOf(cup)).name}` : data.cups > 0 ? `${data.cups} ${data.cups === 1 ? 'copa ganada' : 'copas ganadas'}` : 'Elegí equipo y ganá cuatro series';
  const freeLine = total === LEVELS.length * 3 ? 'Todo en tres estrellas' : `Nivel ${open} de ${LEVELS.length}`;
  const car = data.career;
  const careerLine = car ? `${DIVISIONS[car.division]!.name}, fecha ${Math.min(car.round + 1, 5)}` : 'Del barrio a la copa continental';

  return app.ask<HomeChoice>((done) => {
    const mode = (id: HomeChoice, title: string, line: string, ic: keyof typeof ICONS, cls: string): HTMLButtonElement =>
      button([icon(ic, 'mode-icon'), h('span.mode-text', h('strong', title), h('small', line)), icon('next', 'mode-go')], {
        cls: `mode ${cls}`,
        onTap: () => {
          app.stage.audio.tap();
          done(id);
        },
      });
    return h(
      'div.home',
      h('header.topbar', coins(data.coins), h('span.grow'), app.soundButton()),
      logo(),
      h(
        'nav.modes',
        { 'aria-label': 'Modos de juego' },
        mode('copa', 'Copa de Penales', cupLine, 'cup', 'sol'),
        mode('libres', 'Tiros Libres', freeLine, 'target', 'celeste'),
        mode('carrera', 'Modo Carrera', careerLine, 'ladder', 'coral'),
        button([icon('shirt'), 'Vestuario'], {
          cls: 'paper locker-link',
          onTap: () => {
            app.stage.audio.tap();
            done('vestuario');
          },
        }),
      ),
    );
  });
}
