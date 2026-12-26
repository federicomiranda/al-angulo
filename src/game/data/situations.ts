import type { WallSpec } from '../plays/shoot';

export interface Spot {
  x: number;
  z: number;
}

/** What a defender does while the pass is being chosen. */
export type GuardRole =
  /** Holds the line and drops back a little. */
  | 'linea'
  /** Sticks to the runner. */
  | 'marca'
  /** Runs at whoever has the ball: this is the clock of every pass in open play. */
  | 'presiona';

export interface GuardSpec extends Spot {
  role: GuardRole;
  /** Only shows up from this AI level (0..1) on. */
  from?: number;
}

/** How the move ends when the pass arrives. */
export type Finish =
  /** A couple of touches and then the shot. */
  | 'control'
  /** Straight at goal, with very little time. */
  | 'primera'
  /** A cross to be headed; a low ball becomes a first-time shot. */
  | 'cabeza'
  /** The team-mate lays it back and the passer shoots. */
  | 'pared';

export interface PassPlan {
  kind: 'pase';
  ball: Spot;
  /** A dead ball: nobody comes to take it away, so there is no hurry. */
  still?: boolean;
  /** The passer moves with the ball towards this point, in m/s. */
  carry?: Spot & { speed: number };
  runner: {
    from: Spot;
    path: readonly Spot[];
    speed: number;
  };
  guards: readonly GuardSpec[];
  finish: Finish;
  /** Where the passer gets the ball back in a one-two. */
  back?: Spot;
  height: number;
  /** Metres from the ball to the camera, when the stands are close. */
  camera?: number;
  /** The keeper comes out in the finish, in m/s. */
  rush?: number;
  cue: string;
}

export interface ShotPlan {
  kind: 'tiro';
  ball: Spot;
  penalty?: boolean;
  /** Extra players come with the difficulty of the match. */
  wall?: WallSpec;
  adjust?: number;
  /** Seconds before someone gets there. */
  clock?: number;
  rush?: number;
}

export interface SavePlan {
  kind: 'atajar';
}

export interface Situation {
  id: string;
  name: string;
  tip: string;
  /** First division where it appears. */
  tier: number;
  play: PassPlan | ShotPlan | SavePlan;
}

/*
 * Everything is drawn attacking the goal at z = 0, with the ball on the right
 * (+x). Half of the times the game deals the mirror image.
 */
