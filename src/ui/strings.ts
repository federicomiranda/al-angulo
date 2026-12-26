import { pick } from '../core/math';

export const ADJ = { left: 'Mover a la izquierda', right: 'Mover a la derecha' };

const CALLS = {
  goal: ['¡GOL!', '¡GOLAZO!', '¡ADENTRO!', '¡GOOOL!'],
  corner: ['¡AL ÁNGULO!', '¡DONDE DUERMEN LAS ARAÑAS!', '¡GOLAZO!'],
  curl: ['¡QUÉ ROSCA!', '¡CON CHANFLE!'],
  save: ['¡LA ATAJÓ!', '¡TAPADÓN!', '¡SE LA SACÓ!'],
  wood: ['¡PALO!', '¡EN EL PALO!'],
  bar: ['¡TRAVESAÑO!'],
  wall: ['¡EN LA BARRERA!', '¡PEGÓ EN LA BARRERA!'],
  over: ['¡A LAS NUBES!', '¡A LA TRIBUNA!'],
  wide: ['¡AFUERA!', '¡POR POCO!'],
  mySave: ['¡LA ATAJASTE!', '¡ENORME, ARQUERO!', '¡TAPADÓN!'],
  myFinger: ['¡CON LA PUNTA DE LOS DEDOS!', '¡VOLASTE!'],
  against: ['GOL DE ELLOS', 'ADENTRO'],
  rivalMiss: ['¡LA TIRÓ AFUERA!', '¡SE LA PERDIÓ!'],
  rivalWood: ['¡EL PALO TE SALVÓ!'],
} as const;

export const call = (k: keyof typeof CALLS): string => pick(CALLS[k]);
