import type { App } from '../../app';
import { GOALS } from '../../game/data/goals';
import { LEVELS } from '../../game/data/levels';
import { BALLS, BOOTS, EXTRAS, EXTRA_IDS, KITS, STADIUM_ITEMS, lockerKit, type BallItem, type BootItem, type ExtraId, type KitItem, type StadiumItem } from '../../game/data/shop';
import { FEATS, FEAT_IDS } from '../../game/feats';
import type { Slot } from '../../game/save';
import { SKILLS, SKILL_MAX, SKILL_PRICES } from '../../game/skills';
import { ballIcon } from '../../world/ballSkin';
import { stadiumById } from '../../world/themes';
import { button, h, icon, type ICONS } from '../dom';
import { coins, jersey } from '../widgets';
import { medal } from './daily';

type AnyItem = KitItem | BootItem | BallItem | StadiumItem;
interface Rack {
  slot: Slot;
  label: string;
  icon: keyof typeof ICONS;
  items: readonly AnyItem[];
}
const RACKS: readonly Rack[] = [
  { slot: 'kit', label: 'Casacas', icon: 'shirt', items: KITS },
  { slot: 'boots', label: 'Botines', icon: 'boot', items: BOOTS },
  { slot: 'ball', label: 'Pelotas', icon: 'ball', items: BALLS },
  { slot: 'stadium', label: 'Canchas', icon: 'pitch', items: STADIUM_ITEMS },
];
type Tab = 'mejoras' | Slot | 'vitrina';
const TABS: readonly { id: Tab; label: string; icon: keyof typeof ICONS }[] = [
  { id: 'mejoras', label: 'Mejoras', icon: 'bolt' },
  ...RACKS.map((r) => ({ id: r.slot, label: r.label, icon: r.icon })),
  { id: 'vitrina', label: 'Vitrina', icon: 'cup' },
];

const bootSvg = (color: string): string =>
  `<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M8 8h16c2 9 8 13 18 14 10 1 16 5 16 12v3H8z" fill="${color}" stroke="#1d2f38" stroke-width="4" stroke-linejoin="round"/><path d="M8 37h50" stroke="#fff" stroke-width="5"/><path d="M27 17l6-4M33 21l6-4" stroke="#1d2f38" stroke-width="3.5" stroke-linecap="round"/><path d="M14 42v3M26 42v3M42 42v3M53 42v3" stroke="#1d2f38" stroke-width="4" stroke-linecap="round"/></svg>`;

const stadiumSvg = (id: string): string => {
  const s = stadiumById(id);
  const t = s.theme;
  return `<svg viewBox="0 0 64 48" aria-hidden="true"><rect x="2" y="2" width="60" height="44" rx="9" fill="${t.skyMid}"/><path d="M2 22h60v10H2z" fill="${s.seats[0]}"/><path d="M22 22h20v10H22z" fill="${s.seats[1]}"/><path d="M2 32h60v5a9 9 0 01-9 9H11a9 9 0 01-9-9z" fill="${t.grassLight}"/><path d="M22 37v-9h20v9" fill="none" stroke="#fff" stroke-width="2.5"/><rect x="2" y="2" width="60" height="44" rx="9" fill="none" stroke="#1d2f38" stroke-width="4"/></svg>`;
};

function thumb(slot: Slot, it: AnyItem, team: string): HTMLElement {
  if (slot === 'kit') return jersey(lockerKit(it.id, team), 'big', 10);
  if (slot === 'boots') return h('span.thumb', { html: bootSvg((it as BootItem).color) });
  if (slot === 'ball') return h('span.thumb', h('img', { src: ballIcon((it as BallItem).design), alt: '', draggable: 'false' }));
  return h('span.thumb', { html: stadiumSvg(it.id) });
}

function perks(it: BootItem): string {
  const s = it.stats;
  const parts: string[] = [];
  const pct = (v: number, name: string): void => {
    if (v !== 1) parts.push(`${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)} % ${name}`);
  };
  pct(s.power, 'potencia');
  pct(s.curl, 'comba');
  pct(s.precision, 'control');
  return parts.join(', ');
}