export const SITUATIONS: readonly Situation[] = [
  // Pases por abajo ---------------------------------------------------------------
  {
    id: 'filtrado',
    name: 'Pase filtrado',
    tip: 'Rasante y al claro: que la agarre corriendo.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 3, z: 24.1 },
      runner: { from: { x: -5.2, z: 19.9 }, path: [{ x: -4.2, z: 16.3 }, { x: -1.8, z: 9.3 }], speed: 4.8 },
      guards: [
        { x: -1.6, z: 17, role: 'linea' },
        { x: 4.2, z: 16.6, role: 'linea' },
        { x: -7.6, z: 16.8, role: 'marca', from: 0.4 },
        { x: 0.8, z: 19.9, role: 'linea', from: 0.6 },
        { x: 3.6, z: 18.4, role: 'presiona' },
      ],
      finish: 'control',
      height: 5.4,
      cue: 'Al claro, delante de tu compañero',
    },
  },
  {
    id: 'centrales',
    name: 'Entre los centrales',
    tip: 'Los centrales quedaron abiertos. Metela justo por el medio.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: -1.2, z: 23.1 },
      runner: { from: { x: 6, z: 18.9 }, path: [{ x: 4.4, z: 16.1 }, { x: 0.2, z: 9.2 }], speed: 5.2 },
      guards: [
        { x: -3.2, z: 16.2, role: 'linea' },
        { x: 2.9, z: 15.9, role: 'linea' },
        { x: 8, z: 16.2, role: 'marca', from: 0.35 },
        { x: -4.8, z: 18.2, role: 'presiona' },
      ],
      finish: 'control',
      height: 5.4,
      cue: 'Partí la defensa al medio',
    },
  },
  {
    id: 'lateral',
    name: 'Dos contra uno por afuera',
    tip: 'Esperá que te salga el defensor y dásela al que pasa por afuera.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 1.6, z: 21.9 },
      carry: { x: 2.6, z: 17.2, speed: 2.4 },
      runner: { from: { x: 6.8, z: 24.1 }, path: [{ x: 9.6, z: 18.3 }, { x: 9, z: 12.4 }, { x: 6.6, z: 8.4 }], speed: 6.1 },
      guards: [
        { x: 4.4, z: 14.2, role: 'presiona' },
        { x: -2.2, z: 11.2, role: 'linea' },
        { x: 3.2, z: 9.2, role: 'linea', from: 0.25 },
        { x: -4.6, z: 15.7, role: 'linea', from: 0.45 },
        { x: 11.4, z: 13.9, role: 'marca', from: 0.7 },
      ],
      finish: 'control',
      height: 5.2,
      cue: 'Por afuera, al que te pasa por al lado',
    },
  },
  {
    id: 'entrelineas',
    name: 'Entre líneas',
    tip: 'Se descolgó en la zona de los volantes. Dásela al pie y firme.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: -5, z: 25.1 },
      runner: { from: { x: 6.4, z: 19.3 }, path: [{ x: 3.4, z: 15.6 }, { x: 0.8, z: 13.2 }], speed: 3.8 },
      guards: [
        { x: -2.4, z: 20, role: 'linea' },
        { x: 3, z: 19.5, role: 'linea' },
        { x: 0.6, z: 10.8, role: 'linea' },
        { x: 5.8, z: 11.4, role: 'marca', from: 0.4 },
        { x: -6.2, z: 19.8, role: 'presiona' },
      ],
      finish: 'control',
      height: 5.6,
      cue: 'Entre los dos volantes, fuerte y al pie',
    },
  },
  {
    id: 'pared',
    name: 'Pared en la medialuna',
    tip: 'Tocá al pivote, picá y pegale de primera a la devolución.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 4, z: 22.5 },
      runner: { from: { x: -2.6, z: 17.1 }, path: [{ x: -1, z: 15.5 }], speed: 2.6 },
      guards: [
        { x: -1.4, z: 13.2, role: 'marca' },
        { x: 5, z: 15.8, role: 'presiona' },
        { x: 6.4, z: 12.1, role: 'linea', from: 0.25 },
        { x: -5, z: 18.2, role: 'linea', from: 0.35 },
      ],
      finish: 'pared',
      back: { x: 3.6, z: 14.2 },
      height: 4.8,
      cue: 'Al pie del pivote, que te la devuelve',
    },
  },
  {
    id: 'centroatras',
    name: 'Centro atrás',
    tip: 'Llegaste al fondo. Rasante para el que viene de frente.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 13.5, z: 4 },
      runner: { from: { x: 1.4, z: 21 }, path: [{ x: 1.2, z: 11 }], speed: 5 },
      guards: [
        { x: 7.2, z: 1.8, role: 'presiona' },
        { x: 5.4, z: 5.4, role: 'linea' },
        { x: 0.6, z: 5.6, role: 'linea' },
        { x: 6.8, z: 11.6, role: 'linea', from: 0.35 },
        { x: -2.4, z: 11.4, role: 'marca', from: 0.55 },
      ],
      finish: 'primera',
      height: 4.6,
      cue: 'Para atrás, al que llega de frente',
    },
  },
  {
    id: 'rasante',
    name: 'Centro rasante',
    tip: 'Fuerte y al ras, entre el arquero y los centrales.',
    tier: 2,
    play: {
      kind: 'pase',
      ball: { x: 17, z: 9 },
      runner: { from: { x: -3, z: 16 }, path: [{ x: -1.4, z: 6 }], speed: 5.8 },
      guards: [
        { x: 8.6, z: 12, role: 'linea' },
        { x: 6.6, z: 5, role: 'linea' },
        { x: 2.4, z: 9.4, role: 'linea' },
        { x: -3.6, z: 9.6, role: 'marca' },
        { x: 10, z: 4.4, role: 'presiona' },
      ],
      finish: 'primera',
      height: 4.6,
      cue: 'Al ras, a la carrera del nueve',
    },
  },

  // Contras -------------------------------------------------------------------------
  {
    id: 'dosuno',
    name: 'Contragolpe de a dos',
    tip: 'Queda un solo defensor. Esperalo y soltala a tiempo.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 3.2, z: 26.4 },
      carry: { x: 2.4, z: 17.4, speed: 4.1 },
      runner: { from: { x: -4.4, z: 23.3 }, path: [{ x: -4.2, z: 17.4 }, { x: -2.6, z: 9 }], speed: 4.9 },
      guards: [
        { x: 0.4, z: 16, role: 'presiona' },
        { x: 0.6, z: 11.1, role: 'linea', from: 0.35 },
        { x: -7.4, z: 24.4, role: 'marca', from: 0.62 },
      ],
      finish: 'control',
      height: 5,
      rush: 1.6,
      cue: 'Pasásela antes de que te cierren',
    },
  },
  {
    id: 'contra',
    name: 'Contra larga',
    tip: 'Campo abierto. Adelantásela y que corra.',
    tier: 2,
    play: {
      kind: 'pase',
      ball: { x: -5, z: 29.2 },
      carry: { x: -3.8, z: 22.3, speed: 4.2 },
      runner: { from: { x: 3.4, z: 24.9 }, path: [{ x: 4.4, z: 18.5 }, { x: 2.8, z: 9.5 }], speed: 5.1 },
      guards: [
        { x: 0.2, z: 24.6, role: 'linea' },
        { x: -3.6, z: 20.6, role: 'presiona' },
        { x: 2.4, z: 17.8, role: 'linea' },
        { x: 7, z: 25.5, role: 'marca', from: 0.5 },
      ],
      finish: 'control',
      height: 5.6,
      rush: 2,
      cue: 'Al vacío, por delante del puntero',
    },
  },

  // Por arriba ------------------------------------------------------------------------
  {
    id: 'espalda',
    name: 'Pelotazo a la espalda',
    tip: 'La línea está adelantada. Pegale abajo y pasala por arriba.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: -2.6, z: 30.2 },
      runner: { from: { x: 4.4, z: 23.5 }, path: [{ x: 4.2, z: 19.6 }, { x: 2.4, z: 9.1 }], speed: 5.3 },
      guards: [
        { x: 1.6, z: 26, role: 'linea' },
        { x: -3.4, z: 21.3, role: 'linea' },
        { x: 1.4, z: 20.9, role: 'linea' },
        { x: 6.6, z: 21.3, role: 'linea', from: 0.3 },
        { x: -4.6, z: 24.8, role: 'presiona' },
      ],
      finish: 'control',
      height: 6,
      rush: 1.4,
      cue: 'Por arriba de la línea, al espacio',
    },
  },
  {
    id: 'cambio',
    name: 'Cambio de frente',
    tip: 'Del otro lado está solo. Cruzala por arriba del que presiona.',
    tier: 1,
    play: {
      kind: 'pase',
      ball: { x: 15, z: 26 },
      runner: { from: { x: -12, z: 21.8 }, path: [{ x: -11.4, z: 16.9 }, { x: -8.6, z: 12 }], speed: 4.2 },
      guards: [
        { x: 6.4, z: 24.4, role: 'linea' },
        { x: 10.2, z: 20.9, role: 'presiona' },
        { x: 2, z: 20.4, role: 'linea' },
        { x: -4, z: 16.6, role: 'linea' },
        { x: -9.4, z: 13.4, role: 'marca', from: 0.55 },
      ],
      finish: 'control',
      height: 6,
      cue: 'Larga y alta, al que está solo',
    },
  },
  {
    id: 'segundopalo',
    name: 'Centro al segundo palo',
    tip: 'Desde la punta, con comba, para el que entra atrás de todos.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 19, z: 13 },
      runner: { from: { x: -7.4, z: 14 }, path: [{ x: -5.4, z: 9.6 }, { x: -2.6, z: 5.6 }], speed: 4.6 },
      guards: [
        { x: 9.4, z: 12.6, role: 'linea' },
        { x: 3.6, z: 6, role: 'linea' },
        { x: 0.2, z: 7.4, role: 'linea' },
        { x: -4, z: 8.4, role: 'marca', from: 0.4 },
        { x: 11.4, z: 8.4, role: 'presiona' },
      ],
      finish: 'cabeza',
      height: 4.6,
      cue: 'Al segundo palo, por arriba de los centrales',
    },
  },
  {
    id: 'faltacostado',
    name: 'Tiro libre con centro',
    tip: 'Todos adentro. Un centro cerrado y que la cabecee el diez.',
    tier: 0,
    play: {
      kind: 'pase',
      ball: { x: 16, z: 21.2 },
      still: true,
      runner: { from: { x: -2.6, z: 16 }, path: [{ x: -1, z: 6.8 }], speed: 4.6 },
      guards: [
        { x: 7.6, z: 18.8, role: 'linea' },
        { x: 4.4, z: 12.5, role: 'linea' },
        { x: 1.4, z: 12, role: 'linea' },
        { x: -3.4, z: 12.3, role: 'marca', from: 0.3 },
        { x: 7.4, z: 12.7, role: 'linea', from: 0.5 },
      ],
      finish: 'cabeza',
      height: 4.8,
      cue: 'Al punto penal, por arriba de la línea',
    },
  },
  {
    id: 'corner',
    name: 'Córner al primer palo',
    tip: 'Tensa y con comba: la peina el que ataca el primer palo.',
    tier: 1,
    play: {
      kind: 'pase',
      ball: { x: 27.4, z: 0.6 },
      still: true,
      runner: { from: { x: 2, z: 12.5 }, path: [{ x: 3.6, z: 5.2 }], speed: 4.6 },
      guards: [
        { x: 16.8, z: 5.2, role: 'linea' },
        { x: 1, z: 4.6, role: 'linea' },
        { x: -2.4, z: 5.4, role: 'linea' },
        { x: 0.8, z: 9.6, role: 'marca' },
        { x: 6.4, z: 3, role: 'linea', from: 0.55 },
      ],
      finish: 'cabeza',
      height: 3.9,
      camera: 4.4,
      cue: 'Al primer palo, a la altura de la cabeza',
    },
  },
  {
    id: 'cornerlargo',
    name: 'Córner pasado',
    tip: 'Pasate a todos y buscá al que entra por atrás.',
    tier: 3,
    play: {
      kind: 'pase',
      ball: { x: 27.4, z: 0.6 },
      still: true,
      runner: { from: { x: -9, z: 13 }, path: [{ x: -4, z: 6.2 }], speed: 4.8 },
      guards: [
        { x: 16.4, z: 5, role: 'linea' },
        { x: 4.6, z: 4, role: 'linea' },
        { x: 1.4, z: 5.4, role: 'linea' },
        { x: -1.8, z: 5, role: 'linea' },
        { x: -6, z: 8.6, role: 'marca', from: 0.55 },
      ],
      finish: 'cabeza',
      height: 4.1,
      camera: 4.4,
      cue: 'Larga, por atrás de todos',
    },
  },

  // Remates ------------------------------------------------------------------------------
  {
    id: 'frontal',
    name: 'Tiro libre frontal',
    tip: 'La barrera está armada. Por arriba o con rosca.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 1.6, z: 19 }, wall: { count: 3, jump: 0.1 }, adjust: 1.2 },
  },
  {
    id: 'esquinado',
    name: 'Tiro libre esquinado',
    tip: 'Desde el costado conviene buscar el segundo palo.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 10.5, z: 18 }, wall: { count: 2, jump: 0.1 }, adjust: 1.2 },
  },
  {
    id: 'lejano',
    name: 'Tiro libre de lejos',
    tip: 'Casi treinta metros. Fuerza y al ángulo.',
    tier: 1,
    play: { kind: 'tiro', ball: { x: -3, z: 27.5 }, wall: { count: 2, jump: 0.2 }, adjust: 1.2 },
  },
  {
    id: 'manoamano',
    name: 'Mano a mano',
    tip: 'El arquero te sale. Picala o cruzala rápido.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: -3.4, z: 17 }, clock: 4.4, rush: 1.5 },
  },
  {
    id: 'rebote',
    name: 'Rebote en la medialuna',
    tip: 'Quedó picando. Pegale entre los que se tiran a tapar.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 2, z: 19.5 }, wall: { count: 2, jump: 0, distance: 5.4, gap: 1.5 }, clock: 4.6 },
  },
  {
    id: 'cruzada',
    name: 'Definición cruzada',
    tip: 'Ángulo cerrado: buscá el palo más lejano.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 8.4, z: 10 }, clock: 4.4 },
  },
  {
    id: 'penal',
    name: '¡Penal para vos!',
    tip: 'Todo el estadio te mira.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 0, z: 11 }, penalty: true },
  },
  {
    id: 'atajar',
    name: 'Penal en contra',
    tip: 'Ahora te toca el arco.',
    tier: 0,
    play: { kind: 'atajar' },
  },
];

