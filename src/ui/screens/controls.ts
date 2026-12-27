import type { App } from '../../app';
import { isTouch } from '../../core/profile';
import { BALLS } from '../../game/data/shop';
import type { SaveData } from '../../game/save';
import { ballIcon } from '../../world/ballSkin';
import { button, h, icon } from '../dom';

type Mode = SaveData['keeper'];
const MODES: readonly [Mode, string][] = [
  ['zonas', '6 zonas'],
  ['libre', 'Toque libre'],
];

/** The two ways to dive, drawn as a little goal each. */
const goalArt = (mode: Mode): string => {
  const frame = '<path d="M8 58V8h104v50" stroke="currentColor" stroke-width="5"/>';
  const zones = '<rect x="77" y="11" width="32" height="22" fill="var(--sol)"/><path d="M43 10v48M77 10v48M10 33h100" stroke="currentColor" stroke-width="2" opacity=".55"/>';
  const tap = '<g stroke="var(--sol-edge)" stroke-width="4"><rect x="82" y="16" width="16" height="16" fill="var(--sol)"/><path d="M90 6v8M90 34v8M72 24h8M100 24h8"/></g>';
  return `<svg viewBox="0 0 120 62" fill="none" aria-hidden="true">${mode === 'zonas' ? zones : tap}${frame}</svg>`;
};

