import type { App } from '../../app';
import { button, h, icon } from '../dom';
import { coins, stars } from '../widgets';

export interface ResultAction<T> {
  label: string;
  value: T;
  cls?: string;
}

/** Card shown after a shootout, a level, a match or a season. */
export function resultScreen<T>(
  app: App,
  o: { tone: 'win' | 'lose' | 'draw'; title: string; line: string; body?: (HTMLElement | null)[]; stars?: number; earned?: number; podium?: boolean; actions: ResultAction<T>[] },
): Promise<T> {
  const { audio } = app.stage;
  if (o.tone === 'win') audio.fanfare();
  else if (o.tone === 'lose') audio.lose();
  if (o.earned) for (let i = 0; i < 3; i++) audio.coin(0.7 + i * 0.13);
  return app.ask<T>((done) =>
    h(
      `div.modal.result.${o.tone}${o.podium ? '.podium' : ''}`,
      { role: 'dialog', 'aria-label': o.title },
      h(
        'div.card.center',
        o.stars !== undefined ? stars(o.stars) : null,
        h('h2', o.title),
        h('p', o.line),
        ...(o.body ?? []),
        o.earned ? h('div.earned', h('span', 'Ganaste'), coins(o.earned)) : null,
        h(
          'div.actions',
          ...o.actions.map((a, i) =>
            button(a.label, {
              cls: `${a.cls ?? (i === 0 ? 'sol' : 'paper')} wide`,
              onTap: () => {
                audio.tap();
                done(a.value);
              },
            }),
          ),
        ),
      ),
    ),
  );
}

export const backBar = (app: App, title: string, onBack: () => void, extra?: HTMLElement): HTMLElement =>
  h(
    'header.topbar',
    button(icon('back'), {
      cls: 'round',
      aria: 'Volver',
      onTap: () => {
        app.stage.audio.back();
        onBack();
      },
    }),
    h('h2', title),
    h('span.grow'),
    extra ?? coins(app.save.data.coins),
  );
