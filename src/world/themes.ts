export interface Theme {
  skyTop: string;
  skyMid: string;
  horizon: string;
  sun: string;
  sunPower: number;
  /** Direction the light comes from. */
  sunDir: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiPower: number;
  env: number;
  exposure: number;
  grassLight: string;
  grassDark: string;
  night: boolean;
  cloud: string;
  far: string;
  /** Metres where the haze starts and where it swallows everything. */
  haze: [number, number];
}

export interface StadiumSpec {
  id: string;
  name: string;
  blurb: string;
  theme: Theme;
  /** Seats, concrete and roof: always quieter than the pitch. */
  seats: [string, string];
  walls: string;
  roof: string;
  /** Rows per stand: behind the goal, sides, far end. */
  rows: [number, number, number];
  barrio: boolean;
}

const DAY: Theme = {
  skyTop: '#4f97cf',
  skyMid: '#9ccbe6',
  horizon: '#d9e6e6',
  sun: '#ffe8c6',
  sunPower: 2.4,
  sunDir: [-13, 22, 14],
  hemiSky: '#d5e6f2',
  hemiGround: '#b0adab',
  hemiPower: 1.25,
  env: 0.42,
  exposure: 1.0,
  grassLight: '#3f9152',
  grassDark: '#348146',
  night: false,
  cloud: '#f4f7f7',
  far: '#7d9f8b',
  haze: [20, 175],
};

export const STADIUMS: readonly StadiumSpec[] = [
  {
    id: 'sol',
    name: 'Estadio del Sol',
    blurb: 'Siesta, sol y tribuna llena.',
    theme: DAY,
    seats: ['#5a6c7b', '#526372'],
    walls: '#8b979e',
    roof: '#717f89',
    rows: [9, 7, 7],
    barrio: false,
  },
  {
    id: 'potrero',
    name: 'El Potrero',
    blurb: 'Donde empezaron todos.',
    theme: { ...DAY, skyTop: '#5d9fcf', horizon: '#e2e4d8', grassLight: '#5f8f4a', grassDark: '#558342', hemiGround: '#b8ad98', far: '#8f9f7c' },
    seats: ['#77695c', '#6e6054'],
    walls: '#a0978a',
    roof: '#8d7a6c',
    rows: [4, 3, 3],
    barrio: true,
  },
  {
    id: 'atardecer',
    name: 'Parque Atardecer',
    blurb: 'La hora en que todo sale lindo.',
    theme: {
      skyTop: '#5f6a9f',
      skyMid: '#d9a08f',
      horizon: '#efcf9f',
      sun: '#ffbe85',
      sunPower: 2.75,
      sunDir: [-23, 13, 10],
      hemiSky: '#d9c3cf',
      hemiGround: '#a8978a',
      hemiPower: 1.15,
      env: 0.38,
      exposure: 1.0,
      grassLight: '#4c8a4a',
      grassDark: '#3f7a40',
      night: false,
      cloud: '#eec7b2',
      far: '#978a78',
      haze: [20, 165],
    },
    seats: ['#6b6275', '#62596c'],
    walls: '#998d92',
    roof: '#7b7180',
    rows: [9, 7, 7],
    barrio: false,
  },
  {
    id: 'noche',
    name: 'La Caldera',
    blurb: 'De noche, con las luces prendidas, tiembla.',
    theme: {
      skyTop: '#0b1430',
      skyMid: '#1a2850',
      horizon: '#34436f',
      sun: '#eef3ff',
      sunPower: 2.6,
      sunDir: [-11, 24, 15],
      hemiSky: '#8c9dd0',
      hemiGround: '#5b6680',
      hemiPower: 1.0,
      env: 0.32,
      exposure: 1.02,
      grassLight: '#33864f',
      grassDark: '#2a7544',
      night: true,
      cloud: '#3f4b78',
      far: '#26375a',
      haze: [26, 190],
    },
    seats: ['#36436a', '#2f3b5f'],
    walls: '#4c587c',
    roof: '#2a3455',
    rows: [11, 8, 8],
    barrio: false,
  },
];

export const stadiumById = (id: string): StadiumSpec => STADIUMS.find((s) => s.id === id) ?? STADIUMS[0]!;
