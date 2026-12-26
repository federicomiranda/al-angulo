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
}

export interface StadiumSpec {
  id: string;
  name: string;
  blurb: string;
  theme: Theme;
  seats: [string, string, string];
  roof: string;
  /** Rows per stand: behind the goal, sides, far end. */
  rows: [number, number, number];
  barrio: boolean;
}

const DAY: Theme = {
  skyTop: '#2f9bf0',
  skyMid: '#74c9fb',
  horizon: '#d8f3ff',
  sun: '#fff1d2',
  sunPower: 3.1,
  sunDir: [-14, 24, 15],
  hemiSky: '#cfeeff',
  hemiGround: '#d3dcc8',
  hemiPower: 1.25,
  env: 0.55,
  exposure: 1.0,
  grassLight: '#6fc544',
  grassDark: '#55b03a',
  night: false,
  cloud: '#ffffff',
  far: '#7fcf6b',
};

export const STADIUMS: readonly StadiumSpec[] = [
  {
    id: 'sol',
    name: 'Estadio del Sol',
    blurb: 'Siesta, sol y tribuna llena.',
    theme: DAY,
    seats: ['#ff6b57', '#ffd02e', '#2fb8e6'],
    roof: '#ffffff',
    rows: [10, 8, 7],
    barrio: false,
  },
  {
    id: 'potrero',
    name: 'El Potrero',
    blurb: 'Donde empezaron todos.',
    theme: { ...DAY, skyTop: '#46aef5', grassLight: '#86c24a', grassDark: '#74b342', hemiGround: '#d2dcae' },
    seats: ['#e8a25a', '#d98a45', '#f0b56e'],
    roof: '#ff8a5c',
    rows: [4, 3, 3],
    barrio: true,
  },
  {
    id: 'atardecer',
    name: 'Parque Atardecer',
    blurb: 'La hora en que todo sale lindo.',
    theme: {
      skyTop: '#5a55c9',
      skyMid: '#ff9b7d',
      horizon: '#ffdc94',
      sun: '#ffc07a',
      sunPower: 3.3,
      sunDir: [-24, 13, 9],
      hemiSky: '#ffd0c8',
      hemiGround: '#d6b99a',
      hemiPower: 1.15,
      env: 0.5,
      exposure: 1.02,
      grassLight: '#86c04a',
      grassDark: '#69a83f',
      night: false,
      cloud: '#ffd6c2',
      far: '#a7a55e',
    },
    seats: ['#ff7a8a', '#ffb347', '#7f6be0'],
    roof: '#fff0dc',
    rows: [10, 8, 7],
    barrio: false,
  },
  {
    id: 'noche',
    name: 'La Caldera',
    blurb: 'De noche, con las luces prendidas, tiembla.',
    theme: {
      skyTop: '#0c1546',
      skyMid: '#26348c',
      horizon: '#6a5fc4',
      sun: '#f0f5ff',
      sunPower: 3.0,
      sunDir: [-12, 26, 16],
      hemiSky: '#93a4ff',
      hemiGround: '#5a6aa0',
      hemiPower: 0.95,
      env: 0.38,
      exposure: 1.04,
      grassLight: '#58bd52',
      grassDark: '#41a346',
      night: true,
      cloud: '#5c66b8',
      far: '#2c4a78',
    },
    seats: ['#5b5bf0', '#ff5a7a', '#ffc93c'],
    roof: '#2b2f6e',
    rows: [12, 9, 8],
    barrio: false,
  },
];

export const stadiumById = (id: string): StadiumSpec => STADIUMS.find((s) => s.id === id) ?? STADIUMS[0]!;
