const media = (q: string): boolean => typeof matchMedia === 'function' && matchMedia(q).matches;

/** A finger is the main pointer: hints talk about touching instead of keys. */
export const isTouch = media('(pointer: coarse)');

/** Phones and tablets, also the iPads that introduce themselves as a Mac. */
export function isMobile(nav: { userAgent: string; maxTouchPoints: number }, touch: boolean): boolean {
  const { userAgent: ua, maxTouchPoints } = nav;
  return touch || /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

/** What the device can afford. It is settled before the first frame, not after a slow start. */
export interface Graphics {
  antialias: boolean;
  /** Pixels per CSS pixel, from the best step to the last resort. */
  ratios: readonly number[];
  /** Side of the shadow map, and how soft its edge is. */
  shadow: { size: number; radius: number };
  /** Side of the reflections painted from the sky. */
  env: number;
  /** Share of the seats that are taken, and of the scraps of paper around the pitch. */
  crowd: number;
  /** Clumps of grass near the play. */
  tufts: number;
  /** Pixels per cell of a shirt: for players near the camera and for the rest. */
  cloth: { hero: number; rest: number };
}

/** Steps down in quality: resolution first, detail last. */
export const STEPS = 5;

export function graphicsFor(mobile: boolean, dpr: number): Graphics {
  if (mobile) {
    const top = Math.min(dpr, 1.5);
    return {
      // Up to 3 real pixels per CSS pixel hide the edges, and multisampling is dear on a phone.
      antialias: dpr < 2,
      ratios: [top, 1.25, 1.1, 1, 1].map((r) => Math.min(r, top)),
      shadow: { size: 512, radius: 1.2 },
      env: 128,
      crowd: 0.5,
      tufts: 700,
      cloth: { hero: 8, rest: 5 },
    };
  }
  const top = Math.min(dpr, 2);
  return {
    antialias: true,
    ratios: [1, 0.8, 0.66, 0.55, 0.5].map((k) => Math.max(1, top * k)),
    shadow: { size: 2048, radius: 2 },
    env: 256,
    crowd: 0.9,
    tufts: 2200,
    cloth: { hero: 16, rest: 8 },
  };
}

export const MOBILE = typeof navigator !== 'undefined' && isMobile(navigator, isTouch);
export const GRAPHICS: Graphics = graphicsFor(MOBILE, typeof devicePixelRatio === 'number' ? devicePixelRatio || 1 : 1);
