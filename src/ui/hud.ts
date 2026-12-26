import type { SwipePoint } from '../input/curve';
import { RED_ZONE } from '../input/curve';
import type { PipRect } from '../core/engine';
import { ADJ } from './strings';
import { h, icon } from './dom';

export type ToastTone = 'goal' | 'save' | 'miss' | 'info';
export type ZoneId = 0 | 1 | 2 | 3 | 4 | 5;

/** Everything drawn over the pitch while a play is running. */
export class Hud {
  readonly root = h('div.hud');
  readonly top = h('div.hud-top');
  private readonly toastBox = h('div.toast', { role: 'status', 'aria-live': 'polite' });
  private readonly hintBox = h('div.hint');
  private readonly powerFill = h('i');
  private readonly powerBox = h('div.power', { 'aria-hidden': 'true' }, h('span.power-red', { style: { height: `${(1 - RED_ZONE) * 100}%` } }), this.powerFill);
  private readonly svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  private readonly guide = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  private readonly zoneShapes: SVGPolygonElement[] = [];
  private readonly windArrow = icon('arrow');
  private readonly windText = h('b');
  private readonly windBox = h('div.wind', { hidden: true }, this.windArrow, h('div', this.windText, h('small', 'viento')));
  private readonly leftBtn = h('button.nudge.left', { type: 'button', 'aria-label': ADJ.left }, icon('back'));
  private readonly rightBtn = h('button.nudge.right', { type: 'button', 'aria-label': ADJ.right }, icon('next'));
  private readonly pipFrame = h('div.pip', { hidden: true }, h('span.pip-tag', 'Miralo bien'));
  private readonly timerFill = h('i');
  private readonly timerBox = h('div.shot-clock', { hidden: true }, this.timerFill);
  private toastTimer = 0;

  constructor(parent: HTMLElement) {
    this.svg.classList.add('hud-svg');
    this.guide.classList.add('guide');
    this.line.classList.add('swipe');
    this.svg.append(this.guide, this.line);
    for (let i = 0; i < 6; i++) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      p.classList.add('zone');
      this.zoneShapes.push(p);
      this.svg.append(p);
    }
    this.root.append(this.svg, this.top, this.windBox, this.timerBox, this.pipFrame, this.powerBox, this.leftBtn, this.rightBtn, this.toastBox, this.hintBox);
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
    this.swipe(null);
    this.guidePath(null);
    this.zones(null);
    this.adjust(null);
    this.pip(null);
    this.timer(null);
    this.wind(null);
    this.toastBox.className = 'toast';
  }

  toast(text: string, tone: ToastTone = 'info', sub = '', seconds = 1.7): void {
    clearTimeout(this.toastTimer);
    const t = this.toastBox;
    t.className = 'toast';
    t.replaceChildren(h('strong', text), sub ? h('span', sub) : '');
    void t.offsetWidth; // Restarts the animation.
    t.className = `toast on ${tone}${text.length > 11 ? ' long' : ''}`;
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  hint(text: string | null): void {
    this.hintBox.classList.toggle('on', !!text);
    if (text) this.hintBox.textContent = text;
  }

  power(v: number | null): void {
    this.powerBox.classList.toggle('on', v !== null);
    if (v === null) return;
    this.powerFill.style.transform = `scaleY(${Math.max(0.03, v).toFixed(3)})`;
    this.powerBox.classList.toggle('hot', v > RED_ZONE);
  }

  swipe(path: readonly SwipePoint[] | null): void {
    this.line.classList.toggle('on', !!path);
    if (path) this.line.setAttribute('points', path.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  }

  /** Animated example of a curved swipe for the first kick. */
  guidePath(from: { x: number; y: number } | null, to?: { x: number; y: number }): void {
    this.guide.classList.toggle('on', !!from);
    if (!from || !to) return;
    const cx = Math.max(from.x, to.x) + Math.abs(from.y - to.y) * 0.32;
    this.guide.setAttribute('d', `M${from.x} ${from.y} Q${cx} ${(from.y + to.y) / 2} ${to.x} ${to.y}`);
  }

  zones(corners: { x: number; y: number }[][] | null): void {
    this.zoneShapes.forEach((z, i) => {
      const quad = corners?.[i];
      z.classList.toggle('on', !!quad);
      z.classList.remove('picked');
      if (quad) z.setAttribute('points', quad.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '));
    });
  }

  pickZone(i: ZoneId): void {
    this.zoneShapes.forEach((z, k) => z.classList.toggle('picked', k === i));
  }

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
    const b = 6;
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
