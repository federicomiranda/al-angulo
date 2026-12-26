import { pick } from '../core/math';
import { FEATS, type FeatId } from '../game/feats';

export const ADJ = { left: 'Girar la vista a la izquierda', right: 'Girar la vista a la derecha' };

const CALLS = {
  goal: ['¡Golazo!', '¡Adentro!', '¡Gol!'],
  curl: ['¡Con chanfle!', '¡Qué comba!'],
  chip: ['¡Con clase!', '¡De emboquillada!'],
  low: ['¡Pegadita al palo!', '¡Rasante!'],
  block: ['¡La taparon!'],
  late: ['¡Te la sacaron!'],
  mySave: ['¡La sacaste!', '¡Es tuya!', '¡Atajada!'],
  myFinger: ['¡Con la uña!', '¡Volaste!'],
  against: ['Gol de ellos'],
  rivalMiss: ['¡A la tribuna!', '¡La erró!'],
  rivalWood: ['¡Palo!'],
  header: ['¡De cabeza!', '¡La mandó a guardar!'],
  sudden: ['Muerte súbita'],
} as const;

export const call = (k: keyof typeof CALLS): string => pick(CALLS[k]);

/** Shouts for the goals and saves that deserve one. */
const FEAT_CALLS: Record<FeatId, readonly string[]> = {
  angulo: ['¡Al ángulo!', '¡La colgó del ángulo!', '¡Le sacó las telarañas!'],
  palo: ['¡Palo y adentro!'],
  rosca: ['¡Qué comba!', '¡Dobló la esquina!'],
  picada: ['¡La picó!', '¡Picadita de crack!'],
  atajadon: ['¡Atajadón!', '¡Con la yema!'],
};

/** The best of them gives the shout. Two at once have their own. */
export function featCall(feats: readonly FeatId[]): string {
  if (feats.includes('angulo') && feats.includes('palo')) return '¡Palo, ángulo y adentro!';
  if (feats.includes('angulo') && feats.includes('rosca')) return '¡Rosca al ángulo!';
  const best = [...feats].sort((a, b) => FEATS[b].mult - FEATS[a].mult)[0];
  return best ? pick(FEAT_CALLS[best]) : call('goal');
}
