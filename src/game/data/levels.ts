import type { RingSpec, ShotResult, WallSpec } from '../plays/shoot';

/** What counts towards the objective of a level. */
export type GoalType =
  | 'goles'
  /** 100 per goal, plus the rings and 50 for the top corner. */
  | 'puntos'
  /** Goals through a ring. */
  | 'aros'
  /** Goals with 55 of power or less. */
  | 'suaves'
  /** Goals along the ground. */
  | 'rasantes'
  /** Goals with plenty of curl. */
  | 'roscas';

export interface LevelSpec {
  name: string;
  tip: string;
  /** Ball position: x to the side, z metres from the goal line. */
  x: number;
  z: number;
  kicks: number;
  goal: { type: GoalType; n: number };
  keeper: number;
  wall?: WallSpec;
  /** Metres per second. Positive x blows to the right, positive z against the kicker. */
  wind?: { x: number; z: number };
  rings?: readonly RingSpec[];
  stadium: string;
}

export const SOFT = 0.55;
const LOW = 0.75;
const CURLY = 0.45;

const ring = (x: number, y: number, r: number, points: number, move?: RingSpec['move']): RingSpec => ({ x, y, r, points, move });

export const LEVELS: readonly LevelSpec[] = [
  // 1-6: el potrero. Un truco nuevo por nivel.
  {
    name: 'El primer bochazo',
    tip: 'Tirá para atrás, soltá y elegí dónde pegarle. Sin barrera, alcanza con buscar un palo.',
    x: 0,
    z: 17,
    kicks: 5,
    goal: { type: 'goles', n: 2 },
    keeper: 0.04,
    stadium: 'potrero',
  },
  {
    name: 'Al ras del piso',
    tip: 'Pegale arriba a la pelota y no se levanta. Los aros están pegados al pasto.',
    x: 0,
    z: 17,
    kicks: 6,
    goal: { type: 'aros', n: 2 },
    keeper: 0.05,
    rings: [ring(-2.7, 0.62, 0.6, 100), ring(2.7, 0.62, 0.6, 100)],
    stadium: 'potrero',
  },
  {
    name: 'La primera barrera',
    tip: 'Son dos y no saltan. Pegale abajo a la pelota y pasala por arriba.',
    x: 2.5,
    z: 18.5,
    kicks: 6,
    goal: { type: 'goles', n: 2 },
    keeper: 0.1,
    wall: { count: 2, jump: 0 },
    stadium: 'potrero',
  },
  {
    name: 'Con guante blanco',
    tip: 'La barrera está encima. Entre 40 y 55 de fuerza, bien abajo de la pelota.',
    x: -1,
    z: 17,
    kicks: 6,
    goal: { type: 'suaves', n: 2 },
    keeper: 0.08,
    wall: { count: 3, jump: 0, distance: 6.6 },
    stadium: 'potrero',
  },
  {
    name: 'Por afuera',
    tip: 'Pegale del lado derecho y dobla a la izquierda. Del izquierdo, al revés.',
    x: -6.5,
    z: 18,
    kicks: 6,
    goal: { type: 'goles', n: 2 },
    keeper: 0.14,
    wall: { count: 3, jump: 0 },
    stadium: 'potrero',
  },
  {
    name: 'Arriba vale doble',
    tip: 'Los aros de los ángulos suman cien puntos más que un gol común.',
    x: 3,
    z: 19,
    kicks: 6,
    goal: { type: 'puntos', n: 350 },
    keeper: 0.12,
    wall: { count: 2, jump: 0 },
    rings: [ring(-2.75, 1.78, 0.56, 100), ring(2.75, 1.78, 0.56, 100)],
    stadium: 'potrero',
  },

  // 7-15: el estadio. Barreras que saltan, ángulos cerrados y tiros largos.
  {
    name: 'Ahora saltan',
    tip: 'La barrera salta apenas pateás. Más alta todavía, o por afuera.',
    x: 2,
    z: 20.5,
    kicks: 7,
    goal: { type: 'goles', n: 3 },
    keeper: 0.16,
    wall: { count: 4, jump: 0.22 },
    stadium: 'sol',
  },
  {
    name: 'Por debajo',
    tip: 'Saltan muchísimo. Pegale arriba, bien al ras, y pasa por abajo de los pies.',
    x: 0.5,
    z: 19,
    kicks: 7,
    goal: { type: 'rasantes', n: 2 },
    keeper: 0.14,
    wall: { count: 4, jump: 0.62 },
    stadium: 'sol',
  },
  {
    name: 'El pasillo',
    tip: 'La barrera se partió al medio. Un tiro seco entra justo por el hueco.',
    x: 0,
    z: 21,
    kicks: 7,
    goal: { type: 'goles', n: 3 },
    keeper: 0.2,
    wall: { count: 4, jump: 0.12, gap: 1.5 },
    stadium: 'sol',
  },
  {
    name: 'Pegado a la raya',
    tip: 'Ángulo cerrado por la derecha. Buscá el segundo palo con rosca.',
    x: 12,
    z: 15.5,
    kicks: 7,
    goal: { type: 'goles', n: 2 },
    keeper: 0.18,
    wall: { count: 2, jump: 0.12 },
    stadium: 'sol',
  },
  {
    name: 'El otro costado',
    tip: 'El aro está en el palo más lejano. La rosca hace la mitad del trabajo.',
    x: -12,
    z: 16,
    kicks: 7,
    goal: { type: 'aros', n: 2 },
    keeper: 0.13,
    wall: { count: 2, jump: 0 },
    rings: [ring(2.45, 1.5, 0.78, 100)],
    stadium: 'sol',
  },
  {
    name: 'Casi un córner',
    tip: 'Desde el banderín casi no hay arco. Alta y cerrada, al palo de atrás.',
    x: 15.5,
    z: 8.5,
    kicks: 8,
    goal: { type: 'goles', n: 2 },
    keeper: 0.14,
    wall: { count: 2, jump: 0 },
    stadium: 'sol',
  },
  {
    name: 'Aros locos',
    tip: 'Los aros se mueven. Esperá el momento antes de soltar.',
    x: -3,
    z: 20,
    kicks: 7,
    goal: { type: 'puntos', n: 300 },
    keeper: 0.13,
    wall: { count: 3, jump: 0.2 },
    rings: [ring(-2.2, 1.7, 0.6, 100, { x: 0.8, y: 0, period: 3.6 }), ring(2.5, 1.45, 0.6, 100, { x: 0, y: 0.5, period: 3 })],
    stadium: 'sol',
  },
  {
    name: 'Veintiocho metros',
    tip: 'De lejos hace falta 70 o más. Un poco abajo del centro alcanza.',
    x: 2,
    z: 28,
    kicks: 7,
    goal: { type: 'goles', n: 2 },
    keeper: 0.18,
    wall: { count: 3, jump: 0.2 },
    stadium: 'sol',
  },
  {
    name: 'El muro',
    tip: 'Cinco grandotes. Siempre queda lugar por afuera.',
    x: -4,
    z: 22,
    kicks: 8,
    goal: { type: 'goles', n: 2 },
    keeper: 0.2,
    wall: { count: 5, jump: 0.3 },
    stadium: 'sol',
  },

  // 16-22: el atardecer. Desde acá siempre sopla algo.
  {
    name: 'Sopla el Pampero',
    tip: 'El viento la lleva a la derecha. Apuntá más a la izquierda y dejá que haga el resto.',
    x: 0,
    z: 20,
    kicks: 8,
    goal: { type: 'goles', n: 3 },
    keeper: 0.22,
    wall: { count: 3, jump: 0.2 },
    wind: { x: 6, z: 0 },
    stadium: 'atardecer',
  },
  {
    name: 'De frente al viento',
    tip: 'El viento en contra la frena y la levanta. Fuerte y no tan abajo.',
    x: 2.5,
    z: 18.5,
    kicks: 8,
    goal: { type: 'goles', n: 3 },
    keeper: 0.24,
    wall: { count: 3, jump: 0.18 },
    wind: { x: 0, z: 6 },
    stadium: 'atardecer',
  },
  {
    name: 'Caricia con viento',
    tip: 'Suave, por arriba, y con el viento cruzado empujando a la izquierda.',
    x: -3,
    z: 17,
    kicks: 8,
    goal: { type: 'suaves', n: 2 },
    keeper: 0.2,
    wall: { count: 4, jump: 0.1, distance: 6.8 },
    wind: { x: -4.5, z: 0 },
    stadium: 'atardecer',
  },
  {
    name: 'El que se acuesta',
    tip: 'Uno se acostó atrás de la barrera: por abajo ya no pasa.',
    x: 1,
    z: 19.5,
    kicks: 8,
    goal: { type: 'goles', n: 2 },
    keeper: 0.24,
    wall: { count: 4, jump: 0.4, lying: true },
    wind: { x: 4, z: 0 },
    stadium: 'atardecer',
  },
  {
    name: 'Cruzado y cruzado',
    tip: 'De costado y con viento en contra de la rosca. Dale un poco más.',
    x: 11.5,
    z: 17.5,
    kicks: 8,
    goal: { type: 'puntos', n: 350 },
    keeper: 0.18,
    wall: { count: 3, jump: 0.2 },
    wind: { x: 5.5, z: 0 },
    rings: [ring(-2.55, 1.6, 0.7, 150)],
    stadium: 'atardecer',
  },
  {
    name: 'Abajo y al palo',
    tip: 'Hay un hueco en la barrera y dos aros pegados al pasto. Sumá dos más dos.',
    x: -1.5,
    z: 21,
    kicks: 8,
    goal: { type: 'aros', n: 2 },
    keeper: 0.22,
    wall: { count: 4, jump: 0.1, gap: 1.5 },
    wind: { x: 4, z: 2 },
    rings: [ring(-2.55, 0.64, 0.64, 100), ring(2.55, 0.64, 0.64, 100)],
    stadium: 'atardecer',
  },
  {
    name: 'Viento a favor',
    tip: 'Treinta metros, pero el viento ayuda. Un poco menos de fuerza de lo que pensás.',
    x: 0,
    z: 30,
    kicks: 8,
    goal: { type: 'goles', n: 2 },
    keeper: 0.28,
    wall: { count: 3, jump: 0.28 },
    wind: { x: 2, z: -6 },
    stadium: 'atardecer',
  },

  // 23-30: la caldera. Todo junto.
  {
    name: 'Sudestada',
    tip: 'En contra y cruzado, con aros que se mueven. Tené paciencia.',
    x: 5,
    z: 22,
    kicks: 8,
    goal: { type: 'puntos', n: 400 },
    keeper: 0.21,
    wall: { count: 4, jump: 0.32 },
    wind: { x: -7, z: 4 },
    rings: [ring(-2.55, 1.7, 0.54, 100, { x: 0.5, y: 0.2, period: 3.4 }), ring(2.7, 1.7, 0.52, 150)],
    stadium: 'noche',
  },
  {
    name: 'Contra el banderín',
    tip: 'Tres tapan el primer palo. Pasala por arriba y que la rosca la meta.',
    x: -16,
    z: 8,
    kicks: 9,
    goal: { type: 'goles', n: 2 },
    keeper: 0.26,
    wall: { count: 3, jump: 0.2 },
    wind: { x: 4, z: 0 },
    stadium: 'noche',
  },
  {
    name: 'La muralla partida',
    tip: 'Cinco, un hueco angosto y uno acostado atrás. Por el hueco, pero levantándola un poco.',
    x: 2,
    z: 20,
    kicks: 8,
    goal: { type: 'goles', n: 3 },
    keeper: 0.3,
    wall: { count: 5, jump: 0.28, gap: 1.2, lying: true },
    wind: { x: -5, z: 0 },
    stadium: 'noche',
  },
  {
    name: 'Zona de rosca',
    tip: 'Solo valen los goles con comba. Pegale bien al costado.',
    x: 8,
    z: 21,
    kicks: 9,
    goal: { type: 'roscas', n: 2 },
    keeper: 0.18,
    wall: { count: 5, jump: 0.36 },
    wind: { x: 5, z: 1 },
    stadium: 'noche',
  },
  {
    name: 'Aros al viento',
    tip: 'Dos aros que no paran quietos y un viento que empuja a la derecha.',
    x: -6,
    z: 23,
    kicks: 9,
    goal: { type: 'puntos', n: 400 },
    keeper: 0.2,
    wall: { count: 4, jump: 0.34 },
    wind: { x: 6.5, z: 0 },
    rings: [ring(-2.3, 1.65, 0.62, 100, { x: 0.7, y: 0.2, period: 3.2 }), ring(2.4, 1.6, 0.62, 150, { x: 0.6, y: 0.35, period: 2.8 })],
    stadium: 'noche',
  },
  {
    name: 'Treinta y dos metros',
    tip: 'Desde acá se patea con fe. De 85 para arriba y apenas abajo del centro.',
    x: 0,
    z: 32,
    kicks: 9,
    goal: { type: 'goles', n: 2 },
    keeper: 0.27,
    wall: { count: 4, jump: 0.36 },
    wind: { x: -4, z: 2.5 },
    stadium: 'noche',
  },
  {
    name: 'Todos en contra',
    tip: 'Costado, muralla, uno acostado y viento. Elegí un lugar y no dudes.',
    x: -11.5,
    z: 19,
    kicks: 9,
    goal: { type: 'goles', n: 2 },
    keeper: 0.27,
    wall: { count: 5, jump: 0.42, lying: true },
    wind: { x: -6, z: 3 },
    stadium: 'noche',
  },
  {
    name: 'Al ángulo del siglo',
    tip: 'Todo junto: muralla, viento, un aro que se mueve y el mejor arquero.',
    x: -5,
    z: 24,
    kicks: 9,
    goal: { type: 'puntos', n: 450 },
    keeper: 0.3,
    wall: { count: 5, jump: 0.44, lying: true },
    wind: { x: 5.5, z: 2 },
    rings: [ring(2.8, 1.82, 0.5, 200), ring(-2.4, 1.6, 0.5, 150, { x: 0.7, y: 0.3, period: 2.8 })],
    stadium: 'noche',
  },
];

