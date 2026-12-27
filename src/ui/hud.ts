import { RED_ZONE, describePower, describeStrike, type Strike } from '../input/kick';
import type { BallSpot } from '../world/strikeBall';
import { FEATS, type FeatId } from '../game/feats';
import { FIRE_AT } from '../game/streak';
import { ADJ } from './strings';
import { h, icon } from './dom';

export type ToastTone = 'goal' | 'save' | 'miss' | 'info';
export type ZoneId = 0 | 1 | 2 | 3 | 4 | 5;
export interface AgainBox {
  /** The way on: "Reintentar" or "Seguir". */
  label?: string;
  note?: string;
  /** A way out next to it. */
  other?: string;
  /** "Rebobinar", with what it takes back and how many are left. */
  rewind?: { count: number; note: string };
  /** The rewind goes first and the way on is secondary. */
  offer?: boolean;
}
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

/** The key that dives to each panel of the goal, as they sit on the keyboard. */
const PANEL_KEYS = ['Q', 'W', 'E', 'A', 'S', 'D'];

/** Everything drawn over the pitch while a play is running. */
export class Hud {
  readonly root = h('div.hud');
  /** Where each mode puts its scoreboard. */
  readonly top = h('div.hud-board');
  private readonly streakPips = Array.from({ length: FIRE_AT }, () => icon('flame'));
  private readonly streakText = h('b');
  private readonly streakBox = h('div.streak', { hidden: true, role: 'status' }, ...this.streakPips, this.streakText);
  private readonly toastBox = h('div.toast', { role: 'status', 'aria-live': 'polite' });
  private readonly hintBox = h('div.hint');