/** Picks how the keeper dives. It applies at once, even in the middle of a penalty. */
export function keeperToggle(app: App, art = false): HTMLElement {
  const box = h(`div.${art ? 'dive-modes' : 'tabs'}`, { role: 'radiogroup', 'aria-label': 'Cómo ataja el arquero' });
  const paint = (): void => {
    for (const b of box.querySelectorAll<HTMLButtonElement>('button')) {
      const on = b.dataset.mode === app.save.data.keeper;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
  };
  for (const [mode, name] of MODES) {
    const b = button(art ? [h('span', { html: goalArt(mode) }), name] : name, {
      cls: art ? 'dive-mode' : 'tab',
      onTap: () => {
        app.stage.audio.tap();
        app.save.update((d) => {
          d.keeper = mode;
        });
        paint();
      },
    });
    b.dataset.mode = mode;
    b.setAttribute('role', 'radio');
    box.append(b);
  }
  paint();
  return box;
}

/** The ball of the game with the five spots to strike it. */
function ballArt(): string {
  const spot = (x: number, y: number): string => `<circle cx="${x}" cy="${y}" r="8" fill="var(--coral)" stroke="#fff" stroke-width="3"/>`;
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><image href="${ballIcon(BALLS[0]!.design)}" width="120" height="120"/>${spot(60, 60)}${spot(60, 17)}${spot(60, 103)}${spot(17, 60)}${spot(103, 60)}</svg>`;
}

const step = (n: number, title: string, ...body: (Node | string)[]): HTMLElement => h('section.how', h('h3', h('b.how-n', n), title), ...body);

function kickPage(): HTMLElement {
  const zones: [string, string, number][] = [
    ['Suave', '#a9d3ae', 40],
    ['Media', '#7fc089', 28],
    ['Fuerte', 'var(--sol)', 22],
    ['Roja', 'var(--coral)', 10],
  ];
  return h(
    'div.guide',
    step(
      1,
      'Apuntá y cargá',
      h('div.how-meter', { 'aria-hidden': 'true' }, ...zones.map(([name, color, w]) => h('span', { style: { flex: String(w), background: color } }, name))),
      h('div.how-scale', { 'aria-hidden': 'true' }, h('span', '0'), h('span', '100')),
      h('p', 'Arrastrá hacia atrás: más lejos, más fuerte. Hacia los costados, apuntás. En la zona roja la puntería tiembla.'),
    ),
    step(
      2,
      'Elegí dónde le pegás',
      h(
        'div.strike-map',
        h('span.up', icon('dip'), 'Arriba: va al ras'),
        h('span.left', icon('curveRight'), 'Izquierda: dobla a la derecha'),
        h('div.strike-ball', { html: ballArt() }),
        h('span.right', icon('curveLeft'), 'Derecha: dobla a la izquierda'),
        h('span.down', icon('lift'), 'Abajo: levanta y cae'),
      ),
      h('p', 'En el medio sale seca y derecha. Cuanto más lejos del medio, más sube o más dobla.'),
    ),
    h('p.how-tip', h('b', 'Para pasar la barrera: '), 'fuerza media y golpe en la mitad de abajo. O girá la vista y buscala por afuera, con rosca.'),
    h('p.how-tip', h('b', 'Girar la vista: '), 'en los tiros libres la pelota no se mueve, pero vos sí. Arrastrá al costado o usá las flechas de abajo.'),
    h('p.how-tip', h('b', 'Guía de tiro: '), 'el botón de abajo dibuja el vuelo exacto, con efecto y viento. Se gasta una al patear, no al apuntar de nuevo. Con Auto se prende sola en cada tiro.'),
    h('p.how-tip', h('b', 'Rebobinar: '), 'si errás, o si te hacen un gol de penal, volvés atrás y ese tiro no cuenta. Se compran en el Vestuario.'),
  );
}

function keepPage(app: App): HTMLElement {
  return h(
    'div.guide',
    keeperToggle(app, true),
    h('p', h('b', '6 zonas: '), 'tocá uno de los seis paneles y el arquero vuela a esa parte del arco.'),
    h('p', h('b', 'Toque libre: '), 'tocá cualquier punto del arco y vuela justo ahí.'),
    h('p.how-tip', h('b', 'Mirá al pateador: '), 'la cadera y el cuerpo dan pistas, pero los buenos mienten. Si te tirás mucho antes, te cambia el palo.'),
  );
}

function teamPage(): HTMLElement {
  return h(
    'div.guide',
    step(1, 'El pase', h('p', 'Se patea igual que un tiro. Apuntá al espacio hacia donde corre tu compañero, no a los pies.')),
    step(2, 'La presión', h('p', 'El rival con el aro rojo te viene a buscar. Cuando se llena la barra de presión, te la saca: pasala antes.')),
    step(3, 'El cabezazo', h('p', 'Con la pelota en el aire, tocá la parte del arco que quieras justo cuando el aro se cierra sobre la pelota. Antes, se va alta. Después, sale mordida.')),
  );
}

function keysPage(): HTMLElement {
  const key = (...names: string[]): HTMLElement => h('span.keys', ...names.map((n) => h('kbd', n)));
  const rows: [string, HTMLElement][] = [
    ['Girar la vista', key('←', '→')],
    ['Empezar a cargar', key('↑')],
    ['Apuntar y cargar', key('←', '→', '↑', '↓')],
    ['Fijar la fuerza', key('Espacio')],
    ['Mover el golpe', key('←', '→', '↑', '↓')],
    ['Patear', key('Espacio')],
    ['Apuntar de nuevo', key('R')],
    ['Guía de tiro', key('G')],
    ['Reintentar', key('Espacio')],
    ['Rebobinar', key('R')],
    ['Volar arriba', key('Q', 'W', 'E')],
    ['Volar abajo', key('A', 'S', 'D')],
    ['Cabecear', key('←', '→', '↑', '↓', 'Espacio')],
    ['Pausa', key('Esc')],
  ];
  return h(
    'div.guide',
    h('dl.key-list', ...rows.flatMap(([what, k]) => [h('dt', what), h('dd', k)])),
    h('p', 'También sirven WASD en lugar de las flechas, Enter en lugar de Espacio y los números del 1 al 6 para las zonas del arco. Con Q y E girás la vista aunque ya estés cargando.'),
  );
}

/** The guide to every control. `onLesson` adds the way back to the tutorial. */
export function controlsCard(app: App, onClose: () => void, onLesson?: () => void): HTMLElement {
  const pages: [string, () => HTMLElement][] = [
    ['Patear', kickPage],
    ['Atajar', () => keepPage(app)],
    ['Pases', teamPage],
  ];
  if (!isTouch) pages.push(['Teclado', keysPage]);
  const body = h('div.controls-body', { tabindex: '0' });
  const tabs = h('div.tabs', { role: 'tablist' });
  const open = (i: number): void => {
    [...tabs.children].forEach((t, k) => {
      t.classList.toggle('on', k === i);
      t.setAttribute('aria-selected', String(k === i));
    });
    body.replaceChildren(pages[i]![1]());
    body.scrollTop = 0;
  };
  pages.forEach(([name], i) => {
    const t = button(name, {
      cls: 'tab',
      onTap: () => {
        app.stage.audio.tap();
        open(i);
      },
    });
    t.setAttribute('role', 'tab');
    tabs.append(t);
  });
  open(0);
  const close = button(icon('cross'), {
    cls: 'round paper',
    aria: 'Cerrar',
    onTap: () => {
      app.stage.audio.back();
      onClose();
    },
  });
  return h(
    'div.modal.controls',
    { role: 'dialog', 'aria-label': 'Controles' },
    h('div.card', h('div.controls-head', h('h2', 'Controles'), h('span.grow'), close), tabs, body, onLesson ? button('Repetir el tutorial', { cls: 'sol wide', onTap: onLesson }) : null),
  );
}