type Scored = Pick<ShotResult, 'outcome' | 'at' | 'corner' | 'ring' | 'curl' | 'power'>;

const isLow = (r: Scored): boolean => !!r.at && r.at.y < LOW;

/** What a kick adds to the objective. */
export function scoreOf(level: LevelSpec, r: Scored): number {
  if (r.outcome !== 'gol') return 0;
  switch (level.goal.type) {
    case 'goles':
      return 1;
    case 'puntos':
      return 100 + r.ring + (r.corner ? 50 : 0);
    case 'aros':
      return r.ring > 0 ? 1 : 0;
    case 'suaves':
      return r.power <= SOFT + 0.004 ? 1 : 0;
    case 'rasantes':
      return isLow(r) ? 1 : 0;
    case 'roscas':
      return Math.abs(r.curl) >= CURLY ? 1 : 0;
  }
}

/** The most a single kick can add. */
export const bestKick = (level: LevelSpec): number => (level.goal.type === 'puntos' ? 150 + Math.max(0, ...(level.rings ?? []).map((x) => x.points)) : 1);

/** The three stars of a level, each one on its own. They add up between tries. */
export const STAR_PASS = 1;
export const STAR_SPARE = 2;
export const STAR_CLASS = 4;
export const starCount = (mask: number): number => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);

