import type { App } from '../../app';
import { DIVISIONS } from '../../game/career';
import { ROUND_NAMES, rivalOf } from '../../game/cup';
import { LEVELS } from '../../game/data/levels';
import { teamById } from '../../game/data/teams';
import { dayOf, goalOf, isOver, streakOf, today } from '../../game/daily';
import { label } from '../../game/data/goals';
import { button, h, icon, type ICONS } from '../dom';
import { coins, jersey } from '../widgets';
import { medal } from './daily';

export type HomeChoice = 'dia' | 'copa' | 'libres' | 'carrera' | 'subita' | 'vestuario' | 'tutorial';

/** The words sit under the top corner of a goal, with the ball right in it. */
const LOGO = `<svg viewBox="0 0 452 196" aria-hidden="true">
  <g fill="none" stroke-linejoin="round" stroke-linecap="round">
    <path d="M196 26h238v158" stroke="var(--ink)" stroke-width="22"/>
    <path d="M196 26h238v158" stroke="#fff" stroke-width="11"/>
  </g>
  <g stroke="var(--ink)" stroke-linejoin="round" paint-order="stroke">
    <text x="12" y="68" font-size="66" stroke-width="13" fill="#a9d8f2">Al</text>
    <text x="10" y="172" font-size="86" stroke-width="15" fill="#fff">Ángulo</text>
  </g>
  <circle cx="401" cy="58" r="22" fill="#fff" stroke="var(--ink)" stroke-width="6"/>
  <path d="M401 47.500l10 7.300-3.800 11.700h-12.400l-3.800-11.700z" fill="var(--ink)"/>
  <path d="M401 47.500v-8M411 54.800l7.600-2.500M407.200 66.500l4.700 6.500M394.800 66.500l-4.700 6.500M391 54.800l-7.600-2.500" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>
</svg>`;
export const logo = (): HTMLElement => h('h1.logo', { 'aria-label': 'Al Ángulo', html: LOGO });

export function homeScreen(app: App): Promise<HomeChoice> {
  const { save } = app;
  const { data } = save;
  const cup = data.cup?.status === 'on' ? data.cup : null;
  const open = save.levelsOpen;
  const cupLine = cup ? `${ROUND_NAMES[cup.round]} contra ${teamById(rivalOf(cup)).name}` : data.cups > 0 ? `${data.cups} ${data.cups === 1 ? 'copa ganada' : 'copas ganadas'}` : 'Cuatro series y campeón';
  const freeLine = save.stars === LEVELS.length * 3 ? 'Todas las estrellas' : `Nivel ${open} de ${LEVELS.length}`;
  const car = data.career;
  const careerLine = car ? `${DIVISIONS[car.division]!.name}, fecha ${Math.min(car.round + 1, 5)}` : 'De amistosos al Mundial';
  const record = data.survival.best;
  const day = dayOf(new Date());
  const goal = goalOf(day);
  const daily = today(data.daily, day);
  const streak = streakOf(daily, day);

  return app.ask<HomeChoice>((done) => {
    const go = (id: HomeChoice): void => {
      app.stage.audio.tap();
      done(id);
    };
    const mode = (id: HomeChoice, title: string, line: string, ic: keyof typeof ICONS, cls: string): HTMLButtonElement =>
      button([icon(ic, 'mode-icon'), h('span.mode-text', h('strong', title), h('small', line))], { cls: `mode ${cls}`, onTap: () => go(id) });
    const mark = isOver(daily)
      ? medal(daily.medal, 'day')
      : streak > 0
        ? h('span.day-streak', icon('flame'), streak)
        : icon('next', 'mode-go');
    return h(
      'div.home',
      h(
        'header.topbar',
        coins(data.coins),
        h('span.coins', { 'aria-label': `${save.stars} estrellas` }, icon('star', 'on'), h('b', save.stars)),
        h('span.grow'),
        button(icon('help'), { cls: 'round', aria: 'Controles', onTap: () => app.openControls(() => done('tutorial')) }),
        app.soundButton(),
      ),
      logo(),
      h(
        'nav.modes',
        { 'aria-label': 'Modos de juego' },
        button([jersey(goal.kit, 'day-shirt', goal.number), h('span.mode-text', h('small', 'Desafío del Día'), h('strong', goal.title), h('small', label(goal))), mark], { cls: 'mode day', onTap: () => go('dia') }),
        mode('copa', 'Copa de Penales', cupLine, 'cup', 'sol'),
        mode('libres', 'Tiros Libres', freeLine, 'target', 'celeste'),
        mode('carrera', 'Modo Carrera', careerLine, 'ladder', 'pasto'),
        mode('subita', 'Muerte Súbita', record ? `Récord personal: ${record}` : 'Errás una y chau', 'bolt', 'coral'),
        button([icon('shirt'), 'Vestuario'], { cls: 'paper locker-link', onTap: () => go('vestuario') }),
      ),
    );
  });
}