  // Step 1: power meter and elastic band.
  private readonly meterFill = h('i');
  private readonly meterValue = h('b');
  private readonly meterName = h('small');
  private readonly meterTag = h('div.meter-tag', this.meterValue, this.meterName);
  private readonly meterGoal = h('span.meter-goal', { hidden: true });
  private readonly meterBar = h(
    'div.meter-bar',
    h('span.meter-red', { style: { height: `${(1 - RED_ZONE) * 100}%` } }),
    this.meterFill,
    this.meterGoal,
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
  private readonly backBtn = h('button.reaim', { type: 'button', hidden: true }, icon('target'), 'Apuntar de\u00a0nuevo');
  private readonly ghost = h('div.ghost', { hidden: true }, icon('hand'));

  private readonly panelBoxes: SVGPolygonElement[] = [];
  private readonly panelKeys: SVGTextElement[] = [];
  private readonly panelGroup = el('g', 'zones');
  private readonly spotMark = el('g', 'dive-spot');

  // Headers: a ring that closes on the ball, and where it is aimed.
  private readonly head = el('g', 'head');
  private readonly headGoal = el('circle', 'head-goal');
  private readonly headRing = el('circle', 'head-ring');
  private readonly headAim = el('g', 'head-aim');
  private readonly headWord = h('div.head-word');
  private readonly windArrow = icon('arrow');
  private readonly windText = h('b');
  private readonly windBox = h('div.wind', { hidden: true }, this.windArrow, h('div', this.windText, h('small', 'viento')));
  private readonly leftBtn = h('button.nudge.left', { type: 'button', 'aria-label': ADJ.left }, icon('back'));
  private readonly rightBtn = h('button.nudge.right', { type: 'button', 'aria-label': ADJ.right }, icon('next'));
  // "Guía de tiro": the button, its automatic mode and the line that introduces it.
  private readonly tracerCount = h('b.stock');
  private readonly tracerState = h('small');
  private readonly tracerBtn = h('button.tracer-go', { type: 'button' }, icon('tracer'), h('span.tracer-text', h('strong', 'Guía de tiro'), this.tracerState), this.tracerCount);
  private readonly tracerAuto = h('button.tracer-auto', { type: 'button', role: 'switch', 'aria-label': 'Activar la guía sola en cada tiro' }, h('i'), h('span', 'Auto'));
  private readonly tracerTip = h('span.tracer-tip', { hidden: true }, 'Tocá y mirá adónde va la pelota');
  private readonly tracerBox = h('div.tracer', { hidden: true }, this.tracerBtn, this.tracerAuto, this.tracerTip);
  private readonly againNote = h('small');
  private readonly againLabel = h('span');
  private readonly againBtn = h('button.btn.sol.again-go', { type: 'button' }, icon('retry'), h('span.again-text', this.againLabel, this.againNote));
  private readonly otherBtn = h('button.btn.paper.again-other', { type: 'button' });
  private readonly rewindNote = h('small');
  private readonly rewindCount = h('b.stock');
  private readonly rewindClock = h('i.rewind-clock');
  private readonly rewindBtn = h('button.btn.rewind-go', { type: 'button' }, icon('rewind'), h('span.again-text', h('span', 'Rebobinar'), this.rewindNote), this.rewindCount, this.rewindClock);
  private readonly againBox = h('div.again', { hidden: true }, this.rewindBtn, this.againBtn, this.otherBtn);
  private readonly tape = h('div.tape', { hidden: true, 'aria-hidden': 'true' }, h('i'), icon('rewind'));
  private readonly pressFill = h('i');
  private readonly pressWord = h('b');
  private readonly pressBox = h('div.pressure', { hidden: true, role: 'meter', 'aria-label': 'Presión' }, icon('alert'), h('div.pressure-in', h('div.pressure-text', h('span', 'Presión'), this.pressWord), h('div.pressure-bar', this.pressFill)));
  private pressed = 0;
  private toastTimer = 0;

  constructor(parent: HTMLElement) {
    this.band.append(this.bandLine, this.bandFrom, this.bandKnob);
    this.svg.append(this.band);
    for (let i = 0; i < 6; i++) {
      const box = el('polygon', 'zone');
      const key = el('text', 'zone-key');
      key.textContent = PANEL_KEYS[i]!;
      this.panelBoxes.push(box);
      this.panelKeys.push(key);
      this.panelGroup.append(box, key);
    }
    this.spotMark.append(el('circle', '', { r: '20' }), el('path', '', { d: 'M-29 0H-12M12 0H29M0 -29V-12M0 12V29' }));
    this.headAim.append(el('circle', '', { r: '17' }), el('path', '', { d: 'M-26 0H-9M9 0H26M0 -26V-9M0 9V26' }));
    this.head.append(this.headAim, this.headGoal, this.headRing);
    this.svg.append(this.panelGroup, this.spotMark, this.head);
    this.root.append(
      this.svg,
      h('div.hud-top', this.top, this.streakBox),
      this.windBox,
      this.pressBox,
      this.headWord,
      this.meter,
      this.strikeBox,
      this.backBtn,
      this.ghost,
      this.leftBtn,
      this.rightBtn,
      this.tracerBox,
      this.toastBox,
      this.hintBox,
      this.tape,
      this.againBox,
    );
    parent.append(this.root);
    this.adjust(null);
    addEventListener('resize', () => this.measure());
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
    this.panels(null);
    this.diveSpot(null);
    this.header(null);
    this.adjust(null);
    this.pressure(null);
    this.wind(null);
    this.tracer(null);
    this.again(null);
    this.rewinding(false);
    this.hushAll();
  }

  toast(text: string, tone: ToastTone = 'info', sub = '', seconds = 1.7, place: '' | 'low' | 'mid' = '', extra: HTMLElement | null = null): void {
    clearTimeout(this.toastTimer);
    const t = this.toastBox;
    t.className = 'toast';
    t.replaceChildren(h('strong', text), ...(extra ? [extra] : []), sub ? h('span', sub) : '');
    void t.offsetWidth; // Restarts the animation.
    t.className = `toast on ${tone}${text.length > 11 ? ' long' : ''}${place ? ` ${place}` : ''}`;
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  /** The shout of a goal or a save, with what made it special and what it pays. */
  cheer(o: { title: string; tone: 'goal' | 'save'; sub: string; feats: readonly FeatId[]; coins: number; fire: boolean; seconds: number }): void {
    const tags = [
      ...o.feats.map((f) => h('em', FEATS[f].name, h('b', `×${FEATS[f].mult}`))),
      o.fire ? h('em.hot', icon('flame'), 'En Llamas', h('b', '×2')) : null,
      o.coins ? h('em.pay', icon('coin'), h('b', `+${o.coins}`)) : null,
    ].filter((e) => e !== null);
    this.toast(o.title, o.tone, o.sub, o.seconds, '', tags.length ? h('div.feats', ...tags) : null);
    this.toastBox.classList.toggle('special', o.feats.length > 0);
  }

  /** Takes every message off the pitch at once. */
  hushAll(): void {
    clearTimeout(this.toastTimer);
    this.toastBox.className = 'toast';
  }

  /** Goals and saves in a row. From the third one on, everything burns. */
  streak(n: number): void {
    const fire = n >= FIRE_AT;
    this.streakBox.hidden = n === 0;
    this.streakBox.classList.toggle('fire', fire);
    this.streakPips.forEach((p, i) => p.classList.toggle('on', i < n));
    this.streakText.textContent = fire ? `${n} ×2` : '';
    this.streakBox.setAttribute('aria-label', fire ? `En Llamas: ${n} seguidos, monedas por dos` : `${n} seguidos`);
    this.root.classList.toggle('burning', fire);
  }

  /** The moment the streak catches fire. */
  ignite(): void {
    const e = h('div.ignite', icon('flame'), h('strong', '¡En Llamas!'), h('span', 'Monedas ×2 hasta que falles'));
    this.root.append(e);
    setTimeout(() => e.remove(), 1900);
  }

  /**
   * What to do after a mistake: go again with a button as big as the thumb
   * needs, take the kick back, or leave. With nothing but an empty stock of
   * "Rebobinar" it only shows that it exists, and nobody has to answer.
   */
  again(o: AgainBox | null, pick: ((what: 'again' | 'other' | 'rewind') => void) | null = null): void {
    this.againBox.hidden = !o;
    this.root.classList.toggle('deciding', !!o);
    if (!o) return;
    const { rewind } = o;
    // When the game goes on by itself, the second chance is the biggest thing on the screen.
    this.againBox.classList.toggle('offer', !!o.offer);
    this.againBtn.hidden = !o.label;
    this.againLabel.textContent = o.label ?? '';
    this.againNote.textContent = o.note ?? '';
    this.againNote.hidden = !o.note;
    this.otherBtn.hidden = !o.other;
    this.otherBtn.textContent = o.other ?? '';
    this.rewindBtn.hidden = !rewind;
    if (rewind) {
      this.rewindBtn.disabled = rewind.count === 0;
      this.rewindNote.textContent = rewind.note;
      this.rewindNote.hidden = rewind.count === 0;
      this.rewindCount.textContent = `×${rewind.count}`;
      this.rewindBtn.setAttribute('aria-label', rewind.count ? `Rebobinar, te quedan ${rewind.count}. ${rewind.note}` : 'Rebobinar: no te queda ninguno');
    }
    this.rewindClock.hidden = true;
    this.againBtn.onclick = (): void => pick?.('again');
    this.otherBtn.onclick = (): void => pick?.('other');
    this.rewindBtn.onclick = (): void => pick?.('rewind');
    this.root.style.setProperty('--again-h', `${this.againBox.offsetHeight}px`);
  }

  /** What is left of an offer that does not wait for ever, 1..0. */
  againClock(k: number): void {
    this.rewindClock.hidden = false;
    this.rewindClock.style.transform = `scaleX(${k.toFixed(3)})`;
  }

  /** The film runs backwards. */
  rewinding(on: boolean): void {
    this.tape.hidden = !on;
  }

  /** "Guía de tiro": on or off for this kick, how many are left or what one costs, and the automatic mode. */
  tracer(o: { on: boolean; auto: boolean; count: number; price: number; fresh: boolean; tip: boolean } | null, onTap: (() => void) | null = null, onAuto: (() => void) | null = null): void {
    const was = this.tracerBox.hidden;
    this.tracerBox.hidden = !o;
    if (!o) {
      this.floor = 0;
      return;
    }
    const { on, auto, count, price } = o;
    this.tracerBox.classList.toggle('on', on);
    this.tracerBox.classList.toggle('fresh', o.fresh);
    this.tracerBox.classList.toggle('empty', !on && count === 0);
    this.tracerTip.hidden = !o.tip;
    this.tracerState.textContent = on ? 'Activada' : count ? 'Tocá para verla' : 'Comprar una';
    this.tracerCount.replaceChildren(...(on || count ? [`×${count}`] : [icon('coin'), String(price)]));
    this.tracerBtn.setAttribute('aria-pressed', String(on));
    this.tracerBtn.setAttribute('aria-label', on || count ? `Guía de tiro, te quedan ${count}` : `Guía de tiro: comprar una por ${price} monedas`);
    this.tracerAuto.setAttribute('aria-checked', String(auto));
    this.tracerAuto.disabled = count === 0;
    this.tracerBtn.onclick = onTap;
    this.tracerAuto.onclick = onAuto;
    if (was) this.measure();
  }

  /** Top of whatever sits at the bottom of the screen while a kick is lined up, in pixels. */
  get deck(): number {
    return this.floor || innerHeight;
  }
  private floor = 0;

  private measure(): void {
    this.floor = this.tracerBox.hidden ? 0 : this.tracerBox.getBoundingClientRect().top;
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
    // Upright, the bottom belongs to the buttons: the help goes under the scoreboard.
    const top = Math.max(...[this.top, this.windBox, this.streakBox].map((e) => (e.hidden ? 0 : e.getBoundingClientRect().bottom)));
    box.style.setProperty('--perch', `${Math.round(top)}px`);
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

  /** A stretch of the meter to stop at, 0..1. The meter stays in view while it is set. */
  powerGoal(range: readonly [number, number] | null): void {
    this.meterGoal.hidden = !range;
    this.meter.classList.toggle('goal', !!range);
    if (!range) return;
    this.meterGoal.style.bottom = `${range[0] * 100}%`;
    this.meterGoal.style.height = `${(range[1] - range[0]) * 100}%`;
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
    const shift = Math.max(0, (innerHeight < 500 ? 162 : 186) - (innerWidth - ball.x));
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
  guide(step: 'pull' | 'strike' | 'spot' | null, at?: Point, size = 100, sway = true): void {
    this.ghost.hidden = !step;
    if (!step || !at) return;
    this.ghost.className = `ghost ${step}`;
    this.ghost.style.setProperty('--gx', `${at.x}px`);
    this.ghost.style.setProperty('--gy', `${at.y}px`);
    this.ghost.style.setProperty('--gs', `${size}px`);
    this.ghost.style.setProperty('--gw', sway ? `${size * -0.4}px` : '0px');
  }

  // Keeping -------------------------------------------------------------------

  /** Six panels over the mouth of the goal, each one given by its corners on the screen. */
  panels(at: readonly (readonly Point[])[] | null, keys = false, mark: ZoneId | null = null): void {
    this.panelGroup.classList.toggle('on', !!at);
    if (!at) {
      for (const p of this.panelBoxes) p.classList.remove('picked', 'dim', 'mark');
      return;
    }
    this.panelBoxes.forEach((p, i) => {
      const c = at[i]!;
      p.setAttribute('points', c.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
      p.classList.toggle('mark', mark === i);
      const k = this.panelKeys[i]!;
      k.style.display = keys ? '' : 'none';
      if (!keys) return;
      // Tucked in the outer corner, away from the kicker and the ball.
      const q = c[i < 3 ? (i === 2 ? 1 : 0) : i === 5 ? 2 : 3]!;
      const m = { x: c.reduce((a, r) => a + r.x, 0) / 4, y: c.reduce((a, r) => a + r.y, 0) / 4 };
      k.setAttribute('x', (q.x + (m.x - q.x) * 0.26).toFixed(1));
      k.setAttribute('y', (q.y + (m.y - q.y) * 0.4).toFixed(1));
    });
  }

  pickPanel(i: ZoneId): void {
    this.panelBoxes.forEach((p, k) => {
      p.classList.toggle('picked', k === i);
      p.classList.toggle('dim', k !== i);
    });
  }

  /** Where the gloves are going in free-tap mode. */
  diveSpot(at: Point | null, mark = false): void {
    this.spotMark.classList.toggle('mark', mark);
    this.spotMark.classList.toggle('on', !!at);
    if (at) this.spotMark.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
  }

  // Headers -------------------------------------------------------------------

  /** `k` goes from 1 to 0 as the ring closes on the ball. */
  header(o: { ball: Point; r: number; k: number; clean: boolean; aim: Point | null; done: boolean } | null): void {
    this.head.classList.toggle('on', !!o);
    if (!o) {
      this.headWord.classList.remove('on');
      return;
    }
    const set = (e: SVGElement, r: number): void => {
      e.setAttribute('cx', o.ball.x.toFixed(1));
      e.setAttribute('cy', o.ball.y.toFixed(1));
      e.setAttribute('r', r.toFixed(1));
    };
    set(this.headGoal, o.r);
    set(this.headRing, o.r + Math.min(150, innerHeight * 0.2) * o.k);
    this.head.classList.toggle('clean', o.clean);
    this.head.classList.toggle('done', o.done);
    this.headAim.classList.toggle('on', !!o.aim);
    if (o.aim) this.headAim.setAttribute('transform', `translate(${o.aim.x.toFixed(1)} ${o.aim.y.toFixed(1)})`);
    this.headWord.style.transform = `translate(${o.ball.x.toFixed(0)}px, ${(o.ball.y + o.r + 18).toFixed(0)}px) translateX(-50%)`;
  }

  /** One word about the timing, next to the ball. */
  headed(word: string, good: boolean): void {
    this.headWord.textContent = word;
    this.headWord.className = `head-word on ${good ? 'good' : 'bad'}`;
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

  /** How close the tackle is, 0..1, and what to do about it. */
  pressure(k: number | null, verb = 'Pasala'): void {
    this.pressBox.hidden = k === null;
    if (k === null) {
      this.pressed = 0;
      return;
    }
    const v = Math.min(1, Math.max(0, k));
    this.pressFill.style.transform = `scaleX(${v.toFixed(3)})`;
    this.pressBox.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    const stage = v > 0.72 ? 3 : v > 0.4 ? 2 : 1;
    if (stage === this.pressed) return;
    this.pressed = stage;
    this.pressBox.classList.toggle('mid', stage === 2);
    this.pressBox.classList.toggle('hurry', stage === 3);
    this.pressWord.textContent = stage === 3 ? `¡${verb} ya!` : stage === 2 ? 'Se acerca' : 'Tranqui';
  }
}