/** Kicks that must be left over for the second star. */
export const spareNeeded = (level: LevelSpec): number => Math.max(2, Math.round(level.kicks * 0.3));

/** Stars of one go at a level. Without the objective there are none. */
export function starsFor(level: LevelSpec, score: number, kicksLeft: number, classy: boolean): number {
  if (score < level.goal.n) return 0;
  return STAR_PASS | (kicksLeft >= spareNeeded(level) ? STAR_SPARE : 0) | (classy ? STAR_CLASS : 0);
}

/** A goal that earns the third star: through the star's own ring, or an excellent one. */
export const isClassy = (r: Pick<ShotResult, 'outcome' | 'star' | 'feats'>): boolean => r.outcome === 'gol' && (r.star || r.feats.length > 0);

/**
 * The ring of the third star, in a top corner. It leaves alone the corners that
 * already have a ring for points: going through one of those is class enough.
 */
export function starRing(i: number): RingSpec | null {
  const level = LEVELS[i]!;
  // Mostly the far post, where there is room. Now and then, the one that hurts.
  const far = level.x === 0 ? (i % 2 ? 1 : -1) : -Math.sign(level.x);
  const first = i % 4 === 3 ? -far : far;
  for (const s of [first, -first]) {
    const x = s * 2.95;
    const taken = level.rings?.some((r) => Math.hypot(r.x - x, r.y - 1.95) < r.r + 0.42 + Math.max(r.move?.x ?? 0, r.move?.y ?? 0));
    if (!taken) return { x, y: 1.95, r: 0.42, points: 0, star: true };
  }
  return null;
}

const NOUNS: Record<GoalType, [string, string]> = {
  goles: ['gol', 'goles'],
  puntos: ['punto', 'puntos'],
  aros: ['gol por el aro', 'goles por los aros'],
  suaves: ['gol suave', 'goles suaves'],
  rasantes: ['gol rasante', 'goles rasantes'],
  roscas: ['gol con rosca', 'goles con rosca'],
};
export const amount = (level: LevelSpec, n: number): string => `${n} ${NOUNS[level.goal.type][n === 1 ? 0 : 1]}`;

const DETAIL: Partial<Record<GoalType, string>> = {
  suaves: ', con 55 de fuerza o menos',
  rasantes: ', bien pegados al piso',
};
export const goalText = (level: LevelSpec): string => `${level.goal.type === 'puntos' ? 'Sumá' : 'Meté'} ${amount(level, level.goal.n)} en ${level.kicks} tiros${DETAIL[level.goal.type] ?? ''}`;

export const spareText = (level: LevelSpec): string => `Que te sobren ${spareNeeded(level)} tiros`;
export const classText = (i: number): string => (starRing(i) ? 'Meté uno por el aro celeste, o un golazo' : 'Meté un golazo: al ángulo, de palo o con rosca');
