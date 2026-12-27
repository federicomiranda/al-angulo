/** What a key means while a play is on. */
export type KeyAction = 'left' | 'right' | 'up' | 'down' | 'ok' | 'undo' | 'turnLeft' | 'turnRight' | 'guide';

const ACTIONS: Record<string, KeyAction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  Space: 'ok',
  Enter: 'ok',
  NumpadEnter: 'ok',
  Backspace: 'undo',
  KeyR: 'undo',
  KeyQ: 'turnLeft',
  KeyE: 'turnRight',
  KeyG: 'guide',
  // Where it used to be, for the hands that remember.
  KeyH: 'guide',
};

/** Goal zones, as they look on the keyboard: 0-2 on top, 3-5 below. */
const ZONES: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Digit6: 5,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
  Numpad4: 3,
  Numpad5: 4,
  Numpad6: 5,
  KeyQ: 0,
  KeyW: 1,
  KeyE: 2,
  KeyA: 3,
  KeyS: 4,
  KeyD: 5,
};
export const actionOf = (code: string): KeyAction | null => ACTIONS[code] ?? null;
export const zoneOfKey = (code: string): number | null => ZONES[code] ?? null;

export interface KeyHandlers {
  /** One press, repeats left out. Return true to keep the key from the page. */
  press(code: string): boolean;
}

/** The keyboard as an optional extra: who is held down, and single presses for whoever is listening. */
export class Keys {
  private readonly held = new Set<KeyAction>();
  private handlers: KeyHandlers | null = null;
  /** False while a menu or the pause card is open. */
  enabled = true;

  constructor() {
    addEventListener('keydown', (e) => {
      if (!this.enabled || !this.handlers || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = actionOf(e.code);
      if (a) this.held.add(a);
      if (e.repeat ? a !== null : this.handlers.press(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      const a = actionOf(e.code);
      if (a) this.held.delete(a);
    });
    addEventListener('blur', () => this.held.clear());
  }

  use(h: KeyHandlers | null): void {
    this.handlers = h;
    this.held.clear();
  }

  on(a: KeyAction): boolean {
    return this.enabled && this.held.has(a);
  }

  /** -1..1 along an axis. */
  axis(minus: KeyAction, plus: KeyAction): number {
    return Number(this.on(plus)) - Number(this.on(minus));
  }
}
