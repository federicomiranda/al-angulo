import type { App } from '../../app';
import { NEED_TEXT, TRIES, isOver, shareText, streakOf, type DailyState, type Medal } from '../../game/daily';
import { degrees, metres, type HistoricGoal } from '../../game/data/goals';
import { button, h, icon } from '../dom';
import { coins, jersey } from '../widgets';
import { MEDAL_PRIZES } from '../../game/daily';
import { backBar } from './result';

export const MEDAL_NAMES: Record<Medal, string> = { oro: 'Medalla de oro', plata: 'Medalla de plata', bronce: 'Medalla de bronce' };

export const medal = (m: Medal | null, cls = ''): HTMLElement => h('span', { class: `medal ${m ?? 'none'} ${cls}`.trim(), 'aria-hidden': 'true' }, icon('medal'));

const facts = (g: HistoricGoal): HTMLElement => {
  const list: [string, string][] = [['Distancia', `${metres(g)} m`]];
  if (g.kind !== 'penal') list.push(['Ángulo', degrees(g) < 2 ? 'De frente' : `${degrees(g)}° ${g.x > 0 ? 'por derecha' : 'por izquierda'}`]);
  if (g.wall) list.push([g.kind === 'jugada' ? 'Marcas' : 'Barrera', `${g.wall.count}${g.wall.distance ? `, a ${g.wall.distance} m` : ''}`]);
  if (g.wind) list.push(['Viento', `${Math.round(Math.hypot(g.wind.x, g.wind.z) * 3.6)} km/h`]);
  if (g.keeperOut) list.push(['Arquero', 'Adelantado']);
  return h('div.facts', ...list.map(([k, v]) => h('span', h('small', k), h('b', v))));
};

/** Copies the summary. Answers on the button itself, without opening anything. */
function shareButton(app: App, s: DailyState, cls: string): HTMLButtonElement {
  const label = h('span', 'Compartir resultado');
  let timer = 0;
  const say = (text: string): void => {
    label.textContent = text;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      label.textContent = 'Compartir resultado';
    }, 2200);
  };
  return button([icon('share'), label], {
    cls,
    onTap: () => {
      app.stage.audio.tap();
      void copy(shareText(s, location.origin + location.pathname)).then((ok) => say(ok ? '¡Copiado!' : 'No se pudo copiar'));
    },
  });
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Without permission, or on an insecure page: the old way still works.
    const box = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    box.value = text;
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

const streakLine = (n: number): HTMLElement | null => (n > 0 ? h('p.day-streak', icon('flame'), n === 1 ? 'Racha de 1 día' : `Racha de ${n} días`) : null);

/** The poster of the day: the goal, its story and what is asked. */
export function dailyScreen(app: App, g: HistoricGoal, s: DailyState, day: number): Promise<'play' | 'practice' | 'back'> {
  const over = isOver(s);
  const left = TRIES - s.tries.length;
  return app.ask((done) => {
    const play = (what: 'play' | 'practice', text: string, cls: string): HTMLButtonElement =>
      button(text, {
        cls,
        onTap: () => {
          app.stage.audio.tap();
          done(what);
        },
      });
    return h(
      'div.panel-screen',
      backBar(app, 'Desafío del Día', () => done('back')),
      h(
        'div.panel.daily',
        h('div.daily-head', h('div.daily-shirts', jersey(g.kit, 'big', g.number), jersey(g.rival)), h('div', h('h2', g.title), h('p.daily-who', `${g.player}, ${g.year}`))),
        h('p.fine', g.facts),
        h('p', g.story),
        facts(g),
        h(
          'ul.medal-rules',
          h('li', medal('oro'), h('span', h('b', NEED_TEXT[g.need]), g.kind === 'penal' ? ' al primer intento, o al ángulo' : ' al primer intento, o clavala al ángulo'), coins(MEDAL_PRIZES.oro)),
          h('li', medal('plata'), h('span', 'Al segundo intento'), coins(MEDAL_PRIZES.plata)),
          h('li', medal('bronce'), h('span', 'Al tercero'), coins(MEDAL_PRIZES.bronce)),
        ),
        h(
          'div.sticky.daily-go',
          streakLine(streakOf(s, day)),
          over
            ? h('div.daily-done', medal(s.medal), h('b', s.medal ? MEDAL_NAMES[s.medal] : 'Hoy no se dio'), h('span.fine', 'Mañana hay otro gol'))
            : null,
          ...(over
            ? [shareButton(app, s, 'sol wide'), play('practice', 'Practicarlo', 'paper wide')]
            : [play('play', left === TRIES ? 'Patear' : `Seguir, ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}`, 'sol wide')]),
        ),
      ),
    );
  });
}

/** After the last try: the medal, the streak and the button to brag. */
export function dailyEnd(app: App, g: HistoricGoal, s: DailyState, day: number): Promise<'back' | 'practice'> {
  const { audio } = app.stage;
  if (s.medal) audio.fanfare();
  else audio.lose();
  const n = s.tries.length;
  return app.ask((done) =>
    h(
      `div.modal.result${s.medal ? '.win' : ''}`,
      { role: 'dialog', 'aria-label': 'Resultado del día' },
      h(
        'div.card.center.daily-end',
        s.medal ? medal(s.medal, 'huge') : null,
        h('h2', s.medal ? `¡${MEDAL_NAMES[s.medal]}!` : 'Hoy no se dio'),
        h('p', s.medal ? `${g.match}, ${n === 1 ? 'al primer intento' : `en ${n} intentos`}.` : `${g.player} lo hizo parecer fácil. Practicalo tranquilo: mañana hay otro gol.`),
        streakLine(streakOf(s, day)),
        s.medal ? h('div.earned', h('span', 'Ganaste'), coins(MEDAL_PRIZES[s.medal])) : null,
        h(
          'div.actions',
          shareButton(app, s, 'sol wide'),
          button(s.medal ? 'Otra vez' : 'Practicarlo', {
            cls: 'paper wide',
            onTap: () => {
              audio.tap();
              done('practice');
            },
          }),
          button('Volver', {
            cls: 'link',
            onTap: () => {
              audio.back();
              done('back');
            },
          }),
        ),
      ),
    ),
  );
}
