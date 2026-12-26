import { pick } from '../core/math';

export const ADJ = { left: 'Mover a la izquierda', right: 'Mover a la derecha' };

const CALLS = {
  goal: ['¡Golazo!', '¡Adentro!', '¡Gol!'],
  corner: ['¡Al ángulo!', '¡La colgó!'],
  curl: ['¡Qué rosca!', '¡Con chanfle!'],
  chip: ['¡La picó!', '¡Qué clase!'],
  low: ['¡Pegadita al palo!', '¡Rasante!'],
  save: ['¡Atajadón!', '¡Se la sacó!'],
  wood: ['¡Palo!'],
  bar: ['¡Travesaño!'],
  wall: ['¡A la barrera!'],
  block: ['¡La taparon!'],
  over: ['A la tribuna'],
  wide: ['¡Afuera!', 'Por poco'],
  late: ['¡Te la sacaron!'],
  mySave: ['¡Atajadón!', '¡La sacaste!'],
  myFinger: ['¡Con la uña!', '¡Volaste!'],
  against: ['Gol de ellos'],
  rivalMiss: ['¡A la tribuna!', '¡La erró!'],
  rivalWood: ['¡Palo!'],
  header: ['¡De cabeza!', '¡La mandó a guardar!'],
  sudden: ['Muerte súbita'],
} as const;

export const call = (k: keyof typeof CALLS): string => pick(CALLS[k]);
