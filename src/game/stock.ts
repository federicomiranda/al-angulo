import { EXTRAS, type ExtraId } from './data/shop';
import type { Save } from './save';

/** What the player has left of something that gets used up. */
export interface Stock {
  readonly price: number;
  count(): number;
  /** Buys one. Returns the coins that are missing, 0 when it worked. */
  buy(): number;
  spend(): void;
  /** One comes back: the kick it went into no longer counts. */
  refund(): void;
}

/** The guides, and whether they switch themselves on. */
export interface GuideStock extends Stock {
  auto(): boolean;
  setAuto(on: boolean): void;
  /** Nobody has kicked yet with the button in view: it calls for attention. */
  isNew(): boolean;
  notice(): void;
}

export function stockOf(save: Save, id: ExtraId): Stock {
  const { price } = EXTRAS[id];
  return {
    price,
    count: () => save.data[id],
    buy: () => {
      const missing = price - save.data.coins;
      if (missing > 0) return missing;
      save.update((d) => {
        d.coins -= price;
        d[id]++;
      });
      return 0;
    },
    spend: () =>
      save.update((d) => {
        d[id] = Math.max(0, d[id] - 1);
      }),
    refund: () =>
      save.update((d) => {
        d[id]++;
      }),
  };
}

export function guideStock(save: Save): GuideStock {
  const stock = stockOf(save, 'guides');
  /** The last one spent took the automatic mode with it. */
  let ranOut = false;
  const setAuto = (on: boolean): void =>
    save.update((d) => {
      d.autoGuide = on;
    });
  return {
    ...stock,
    spend: () => {
      stock.spend();
      // Nothing bought later is spent without asking again.
      ranOut = save.data.autoGuide && save.data.guides === 0;
      if (ranOut) setAuto(false);
    },
    refund: () => {
      stock.refund();
      if (ranOut) setAuto(true);
      ranOut = false;
    },
    auto: () => save.data.autoGuide && save.data.guides > 0,
    setAuto: (on) => {
      ranOut = false;
      setAuto(on);
    },
    isNew: () => !save.data.seen.guide && save.data.guides > 0,
    notice: () => {
      if (save.data.seen.guide) return;
      save.update((d) => {
        d.seen.guide = true;
      });
    },
  };
}
