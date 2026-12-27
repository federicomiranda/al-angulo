export type Side = 'me' | 'rival';

export const KICKS = 5;

/** Scorekeeping for a penalty shootout: five kicks each, then sudden death. */
export class Shootout {
  readonly kicks: Record<Side, boolean[]> = { me: [], rival: [] };
  readonly first: Side;

  constructor(first: Side = 'me') {
    this.first = first;
  }

  get turn(): Side {
    const second: Side = this.first === 'me' ? 'rival' : 'me';
    return this.kicks[this.first].length <= this.kicks[second].length ? this.first : second;
  }

  score(side: Side): number {
    return this.kicks[side].filter(Boolean).length;
  }

  get suddenDeath(): boolean {
    return this.kicks.me.length >= KICKS && this.kicks.rival.length >= KICKS && !this.winner;
  }

  /** 1-based number of the round about to be played. */
  get round(): number {
    return Math.min(this.kicks.me.length, this.kicks.rival.length) + 1;
  }

  add(goal: boolean): void {
    if (this.winner) return;
    this.kicks[this.turn].push(goal);
  }

  /** Takes the last kick back, as if it had never been taken. */
  undo(): void {
    const second: Side = this.first === 'me' ? 'rival' : 'me';
    const last = this.kicks[this.first].length > this.kicks[second].length ? this.first : second;
    this.kicks[last].pop();
  }

  get winner(): Side | null {
    const me = this.score('me');
    const rival = this.score('rival');
    const meLeft = Math.max(0, KICKS - this.kicks.me.length);
    const rivalLeft = Math.max(0, KICKS - this.kicks.rival.length);
    if (meLeft + rivalLeft > 0) {
      if (me > rival + rivalLeft) return 'me';
      if (rival > me + meLeft) return 'rival';
      return null;
    }
    if (this.kicks.me.length !== this.kicks.rival.length || me === rival) return null;
    return me > rival ? 'me' : 'rival';
  }

  /** What the next kick means, for the HUD drama. */
  get stake(): 'win' | 'survive' | null {
    if (this.winner) return null;
    const side = this.turn;
    if (this.preview(side, true) === side) return 'win';
    if (this.preview(side, false) === (side === 'me' ? 'rival' : 'me')) return 'survive';
    return null;
  }

  private preview(side: Side, goal: boolean): Side | null {
    const copy = new Shootout(this.first);
    copy.kicks.me.push(...this.kicks.me);
    copy.kicks.rival.push(...this.kicks.rival);
    copy.kicks[side].push(goal);
    return copy.winner;
  }
}
