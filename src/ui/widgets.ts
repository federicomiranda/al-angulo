import { h, icon } from './dom';
import { TRIES } from '../game/daily';
import { label, type HistoricGoal } from '../game/data/goals';
import type { Kit } from '../game/data/teams';
import { jerseyIcon } from '../world/kits';

export const jersey = (kit: Kit, cls = '', number?: number): HTMLImageElement =>
  h('img', { class: `jersey ${cls}`.trim(), src: jerseyIcon(kit, number), alt: '', draggable: 'false' });

export const coins = (n: number, cls = ''): HTMLSpanElement => h('span', { class: `coins ${cls}`.trim() }, icon('coin'), h('b', n.toLocaleString('es-AR')));

export const stars = (n: number): HTMLSpanElement =>
  h('span.stars', { 'aria-label': `${n} de 3 estrellas` }, ...[0, 1, 2].map((i) => icon('star', i < n ? 'on' : '')));

export interface SideInfo {
  short: string;
  kit: Kit;
}

/** Penalty shootout board: five dots per team, then one per extra round. */
export class ShootoutBoard {
  readonly el = h('div.board.shootout');
  private readonly rows: { dots: HTMLElement; score: HTMLElement; row: HTMLElement }[];
  private readonly note = h('div.board-note');

  constructor(me: SideInfo, rival: SideInfo) {
    this.rows = [me, rival].map((s) => {
      const dots = h('span.dots');
      const score = h('b.score', 0);
      const row = h('div.side', jersey(s.kit), h('strong', s.short), dots, score);
      this.el.append(row);
      return { dots, score, row };
    });
    this.el.append(this.note);
  }

  update(kicks: { me: readonly boolean[]; rival: readonly boolean[] }, turn: 'me' | 'rival' | null, note = ''): void {
    [kicks.me, kicks.rival].forEach((list, i) => {
      const r = this.rows[i]!;
      const total = Math.max(5, kicks.me.length, kicks.rival.length);
      const from = Math.max(0, total - 5);
      r.dots.replaceChildren(
        ...Array.from({ length: 5 }, (_, k) => {
          const v = list[from + k];
          return h('i', { class: v === undefined ? '' : v ? 'ok' : 'no' }, v === undefined ? '' : icon(v ? 'check' : 'cross'));
        }),
      );
      r.score.textContent = String(list.filter(Boolean).length);
      r.row.classList.toggle('turn', turn === (i === 0 ? 'me' : 'rival'));
    });
    this.note.textContent = note;
    this.note.hidden = !note;
  }
}

/** Free-kick board: target progress and the balls you have left. */
export class LevelBoard {
  readonly el = h('div.board.level');
  private readonly value = h('b.score');
  private readonly bar = h('i');
  private readonly balls = h('span.balls');
  private readonly bonus = icon('star', 'bonus');

  constructor(
    title: string,
    private readonly target: number,
    private readonly unit: string,
    private readonly kicks: number,
  ) {
    this.el.append(h('div.level-title', title, this.bonus), h('div.level-row', this.value, h('span.track', this.bar)), this.balls);
    this.update(0, kicks);
  }

  update(score: number, left: number, bonus = false): void {
    this.bonus.classList.toggle('on', bonus);
    this.value.textContent = `${score}/${this.target} ${this.unit}`;
    this.bar.style.transform = `scaleX(${Math.min(1, score / this.target)})`;
    this.balls.replaceChildren(...Array.from({ length: this.kicks }, (_, i) => h('i', { class: i < left ? 'on' : '' })));
    this.balls.setAttribute('aria-label', `Te quedan ${left} tiros`);
  }
}

/** Match score with the clock, for the career. */
export class MatchBoard {
  readonly el = h('div.board.match');
  private readonly score = h('b.score');
  private readonly clock = h('span.clock');

  constructor(me: SideInfo, rival: SideInfo) {
    this.el.append(h('span.team', jersey(me.kit), h('strong', me.short)), h('span.mid', this.score, this.clock), h('span.team', h('strong', rival.short), jersey(rival.kit)));
  }

  update(gf: number, ga: number, minute: number): void {
    this.score.textContent = `${gf} - ${ga}`;
    this.clock.textContent = minute > 90 ? `90+${minute - 90}′` : `${minute}′`;
  }
}

/** Endless run: goals so far, and the mark to beat. */
export class SurvivalBoard {
  readonly el = h('div.board.survival');
  private readonly count = h('b.score');
  private readonly best = h('b');

  constructor(private readonly record: number) {
    this.el.append(h('div', h('small', 'Racha'), this.count), h('div', h('small', 'Récord'), this.best));
    this.update(0);
  }

  update(goals: number): void {
    this.count.textContent = String(goals);
    this.best.textContent = String(Math.max(this.record, goals));
    this.el.classList.toggle('record', goals > this.record && this.record > 0);
  }
}

/** Goal of the day: which one it is and the tries spent. */
export class DailyBoard {
  readonly el = h('div.board.daily-board');
  private readonly dots = h('span.dots');
  private readonly note = h('small');

  constructor(g: HistoricGoal, practice: boolean) {
    this.el.append(h('div.level-title', label(g)), h('div.level-row', this.dots, this.note));
    if (practice) this.practice();
    this.update([]);
  }

  practice(): void {
    this.dots.hidden = true;
    this.note.textContent = 'Práctica, sin medalla';
  }

  update(tries: readonly boolean[]): void {
    this.dots.replaceChildren(...Array.from({ length: TRIES }, (_, i) => h('i', { class: tries[i] === undefined ? '' : tries[i] ? 'ok' : 'no' }, tries[i] === undefined ? '' : icon(tries[i] ? 'check' : 'cross'))));
  }
}
