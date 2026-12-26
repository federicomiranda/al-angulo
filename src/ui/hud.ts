import type { PipRect } from '../core/engine';
import { RED_ZONE, describePower, describeStrike, type Strike } from '../input/kick';
import type { BallSpot } from '../world/strikeBall';
import { ADJ } from './strings';
import { h, icon } from './dom';

export type ToastTone = 'goal' | 'save' | 'miss' | 'info';
export type ZoneId = 0 | 1 | 2 | 3 | 4 | 5;
interface Point {
  x: number;
  y: number;
}

const NS = 'http://www.w3.org/2000/svg';
const el = <K extends keyof SVGElementTagNameMap>(name: K, cls: string, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, name);
  e.setAttribute('class', cls);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/** Which way each dive mark points, in degrees from straight up. */
const DIVE_ARROWS = [-45, 0, 45, -105, 180, 105];

/** Everything drawn over the pitch while a play is running. */
export class Hud {
  readonly root = h('div.hud');
  readonly top = h('div.hud-top');
  private readonly toastBox = h('div.toast', { role: 'status', 'aria-live': 'polite' });
  private readonly hintBox = h('div.hint');

  // Step 1: power meter and elastic band.
  private readonly meterFill = h('i');
  private readonly meterValue = h('b');
  private readonly meterName = h('small');
  private readonly meterTag = h('div.meter-tag', this.meterValue, this.meterName);
  private readonly meterBar = h(
    'div.meter-bar',
    h('span.meter-red', { style: { height: `${(1 - RED_ZONE) * 100}%` } }),
    this.meterFill,
    ...[25, 50, 75].map((v) => h('span.meter-tick', { style: { bottom: `${v}%` } })),
  );
  private readonly meter = h('div.meter', { 'aria-hidden': 'true' }, h('span.meter-end', '100'), this.meterBar, h('span.meter-end', '0'), this.meterTag);
  private readonly svg = el('svg', 'hud-svg');
  private readonly bandLine = el('line', 'band-line');
  private readonly bandFrom = el('circle', 'band-from', { r: '15' });
  private readonly bandKnob = el('circle', 'band-knob', { r: '25' });
  private readonly band = el('g', 'band');

  // Step 2: the ball, its reticle and what the hit will do.
  private readonly reticle = h('div.reticle', h('i'), h('i'));
  private readonly strikeName = h('strong');
  private readonly strikePower = h('span');
  private readonly strikeBox = h(
    'div.strike',
    { hidden: true },
    h('div.strike-ring'),
    h('span.strike-tip.up', icon('dip'), 'baja'),
    h('span.strike-tip.down', 'sube', icon('lift')),
    h('span.strike-tip.left', icon('curveRight')),
    h('span.strike-tip.right', icon('curveLeft')),
    this.reticle,
    h('div.strike-info', this.strikePower, this.strikeName),
  );
  private readonly backBtn = h('button.reaim', { type: 'button', hidden: true }, icon('retry'), 'Apuntar de nuevo');
  private readonly ghost = h('div.ghost', { hidden: true }, icon('hand'));

  private readonly dives: SVGGElement[] = [];
  private readonly windArrow = icon('arrow');
  private readonly windText = h('b');
  private readonly windBox = h('div.wind', { hidden: true }, this.windArrow, h('div', this.windText, h('small', 'viento')));
  private readonly leftBtn = h('button.nudge.left', { type: 'button', 'aria-label': ADJ.left }, icon('back'));
  private readonly rightBtn = h('button.nudge.right', { type: 'button', 'aria-label': ADJ.right }, icon('next'));
  private readonly pipFrame = h('div.pip', { hidden: true });
  private readonly timerFill = h('i');
  private readonly timerBox = h('div.shot-clock', { hidden: true }, this.timerFill);
  private toastTimer = 0;

  constructor(parent: HTMLElement) {
    this.band.append(this.bandLine, this.bandFrom, this.bandKnob);
    this.svg.append(this.band);
    for (let i = 0; i < 6; i++) {
      const g = el('g', 'dive');
      const inner = el('g', 'dive-in');
      const turn = el('g', '', { transform: `rotate(${DIVE_ARROWS[i]})` });
      turn.append(el('path', 'dive-arrow', { d: 'M0 7V-6M-5.500 -1L0 -6.500L5.500 -1' }));
      inner.append(el('circle', 'dive-dot', { r: '17' }), turn);
      g.append(inner);
      this.dives.push(g);
      this.svg.append(g);
    }
    this.root.append(
      this.svg,
      this.top,
      this.windBox,
      this.timerBox,
      this.pipFrame,
      this.meter,
      this.strikeBox,
      this.backBtn,
      this.ghost,
      this.leftBtn,
      this.rightBtn,
      this.toastBox,
      this.hintBox,
    );
    parent.append(this.root);
    this.adjust(null);
  }

  show(on: boolean): void {
    this.root.classList.toggle('on', on);
    if (!on) this.clear();
  }

  clear(): void {
    this.hint(null);
    this.power(null);
    this.pull(null);
    this.strike(null);
    this.guide(null);
    this.zones(null);
    this.adjust(null);
    this.pip(null);
    this.timer(null);
    this.wind(null);
    this.toastBox.className = 'toast';
  }

