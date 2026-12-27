import { Group, Sprite } from 'three';
import { Toy, randomLook } from '../actors/toy';
import { Threat } from '../fx/threat';
import { Papelitos } from '../world/papelitos';
import { glow } from '../world/stadium';
import { Trophy } from '../world/trophy';
import { TEAMS } from './data/teams';
import { runArrow } from './plays/pass';
import { RingTarget } from './plays/shoot';

/** One of each thing that comes and goes during the game, to have its shader ready. */
export function makeProps(): Group {
  const { kit } = TEAMS[0]!;
  const player = new Toy(randomLook(kit, 10));
  const ghost = new Toy(randomLook(kit, 10));
  ghost.fade(0.5);
  const ring = new RingTarget({ x: 0, y: 1, r: 0.4, points: 1 });
  return new Group().add(player.group, ghost.group, ring.mesh, runArrow(), new Threat().group, new Trophy().group, new Papelitos(0.01).mesh, new Sprite(glow()));
}
