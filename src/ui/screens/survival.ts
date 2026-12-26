import type { App } from '../../app';
import type { Miss } from '../../game/feats';
import { button, h, icon } from '../dom';
import { coins } from '../widgets';

/** End of the endless run: the number, the record and a rematch one tap away. */
export function survivalEnd(app: App, o: { goals: number; record: number; coins: number; miss: Miss | null }): Promise<'again' | 'menu'> {
  const { audio } = app.stage;
  const beaten = o.goals > o.record;
  if (beaten) audio.fanfare();
  const best = Math.max(o.record, o.goals);
  const short = best - o.goals;
  return app.ask((done) =>
    h(
      `div.modal.result${beaten ? '.win' : ''}`,
      { role: 'dialog', 'aria-label': 'Fin de la racha' },
      h(
        'div.card.center.run-end',
        h('p.run-why', o.miss?.title ?? 'Se cortó la racha'),
        h('div.run-count', h('b', o.goals), h('span', o.goals === 1 ? 'gol seguido' : 'goles seguidos')),
        h(`p.run-record${beaten ? '.on' : ''}`, icon('cup'), beaten ? '¡Nuevo récord personal!' : `Récord personal: ${best}`),
        beaten || !best ? null : h('p.fine', short === 0 ? 'Igualaste tu récord. Uno más y lo rompías.' : `Te ${short === 1 ? 'faltó 1 gol' : `faltaron ${short} goles`} para igualarlo.`),
        o.coins ? h('div.earned', h('span', 'Juntaste'), coins(o.coins)) : null,
        h(
          'div.actions',
          button([icon('retry'), 'Revancha'], {
            cls: 'sol wide rematch',
            onTap: () => {
              audio.tap();
              done('again');
            },
          }),
          button('Volver al menú', {
            cls: 'link',
            onTap: () => {
              audio.back();
              done('menu');
            },
          }),
        ),
      ),
    ),
  );
}
