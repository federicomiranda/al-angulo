import { BAR_Y, POST_R, POST_X } from '../physics/constants';

/** What turns a goal, or a save, into one to remember. */
export type FeatId = 'angulo' | 'palo' | 'rosca' | 'picada' | 'atajadon';

export interface Feat {
  name: string;
  mult: number;
  /** How to get it, for the trophy cabinet. */
  how: string;
}

export const FEATS: Record<FeatId, Feat> = {
  angulo: { name: 'Al Ángulo', mult: 2, how: 'Gol en uno de los dos ángulos de arriba.' },
  palo: { name: 'Palo y Adentro', mult: 3, how: 'Gol que pega en el palo o en el travesaño y entra.' },
  rosca: { name: 'Rosca Pura', mult: 2, how: 'Gol que sale por afuera de la barrera y vuelve.' },
  picada: { name: 'Picada', mult: 2, how: 'Penal picado, suave y al medio.' },
  atajadon: { name: 'Atajadón', mult: 2, how: 'Con la punta de los dedos, contra un palo.' },
};
export const FEAT_IDS = Object.keys(FEATS) as FeatId[];

/** Coins for a plain goal or save. */
export const BASE_COINS = 5;
/** Two or three feats at once multiply each other, up to here. */
export const MAX_MULT = 6;

export const multOf = (feats: readonly FeatId[]): number => Math.min(MAX_MULT, feats.reduce((m, f) => m * FEATS[f].mult, 1));

/** What a kick is worth, with the streak on fire or not. */
export const coinsFor = (feats: readonly FeatId[], fire: boolean): number => BASE_COINS * multOf(feats) * (fire ? 2 : 1);

/** Everything about a kick that has already gone in. */
export interface GoalFacts {
  at: { x: number; y: number } | null;
  /** It touched the frame on its way. */
  wood: boolean;
  penalty: boolean;
  power: number;
  /** Contact point on the ball. */
  strike: { x: number; y: number };
  /** How it went past the wall, if there was one. */
  wall: WallPass | null;
}

export interface WallPass {
  /** Metres from the last player of the wall: positive is daylight. */
  outside: number;
  /** Which end it went around: 1 right, -1 left. */
  side: number;
  /** Metres that the ball ended away from a straight line, positive to the right. */
  bend: number;
}

export const isCorner = (at: { x: number; y: number } | null): boolean => !!at && Math.abs(at.x) > 2.4 && at.y > 1.55;

/** Went past one end of the wall and came back in: no straight ball does that. */
export const aroundWall = (w: WallPass | null): boolean => !!w && w.outside > 0 && w.side * w.bend < -1.3;

export function goalFeats(f: GoalFacts): FeatId[] {
  const out: FeatId[] = [];
  if (f.wood) out.push('palo');
  if (isCorner(f.at)) out.push('angulo');
  if (aroundWall(f.wall)) out.push('rosca');
  if (f.penalty && f.strike.y < -0.5 && f.power <= 0.55 && !!f.at && Math.abs(f.at.x) < 1.3) out.push('picada');
  return out;
}

export interface SaveFacts {
  /** 0..1, how far the keeper had to stretch. */
  stretch: number;
  hands: boolean;
  /** Where the shot was going. */
  target: { x: number; y: number };
}
/** Fingertips, and near a post. */
export const saveFeats = (f: SaveFacts): FeatId[] => (f.hands && f.stretch > 0.6 && Math.abs(f.target.x) > 2.1 ? ['atajadon'] : []);

// Misses -------------------------------------------------------------------------

export interface MissFacts {
  kind: 'palo' | 'travesano' | 'atajada' | 'barrera' | 'afuera';
  /** Where it crossed the goal line, or was going to. */
  at: { x: number; y: number } | null;
  /** Fingertips instead of a clean catch. */
  finger?: boolean;
  /** Height at the wall and height that would have cleared it. */
  height?: number;
  needed?: number;
  power: number;
  strike: { x: number; y: number };
  /** There is someone lying behind the wall. */
  lying?: boolean;
}

export interface Miss {
  title: string;
  note: string;
  /** It was really close: worth telling. */
  near: boolean;
}

const cm = (metres: number): string => {
  const v = Math.round(metres * 100);
  return v >= 100 ? `${(v / 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} m` : `${Math.max(1, v)} cm`;
};

/** Reads a miss and says what was missing, so that the next kick is a better one. */
export function readMiss(f: MissFacts): Miss {
  const { at } = f;
  switch (f.kind) {
    case 'travesano':
      return { title: '¡Travesaño!', note: at && at.y > BAR_Y ? 'Un pelito más abajo y era golazo' : 'Un dedo más abajo y entraba', near: true };
    case 'palo':
      return { title: '¡Palo!', note: at && Math.abs(at.x) < POST_X ? 'Picó en la cara de adentro y se fue' : 'Un pelito más adentro y era golazo', near: true };
    case 'atajada':
      if (f.finger) return { title: 'Te la sacó con la yema', note: at && at.y < 1.2 ? 'Un toque más de altura y no llegaba' : 'Un toque más al palo y no llegaba', near: true };
      if (at && Math.abs(at.x) < 1.4) return { title: 'Al cuerpo del arquero', note: 'Buscale un palo, que lejos no llega', near: false };
      return { title: '¡La atajó!', note: f.power < 0.5 ? 'Con más fuerza no le daba tiempo' : 'Más pegada al palo es imposible', near: false };
    case 'barrera': {
      const short = f.needed !== undefined && f.height !== undefined ? f.needed - f.height : Infinity;
      if (f.lying && f.strike.y > 0.2) return { title: '¡A la barrera!', note: 'Hay uno acostado: por abajo no pasa', near: false };
      if (short < 0.4) return { title: 'Faltó un toque de altura', note: `La barrera la peinó por ${cm(Math.max(0.02, short))}`, near: true };
      if (f.strike.y > -0.42) return { title: '¡A la barrera!', note: 'Pegale más abajo para levantarla, o girá y buscá el costado', near: false };
      return { title: '¡A la barrera!', note: f.power < 0.42 ? 'Le faltó fuerza para pasarla' : 'Un poco más abajo, o rodeala con rosca', near: false };
    }
    case 'afuera': {
      if (!at) return { title: 'Se quedó corta', note: 'Dale más fuerza', near: false };
      // Daylight between the frame and the middle of the ball.
      const over = at.y - (BAR_Y + POST_R);
      const wide = Math.abs(at.x) - (POST_X + POST_R);
      const side = at.x > 0 ? 'derecha' : 'izquierda';
      if (over > 0 && over >= wide) {
        if (over < 0.7) return { title: '¡Uy, por arriba!', note: `Se fue por ${cm(over)}`, near: true };
        return { title: 'A la tribuna', note: 'Menos fuerza, o pegale más cerca del medio', near: false };
      }
      if (wide < 0.7) return { title: '¡Uy, por poco!', note: `Se fue por ${cm(Math.max(0.01, wide))} a la ${side}`, near: true };
      return { title: '¡Afuera!', note: `Se abrió ${cm(wide)} a la ${side}`, near: false };
    }
  }
}
