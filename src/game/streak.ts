/** Hits in a row that set everything on fire. */
export const FIRE_AT = 3;

/**
 * "En Llamas": goals and saves in a row, across plays and modes. Whatever the
 * rival does with their own kicks is not the player's fault and changes nothing.
 */
export class Streak {
  count = 0;

  get fire(): boolean {
    return this.count >= FIRE_AT;
  }

  /** Returns true when this one lights the fire. */
  hit(): boolean {
    this.count++;
    return this.count === FIRE_AT;
  }

  /** Back to where it was before a kick that no longer counts. */
  restore(count: number): void {
    this.count = count;
  }

  /** Returns true when there was a fire to put out. */
  miss(): boolean {
    const was = this.fire;
    this.count = 0;
    return was;
  }
}
