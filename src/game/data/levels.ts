import type { RingSpec, WallSpec } from '../plays/shoot';

export interface LevelSpec {
  name: string;
  tip: string;
  /** Ball position: x to the side, z metres from the goal line. */
  x: number;
  z: number;
  kicks: number;
  goal: { type: 'goles' | 'puntos'; n: number };
  keeper: number;
  wall?: WallSpec;
  /** Metres per second. Positive x blows to the right. */
  wind?: { x: number; z: number };
  rings?: readonly RingSpec[];
  stadium: string;
}

const ring = (x: number, y: number, r: number, points: number, move?: RingSpec['move']): RingSpec => ({ x, y, r, points, move });

/** Points: 100 per goal, plus rings and 50 for the top corner. */
export const LEVELS: readonly LevelSpec[] = [
  {
    name: 'El primer bochazo',
    tip: 'Sin barrera y de frente. Elegí un palo y deslizá con decisión.',
    x: 0,
    z: 16.5,
    kicks: 5,
    goal: { type: 'goles', n: 2 },
    keeper: 0.05,
    stadium: 'potrero',
  },
  {
    name: 'A los aros',
    tip: 'Los aros de los ángulos valen doble. Levantá el final del trazo.',
    x: 0,
    z: 17.5,
    kicks: 6,
    goal: { type: 'puntos', n: 350 },
    keeper: 0.08,
    rings: [ring(-2.75, 1.78, 0.56, 100), ring(2.75, 1.78, 0.56, 100)],
    stadium: 'potrero',
  },
  {
    name: 'La primera barrera',
    tip: 'Son dos y no saltan. Pasala por arriba o por el costado.',
    x: 3,
    z: 18.5,
    kicks: 6,
    goal: { type: 'goles', n: 3 },
    keeper: 0.14,
    wall: { count: 2, jump: 0 },
    stadium: 'potrero',
  },
  {
    name: 'Con rosca',
    tip: 'Curvá el dedo hacia afuera y volvé: la pelota rodea la barrera.',
    x: -6.5,
    z: 18,
    kicks: 6,
    goal: { type: 'goles', n: 3 },
    keeper: 0.2,
    wall: { count: 3, jump: 0 },
    stadium: 'sol',
  },
  {
    name: 'Ahora saltan',
    tip: 'La barrera salta apenas pateás. Más alto, o bien abierto.',
    x: 2,
    z: 20,
    kicks: 7,
    goal: { type: 'goles', n: 3 },
    keeper: 0.18,
    wall: { count: 4, jump: 0.22 },
    stadium: 'sol',
  },
  {
    name: 'Aros locos',
    tip: 'Los aros se mueven. Medí el tiempo antes de soltar.',
    x: -3,
    z: 19,
    kicks: 7,
    goal: { type: 'puntos', n: 500 },
    keeper: 0.24,
    wall: { count: 3, jump: 0.22 },
    rings: [ring(-2.2, 1.7, 0.52, 100, { x: 0.8, y: 0, period: 3.4 }), ring(2.5, 1.45, 0.52, 100, { x: 0, y: 0.5, period: 2.8 })],
    stadium: 'sol',
  },
  {
    name: 'Sopla el Pampero',
    tip: 'El viento empuja a la derecha. Apuntá más a la izquierda.',
    x: 0,
    z: 21,
    kicks: 7,
    goal: { type: 'goles', n: 3 },
    keeper: 0.28,
    wall: { count: 3, jump: 0.25 },
    wind: { x: 7, z: 0 },
    stadium: 'atardecer',
  },
  {
    name: 'De costado',
    tip: 'Ángulo cerrado: buscá el segundo palo con comba.',
    x: 11,
    z: 17,
    kicks: 7,
    goal: { type: 'goles', n: 3 },
    keeper: 0.28,
    wall: { count: 3, jump: 0.16 },
    stadium: 'atardecer',
  },
  {
    name: 'Cinco grandotes',
    tip: 'Barrera de cinco que salta mucho. Hay lugar por afuera.',
    x: -4,
    z: 22,
    kicks: 8,
    goal: { type: 'goles', n: 3 },
    keeper: 0.3,
    wall: { count: 5, jump: 0.34 },
    stadium: 'atardecer',
  },
  {
    name: 'Sudestada',
    tip: 'Viento en contra y cruzado. Dale con fuerza.',
    x: 5,
    z: 22,
    kicks: 8,
    goal: { type: 'puntos', n: 550 },
    keeper: 0.38,
    wall: { count: 4, jump: 0.36 },
    wind: { x: -8, z: 4 },
    rings: [ring(-2.6, 1.75, 0.5, 100, { x: 0.5, y: 0.25, period: 3 }), ring(2.8, 1.8, 0.48, 150)],
    stadium: 'noche',
  },
  {
    name: 'Desde el medio de la calle',
    tip: 'Treinta metros. Potencia en la zona verde y a creer.',
    x: 1,
    z: 29,
    kicks: 8,
    goal: { type: 'goles', n: 3 },
    keeper: 0.38,
    wall: { count: 4, jump: 0.4 },
    wind: { x: 4, z: -2 },
    stadium: 'noche',
  },
  {
    name: 'Al ángulo del siglo',
    tip: 'Todo junto: barrera, viento, aro móvil y el mejor arquero.',
    x: -7,
    z: 24,
    kicks: 9,
    goal: { type: 'puntos', n: 700 },
    keeper: 0.46,
    wall: { count: 5, jump: 0.48 },
    wind: { x: 6, z: 1 },
    rings: [ring(2.85, 1.86, 0.46, 200), ring(-2.4, 1.6, 0.46, 150, { x: 0.7, y: 0.3, period: 2.6 })],
    stadium: 'noche',
  },
];

/** One star for passing, more for passing with room to spare. */
export function starsFor(level: LevelSpec, score: number, kicksLeft: number): number {
  if (score < level.goal.n) return 0;
  const spare = kicksLeft / level.kicks;
  return spare >= 0.33 ? 3 : spare >= 0.14 ? 2 : 1;
}
