/** Frames under watch: about three quarters of a second. */
const WINDOW = 45;
/** Under 50 frames per second there is something to fix. */
const BUDGET = 1 / 50;
/** One long frame is a hiccup, not a slow device: this many of the window have to be late. */
const LATE = 9;
/** Frames to forget after a change, which is a hiccup in itself. */
const SETTLE = 10;
/** Smooth frames in a row that earn one step back up, and how many times that can happen. */
const SMOOTH = 900;
const SECOND_CHANCES = 2;

/**
 * Watches the frame rate and says how far to lower the quality. It looks at a
 * sliding window, so it answers within its length of the first slow frame.
 */
export class Adaptive {
  /** 0 is everything on; `last` is the cheapest step. */
  level = 0;
  private readonly times = new Float32Array(WINDOW);
  private at = 0;
  private filled = 0;
  private skip: number;
  private smooth = 0;
  private chances = SECOND_CHANCES;
  /** Pace before the first cut, to know if cutting is of any use. */
  private start = 0;
  private done = false;

  constructor(
    private readonly last: number,
    /** Frames of the start-up that say nothing about the game. */
    warm = 30,
  ) {
    this.skip = warm;
  }

  /** Takes the length of a frame, in seconds. True when the level has changed. */
  frame(dt: number): boolean {
    // Back from another tab or from a long load: whatever came before is old news.
    if (dt > 0.25) {
      this.forget();
      return false;
    }
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    this.times[this.at] = Math.min(dt, 0.1);
    this.at = (this.at + 1) % WINDOW;
    if (this.filled < WINDOW) this.filled++;
    this.smooth = dt < BUDGET ? this.smooth + 1 : 0;
    if (this.done || this.filled < WINDOW) return false;

    let sum = 0;
    let late = 0;
    for (let i = 0; i < WINDOW; i++) {
      const t = this.times[i]!;
      sum += t;
      if (t > BUDGET) late++;
    }
    const mean = sum / WINDOW;
    if (mean > BUDGET && late >= LATE) return this.lower(mean);
    if (this.level > 0 && this.chances > 0 && this.smooth >= SMOOTH) {
      this.chances--;
      this.level--;
      this.forget();
      return true;
    }
    return false;
  }

  private lower(mean: number): boolean {
    if (this.level === 0) this.start = mean;
    if (this.level < this.last) {
      this.level++;
      this.forget();
      return true;
    }
    this.done = true;
    // Nothing helped at all: the screen itself is capped, as an iPhone on low
    // power is. The picture may as well look good.
    if (mean < this.start * 0.92) return false;
    this.level = 1;
    return true;
  }

  private forget(): void {
    this.filled = 0;
    this.at = 0;
    this.skip = SETTLE;
    this.smooth = 0;
  }
}