  toast(text: string, tone: ToastTone = 'info', sub = '', seconds = 1.7, low = false): void {
    clearTimeout(this.toastTimer);
    const t = this.toastBox;
    t.className = 'toast';
    t.replaceChildren(h('strong', text), sub ? h('span', sub) : '');
    void t.offsetWidth; // Restarts the animation.
    t.className = `toast on ${tone}${text.length > 11 ? ' long' : ''}${low ? ' low' : ''}`;
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  /** Clears a notice once the player gets going. Shouts stay. */
  hush(): void {
    if (this.toastBox.classList.contains('info')) this.toastBox.classList.remove('on');
  }

  /** One line of help at the bottom, or centred at a spot when the bottom is taken. */
  hint(text: string | null, at?: Point & { width: number }): void {
    const box = this.hintBox;
    box.classList.toggle('on', !!text);
    if (!text) return;
    box.textContent = text;
    box.classList.toggle('placed', !!at);
    if (at) for (const [k, v] of [['--hx', at.x], ['--hy', at.y], ['--hw', at.width]] as const) box.style.setProperty(k, `${Math.round(v)}px`);
  }

  // Step 1 --------------------------------------------------------------------

  /** Power meter, 0..1. */
  power(v: number | null): void {
    this.meter.classList.toggle('on', v !== null);
    if (v === null) return;
    const n = Math.round(v * 100);
    this.meterFill.style.transform = `scaleY(${v.toFixed(3)})`;
    this.meterTag.style.bottom = `${(v * 100).toFixed(1)}%`;
    this.meterValue.textContent = String(n);
    this.meterName.textContent = describePower(v);
    this.meter.classList.toggle('hot', v > RED_ZONE);
    this.meter.classList.toggle('warm', v > 0.68 && v <= RED_ZONE);
  }

  /** The elastic between where the finger landed and where it is now. */
  pull(from: Point | null, to?: Point): void {
    this.band.classList.toggle('on', !!from);
    if (!from || !to) return;
    const set = (e: SVGElement, o: Record<string, number>): void => {
      for (const [k, v] of Object.entries(o)) e.setAttribute(k, v.toFixed(1));
    };
    set(this.bandLine, { x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    set(this.bandFrom, { cx: from.x, cy: from.y });
    set(this.bandKnob, { cx: to.x, cy: to.y });
  }

  // Step 2 --------------------------------------------------------------------

  strike(ball: BallSpot | null, power = 0, onBack: (() => void) | null = null): void {
    this.strikeBox.hidden = !ball;
    this.backBtn.hidden = !ball || !onBack;
    if (!ball) return;
    // The label is wide: near the right edge it slides back into the screen.
    const shift = Math.max(0, 186 - (innerWidth - ball.x));
    const css = { '--bx': `${ball.x}px`, '--by': `${ball.y}px`, '--br': `${ball.r}px`, '--shift': `${innerWidth > 480 ? shift : 0}px` };
    for (const e of [this.strikeBox, this.backBtn]) for (const [k, v] of Object.entries(css)) e.style.setProperty(k, v);
    this.strikePower.textContent = `Fuerza ${Math.round(power * 100)}`;
    this.backBtn.onclick = onBack;
    // Restarts the entrance.
    this.strikeBox.classList.remove('in');
    void this.strikeBox.offsetWidth;
    this.strikeBox.classList.add('in');
  }

  aimStrike(s: Strike, r: number, touched: boolean): void {
    this.reticle.style.transform = `translate(${(s.x * r).toFixed(1)}px, ${(-s.y * r).toFixed(1)}px)`;
    this.reticle.classList.toggle('held', touched);
    this.strikeName.textContent = describeStrike(s);
  }

  /** A ghost hand that shows the gesture of each step to new players. */
  guide(step: 'pull' | 'strike' | null, at?: Point, size = 100): void {
    this.ghost.hidden = !step;
    if (!step || !at) return;
    this.ghost.className = `ghost ${step}`;
    this.ghost.style.setProperty('--gx', `${at.x}px`);
    this.ghost.style.setProperty('--gy', `${at.y}px`);
    this.ghost.style.setProperty('--gs', `${size}px`);
  }

  // Keeping -------------------------------------------------------------------

  zones(at: Point[] | null): void {
    this.dives.forEach((g, i) => {
      const p = at?.[i];
      g.classList.toggle('on', !!p);
      g.classList.remove('picked', 'dim');
      if (p) g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    });
  }

  pickZone(i: ZoneId): void {
    this.dives.forEach((g, k) => {
      g.classList.toggle('picked', k === i);
      g.classList.toggle('dim', k !== i);
    });
  }

  // Around the pitch ------------------------------------------------------------

  wind(w: { x: number; z: number } | null): void {
    const speed = w ? Math.hypot(w.x, w.z) : 0;
    this.windBox.hidden = speed < 0.3;
    if (!w || speed < 0.3) return;
    this.windText.textContent = `${Math.round(speed * 3.6)} km/h`;
    // Screen up is -z, screen right is +x.
    this.windArrow.style.transform = `rotate(${Math.atan2(w.x, -w.z)}rad)`;
  }

  adjust(cb: ((dir: -1 | 0 | 1) => void) | null): void {
    for (const [b, dir] of [
      [this.leftBtn, -1],
      [this.rightBtn, 1],
    ] as const) {
      b.hidden = !cb;
      b.onpointerdown = cb
        ? (e): void => {
            e.preventDefault();
            cb(dir);
          }
        : null;
      const stop = cb ? (): void => cb(0) : null;
      b.onpointerup = stop;
      b.onpointerleave = stop;
      b.onpointercancel = stop;
    }
  }

  pip(r: PipRect | null): void {
    this.pipFrame.hidden = !r;
    if (!r) return;
    const b = 4;
    Object.assign(this.pipFrame.style, {
      left: `${r.x - b}px`,
      top: `${r.y - b}px`,
      width: `${r.w + b * 2}px`,
      height: `${r.h + b * 2}px`,
    });
  }

  timer(k: number | null): void {
    this.timerBox.hidden = k === null;
    if (k === null) return;
    this.timerFill.style.transform = `scaleX(${Math.max(0, k).toFixed(3)})`;
    this.timerBox.classList.toggle('hurry', k < 0.35);
  }
}