/** The last play of every match, in stoppage time. */
export const CLIMAX: readonly Situation[] = [
  {
    id: 'faltafinal',
    name: 'Tiro libre en el descuento',
    tip: 'No hay tiempo para más. Es ésta.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: -4.6, z: 20.5 }, wall: { count: 3, jump: 0.15 }, adjust: 1.2 },
  },
  {
    id: 'faltafinalcerca',
    name: 'Falta al borde del área',
    tip: 'Cerquita y con la barrera encima: suave y por arriba.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 3.4, z: 17.4 }, wall: { count: 3, jump: 0.1 }, adjust: 1.2 },
  },
  {
    id: 'penalfinal',
    name: 'Penal en el descuento',
    tip: 'La última del partido, desde los once metros.',
    tier: 0,
    play: { kind: 'tiro', ball: { x: 0, z: 11 }, penalty: true },
  },
];

const flip = <T extends Spot>(p: T): T => ({ ...p, x: -p.x });

/** Mirror image of a situation, so each one is really two. */
export function mirrored(s: Situation): Situation {
  const { play } = s;
  if (play.kind === 'atajar') return s;
  if (play.kind === 'tiro') return { ...s, play: { ...play, ball: flip(play.ball) } };
  return {
    ...s,
    play: {
      ...play,
      ball: flip(play.ball),
      ...(play.carry ? { carry: flip(play.carry) } : {}),
      ...(play.back ? { back: flip(play.back) } : {}),
      runner: { ...play.runner, from: flip(play.runner.from), path: play.runner.path.map(flip) },
      guards: play.guards.map(flip),
    },
  };
}
