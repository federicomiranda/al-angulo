export interface SwipePoint {
  x: number;
  y: number;
  /** Seconds. */
  t: number;
}

export interface PointerHandlers {
  /** Return false to ignore this gesture. */
  start(x: number, y: number): boolean;
  move(path: readonly SwipePoint[]): void;
  end(path: readonly SwipePoint[]): void;
  cancel(): void;
  /** The mouse moves with no button pressed. */
  hover?(x: number, y: number): void;
}

/** Mouse and touch as one stream. Only the first finger counts. */
export class PointerInput {
  private handlers: PointerHandlers | null = null;
  private path: SwipePoint[] = [];
  private id: number | null = null;

  constructor(private readonly el: HTMLElement) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancelled);
    // Stops iOS from selecting, zooming or bouncing the page mid-swipe.
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  use(h: PointerHandlers | null): void {
    if (this.id !== null) this.handlers?.cancel();
    this.id = null;
    this.path = [];
    this.handlers = h;
  }

  private readonly down = (e: PointerEvent): void => {
    if (this.id !== null || !this.handlers || e.button > 0) return;
    if (!this.handlers.start(e.clientX, e.clientY)) return;
    this.id = e.pointerId;
    this.path = [{ x: e.clientX, y: e.clientY, t: e.timeStamp / 1000 }];
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events have no active pointer to capture.
    }
  };

  private readonly move = (e: PointerEvent): void => {
    if (this.id === null && e.pointerType === 'mouse' && e.buttons === 0) this.handlers?.hover?.(e.clientX, e.clientY);
    if (e.pointerId !== this.id || !this.handlers) return;
    const events = e.getCoalescedEvents?.() ?? [];
    for (const c of events.length ? events : [e]) this.push(c);
    this.handlers.move(this.path);
  };

  private push(e: PointerEvent): void {
    const last = this.path[this.path.length - 1]!;
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < 1) return;
    this.path.push({ x: e.clientX, y: e.clientY, t: e.timeStamp / 1000 });
  }

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId !== this.id) return;
    this.push(e);
    this.id = null;
    const path = this.path;
    this.path = [];
    this.handlers?.end(path);
  };

  private readonly cancelled = (e: PointerEvent): void => {
    if (e.pointerId !== this.id) return;
    this.id = null;
    this.path = [];
    this.handlers?.cancel();
  };
}
