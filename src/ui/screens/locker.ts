import type { App } from '../../app';
import { DIVISIONS } from '../../game/career';
import { BALLS, BOOTS, KITS, STADIUM_ITEMS, lockerKit, type BallItem, type BootItem, type KitItem, type StadiumItem } from '../../game/data/shop';
import type { Slot } from '../../game/save';
import { stadiumById } from '../../world/themes';
import { button, h, icon } from '../dom';
import { coins, jersey } from '../widgets';

type AnyItem = KitItem | BootItem | BallItem | StadiumItem;
const TABS: { slot: Slot; label: string; items: readonly AnyItem[] }[] = [
  { slot: 'kit', label: 'Camisetas', items: KITS },
  { slot: 'boots', label: 'Botines', items: BOOTS },
  { slot: 'ball', label: 'Pelotas', items: BALLS },
  { slot: 'stadium', label: 'Canchas', items: STADIUM_ITEMS },
];

const bootSvg = (color: string): string =>
  `<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M8 8h16c2 9 8 13 18 14 10 1 16 5 16 12v3H8z" fill="${color}" stroke="#1d2f38" stroke-width="4" stroke-linejoin="round"/><path d="M8 37h50" stroke="#fff" stroke-width="5"/><path d="M27 17l6-4M33 21l6-4" stroke="#1d2f38" stroke-width="3.5" stroke-linecap="round"/><path d="M14 42v3M26 42v3M42 42v3M53 42v3" stroke="#1d2f38" stroke-width="4" stroke-linecap="round"/></svg>`;

const ballSvg = (b: BallItem): string =>
  `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="${b.design.base}" stroke="#1d2f38" stroke-width="4"/><path d="M24 15l8 6-3 9H19l-3-9z" fill="${b.design.mark}"/><path d="M24 15V6M32 21l9-3M29 30l5 8M19 30l-5 8M16 21l-9-3" stroke="${b.design.style === 'classic' ? b.design.mark : b.design.extra}" stroke-width="3"/></svg>`;

const stadiumSvg = (id: string): string => {
  const s = stadiumById(id);
  const t = s.theme;
  return `<svg viewBox="0 0 64 48" aria-hidden="true"><rect x="2" y="2" width="60" height="44" rx="9" fill="${t.skyMid}"/><path d="M2 22h60v10H2z" fill="${s.seats[0]}"/><path d="M22 22h20v10H22z" fill="${s.seats[1]}"/><path d="M2 32h60v5a9 9 0 01-9 9H11a9 9 0 01-9-9z" fill="${t.grassLight}"/><path d="M22 37v-9h20v9" fill="none" stroke="#fff" stroke-width="2.5"/><rect x="2" y="2" width="60" height="44" rx="9" fill="none" stroke="#1d2f38" stroke-width="4"/></svg>`;
};

function thumb(slot: Slot, it: AnyItem, team: string): HTMLElement {
  if (slot === 'kit') return jersey(lockerKit(it.id, team), 'big', 10);
  if (slot === 'boots') return h('span.thumb', { html: bootSvg((it as BootItem).color) });
  if (slot === 'ball') return h('span.thumb', { html: ballSvg(it as BallItem) });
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
  pct(s.precision, 'precisión');
  return parts.join(', ');
}

/** Locker room. The hero on the pitch wears whatever is being looked at. */
export function lockerScreen(app: App): Promise<void> {
  const { save, stage } = app;
  app.toMenu('shop');
  return app.ask<void>((done) => {
    let tab = TABS[0]!;
    let selected = save.data.equipped.kit;
    const purse = h('span');
    const list = h('div.items', { role: 'listbox', 'aria-label': 'Artículos' });
    const detail = h('div.item-detail');
    const tabs = h(
      'div.tabs',
      { role: 'tablist' },
      ...TABS.map((t) =>
        button(t.label, {
          cls: 'tab',
          onTap: () => {
            stage.audio.tick();
            restore();
            tab = t;
            selected = save.data.equipped[t.slot];
            render();
          },
        }),
      ),
    );

    /** Shows the item on the pitch without buying it. */
    const preview = (): void => {
      if (tab.slot === 'kit' || tab.slot === 'boots') app.menu.dress({ ...save.data, equipped: { ...save.data.equipped, [tab.slot]: selected } });
      else if (tab.slot === 'ball') stage.setBall(selected);
      else if (stage.stadium.spec.id !== selected) void app.wipe(() => {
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

    const render = (): void => {
      purse.replaceChildren(coins(save.data.coins));
      [...tabs.children].forEach((el, i) => {
        const on = TABS[i] === tab;
        el.classList.toggle('on', on);
        el.setAttribute('role', 'tab');
        el.setAttribute('aria-selected', String(on));
      });
      const owned = save.data.owned[tab.slot];
      const equipped = save.data.equipped[tab.slot];
      const scroll = list.scrollLeft;
      list.replaceChildren(
        ...tab.items.map((it) => {
          const mine = owned.includes(it.id);
          const locked = !mine && it.division > save.division;
          const b = button(
            [thumb(tab.slot, it, save.data.team), h('small', it.name), mine ? (it.id === equipped ? h('span.tag.on', icon('check')) : null) : locked ? h('span.tag', icon('lock')) : h('span.price', it.price)],
            {
              cls: `item${it.id === selected ? ' on' : ''}${locked ? ' locked' : ''}`,
              onTap: () => {
                stage.audio.tick();
                selected = it.id;
                preview();
                render();
              },
            },
          );
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', String(it.id === selected));
          return b;
        }),
      );
      list.scrollLeft = scroll;

      const it = tab.items.find((x) => x.id === selected)!;
      const mine = owned.includes(it.id);
      const locked = !mine && it.division > save.division;
      const extra = tab.slot === 'boots' ? perks(it as BootItem) : '';
      let action: HTMLElement;
      if (mine && it.id === equipped) action = button('En uso', { cls: 'paper wide', disabled: true, onTap: () => {} });
      else if (mine)
        action = button('Usar', {
          cls: 'pasto wide',
          onTap: () => {
            save.update((d) => {
              d.equipped[tab.slot] = it.id;
            });
            stage.audio.tap();
            preview();
            render();
          },
        });
      else if (locked) action = h('p.locked-note', icon('lock'), `Se abre al llegar a ${DIVISIONS[it.division]!.name} en la carrera`);
      else {
        const short = it.price - save.data.coins;
        action =
          short > 0
            ? h('p.locked-note', icon('coin'), `Te faltan ${short} monedas`)
            : button(['Comprar por ', coins(it.price)], {
                cls: 'sol wide',
                onTap: () => {
                  save.update((d) => {
                    d.coins -= it.price;
                    d.owned[tab.slot].push(it.id);
                    d.equipped[tab.slot] = it.id;
                  });
                  stage.audio.coin();
                  stage.fx.particles.confetti({ x: 0, y: 0.4, z: 14.5 }, { x: 0, y: 7, z: 0.5 }, 60);
                  preview();
                  render();
                },
              });
      }
      detail.replaceChildren(h('div.item-info', h('strong', it.name), h('span', extra || it.blurb)), action);
    };
    render();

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
      h('section.sheet', tabs, list, detail),
    );
  });
}