/** Locker room: training, clothes and trophies. The hero on the pitch wears whatever is being looked at. */
export function lockerScreen(app: App): Promise<void> {
  const { save, stage } = app;
  app.toMenu('shop');
  return app.ask<void>((done) => {
    let tab: Tab = 'mejoras';
    let selected = '';
    const purse = h('span');
    const body = h('div.locker-body');
    const tabs = h(
      'div.tabs.icon-tabs',
      { role: 'tablist' },
      ...TABS.map((t) =>
        button([icon(t.icon), t.label], {
          cls: 'tab',
          onTap: () => {
            stage.audio.tick();
            restore();
            tab = t.id;
            if (tab !== 'mejoras' && tab !== 'vitrina') selected = save.data.equipped[tab];
            render(true);
          },
        }),
      ),
    );

    /** Shows the item on the pitch without buying it. */
    const preview = (slot: Slot): void => {
      if (slot === 'kit' || slot === 'boots') app.menu.dress({ ...save.data, equipped: { ...save.data.equipped, [slot]: selected } });
      else if (slot === 'ball') stage.setBall(selected);
      else if (stage.stadium.spec.id !== selected)
        void app.wipe(() => {
          stage.setStadium(selected);
          app.menu.enter(save.data, 'shop', 0);
        });
    };
    const restore = (): void => {
      app.menu.dress(save.data);
      stage.setBall(save.data.equipped.ball);
      if (stage.stadium.spec.id !== save.data.equipped.stadium) {
        stage.setStadium(save.data.equipped.stadium);
        app.menu.enter(save.data, 'shop', 0);
      }
    };
    const party = (): void => {
      stage.audio.coin();
      stage.fx.particles.confetti({ x: 0, y: 0.4, z: 14.5 }, { x: 0, y: 7, z: 0.5 }, 60);
    };
    const pay = (price: number, change: (d: typeof save.data) => void): void => {
      save.update((d) => {
        d.coins -= price;
        change(d);
      });
      party();
      render();
    };
    /** Price tag that buys, or says how far it still is. */
    const buy = (price: number, onBuy: () => void, aria: string): HTMLElement =>
      button([icon('coin'), String(price)], { cls: `buy ${save.data.coins >= price ? 'sol' : 'paper'}`, disabled: save.data.coins < price, aria, onTap: onBuy });

    /** Things that are used up: what they do, how many are left, and one or a handful more. */
    const extra = (id: ExtraId): HTMLElement => {
      const { name, blurb, price, pack } = EXTRAS[id];
      const offer = (n: number, cost: number): HTMLElement =>
        h(
          'div.extra-buy',
          h('small', n === 1 ? (id === 'guides' ? 'Una' : 'Uno') : `Pack de ${n}`),
          buy(
            cost,
            () =>
              pay(cost, (d) => {
                d[id] += n;
                // The next kick shows where they are.
                if (id === 'guides') d.seen.guide = false;
              }),
            `Comprar ${n} de ${name} por ${cost} monedas`,
          ),
        );
      return h(
        'div',
        { class: `skill extra ${id}` },
        h('div.extra-head', icon(id === 'guides' ? 'tracer' : 'rewind', 'extra-icon'), h('div.skill-text', h('strong', name), h('span', blurb)), h('b.stock', { 'aria-label': `Te quedan ${save.data[id]}` }, `×${save.data[id]}`)),
        h('div.extra-shop', offer(1, price), offer(pack.n, pack.price)),
      );
    };

    const training = (): HTMLElement =>
      h(
        'div.training',
        ...SKILLS.map((s) => {
          const level = save.data.skills[s.id];
          const full = level >= SKILL_MAX;
          return h(
            'div.skill',
            h('div.skill-text', h('strong', s.name), h('span', level ? s.gain(level) : s.blurb), h('span.pips', { 'aria-label': `Nivel ${level} de ${SKILL_MAX}` }, ...Array.from({ length: SKILL_MAX }, (_, i) => h('i', { class: i < level ? 'on' : '' })))),
            full
              ? h('span.skill-max', icon('check'), 'Al máximo')
              : buy(
                  SKILL_PRICES[level]!,
                  () =>
                    pay(SKILL_PRICES[level]!, (d) => {
                      d.skills[s.id]++;
                    }),
                  `Subir ${s.name} por ${SKILL_PRICES[level]!} monedas`,
                ),
          );
        }),
        ...EXTRA_IDS.map(extra),
      );

    const cabinet = (): HTMLElement => {
      const { data } = save;
      const { daily } = data;
      const cup = (n: number, what: string, ic: keyof typeof ICONS, cls = ''): HTMLElement => h('div', { class: `trophy ${cls} ${n ? 'on' : ''}`.trim() }, icon(ic), h('b', n.toLocaleString('es-AR')), h('small', what));
      return h(
        'div.cabinet',
        h('div.trophies', cup(data.cups, data.cups === 1 ? 'Copa' : 'Copas', 'cup', 'gold'), cup(data.career?.titles ?? 0, 'Títulos de carrera', 'medal', 'gold'), cup(save.stars, `de ${LEVELS.length * 3} estrellas`, 'star', 'gold')),
        h('h3', 'Récords'),
        h('div.trophies', cup(data.survival.best, 'Muerte Súbita', 'bolt', 'hot'), cup(data.streak, 'Mejor racha', 'flame', 'hot'), cup(daily.best, 'Días seguidos', 'calendar', 'hot')),
        h('h3', 'Goles históricos', h('small', `${daily.won.length} de ${GOALS.length}`)),
        h('div.medals', ...(['oro', 'plata', 'bronce'] as const).map((m) => h('span', medal(m), h('b', daily.medals[m])))),
        h('h3', 'Excelencias'),
        h('ul.feat-list', ...FEAT_IDS.map((f) => h('li', { class: data.feats[f] ? 'on' : '' }, h('b', data.feats[f]), h('span', h('strong', `${FEATS[f].name} ×${FEATS[f].mult}`), FEATS[f].how)))),
        h('p.fine', `${data.stats.goals} goles y ${data.stats.saves} atajadas en total`),
      );
    };

    const rack = (r: Rack): HTMLElement[] => {
      const owned = save.data.owned[r.slot];
      const equipped = save.data.equipped[r.slot];
      const isLocked = (it: AnyItem): boolean => !owned.includes(it.id) && it.stars > save.stars;
      const list = h(
        'div.items',
        { role: 'listbox', 'aria-label': r.label },
        ...r.items.map((it) => {
          const mine = owned.includes(it.id);
          const tag = mine ? (it.id === equipped ? h('span.tag.on', icon('check')) : null) : isLocked(it) ? h('span.tag', icon('star'), it.stars) : h('span.price', it.price);
          const b = button([thumb(r.slot, it, save.data.team), h('small', it.name), tag], {
            cls: `item${it.id === selected ? ' on' : ''}${isLocked(it) ? ' locked' : ''}`,
            onTap: () => {
              stage.audio.tick();
              selected = it.id;
              preview(r.slot);
              render();
            },
          });
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', String(it.id === selected));
          return b;
        }),
      );
      const it = r.items.find((x) => x.id === selected) ?? r.items[0]!;
      const extra = r.slot === 'boots' ? perks(it as BootItem) : '';
      const short = it.price - save.data.coins;
      const missing = it.stars - save.stars;
      let action: HTMLElement;
      if (owned.includes(it.id))
        action =
          it.id === equipped
            ? button('En uso', { cls: 'paper wide', disabled: true, onTap: () => {} })
            : button('Usar', {
                cls: 'pasto wide',
                onTap: () => {
                  save.update((d) => {
                    d.equipped[r.slot] = it.id;
                  });
                  stage.audio.tap();
                  preview(r.slot);
                  render();
                },
              });
      else if (isLocked(it)) action = h('p.locked-note', icon('lock'), `Te ${missing === 1 ? 'falta 1 estrella' : `faltan ${missing} estrellas`} de Tiros Libres`);
      else if (short > 0) action = h('p.locked-note', icon('coin'), `Te ${short === 1 ? 'falta 1 moneda' : `faltan ${short} monedas`}`);
      else
        action = button(['Comprar por ', coins(it.price)], {
          cls: 'sol wide',
          onTap: () => {
            pay(it.price, (d) => {
              d.owned[r.slot].push(it.id);
              d.equipped[r.slot] = it.id;
            });
            preview(r.slot);
          },
        });
      return [list, h('div.item-detail', h('div.item-info', h('strong', it.name), h('span', extra || it.blurb)), action)];
    };

    const render = (fresh = false): void => {
      purse.replaceChildren(coins(save.data.coins));
      [...tabs.children].forEach((el, i) => {
        const on = TABS[i]!.id === tab;
        el.classList.toggle('on', on);
        el.setAttribute('role', 'tab');
        el.setAttribute('aria-selected', String(on));
      });
      const old = body.querySelector('.items');
      const [x, y] = fresh ? [0, 0] : [old?.scrollLeft ?? 0, body.scrollTop];
      const r = RACKS.find((k) => k.slot === tab);
      body.replaceChildren(...(r ? rack(r) : [tab === 'mejoras' ? training() : cabinet()]));
      const list = body.querySelector('.items');
      if (list) list.scrollLeft = x;
      body.scrollTop = y;
      if (fresh && list) list.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    };
    render(true);

    return h(
      'div.locker',
      h(
        'header.topbar',
        button(icon('back'), {
          cls: 'round',
          aria: 'Volver',
          onTap: () => {
            stage.audio.back();
            restore();
            done();
          },
        }),
        h('h2', 'Vestuario'),
        h('span.grow'),
        purse,
      ),
      h('section.sheet', tabs, body),
    );
  });
}
