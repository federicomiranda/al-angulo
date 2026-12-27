import type { WebGLRenderer } from 'three';
import { isTouch } from './core/profile';
import { Cancelled, Stage } from './game/stage';
import { BOOTS } from './game/data/shop';
import { coinsFor, type FeatId } from './game/feats';
import { MenuScene } from './game/menu';
import { Save } from './game/save';
import { careerMode } from './game/modes/career';
import { cupMode } from './game/modes/cup';
import { dailyMode } from './game/modes/daily';
import { levelsMode } from './game/modes/levels';
import { survivalMode } from './game/modes/survival';
import { tutorialMode } from './game/modes/tutorial';
import type { DefendResult } from './game/plays/defend';
import type { Echo, ShotResult } from './game/plays/shoot';
import { playerStats, reachOf } from './game/skills';
import { guideStock, stockOf } from './game/stock';
import { Streak } from './game/streak';
import type { ShotStats } from './input/kick';
import { button, h, icon } from './ui/dom';
import { controlsCard, keeperToggle } from './ui/screens/controls';
import { homeScreen, type HomeChoice } from './ui/screens/home';
import { lockerScreen } from './ui/screens/locker';

/** Owns the save, the stage and the screens, and moves between modes. */
export class App {
  readonly save = new Save();
  readonly stage: Stage;
  readonly menu: MenuScene;
  /** Goals and saves in a row. It survives a change of mode, not a reload. */
  readonly streak = new Streak();
  private readonly layer = h('div.screens');
  private readonly pauseBtn: HTMLButtonElement;
  private readonly curtain = h('div.curtain', { 'aria-hidden': 'true' });
  private pausePanel: HTMLElement | null = null;
  private guide: HTMLElement | null = null;
  private playing = false;
  /** Screens waiting for an answer: nothing to pause while one is open. */
  private asking = 0;
  private wiping = false;

  constructor(renderer: WebGLRenderer, ui: HTMLElement) {
    const { data } = this.save;
    this.stage = new Stage(renderer, ui, { muted: data.muted, stadium: data.equipped.stadium, ball: data.equipped.ball });
    this.pauseBtn = button(icon('pause'), { cls: 'round pause', aria: 'Pausa', onTap: () => this.pause() });
    this.pauseBtn.hidden = true;
    ui.append(this.pauseBtn, this.layer, this.curtain);
    this.menu = new MenuScene(this.stage);
    this.stage.control.guides = guideStock(this.save);
    this.stage.rewinds = stockOf(this.save, 'rewinds');
    this.stage.engine.onContext = (ok) => this.blackout(!ok);
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.guide) this.closeControls();
      else if (!this.playing) return;
      else if (this.pausePanel) this.resume();
      else this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.playing && !this.pausePanel) this.pause();
    });
  }

  /** The video card has let go of the game, or has it again. Meanwhile everything stands still. */
  private blackout(dark: boolean): void {
    this.darkness?.remove();
    this.darkness = null;
    if (!dark) {
      void this.stage.warmUp();
      // Nobody should find the ball already in the air.
      if (this.playing) this.pause();
      return;
    }
    const again = button('Recargar', { cls: 'sol', onTap: () => location.reload() });
    again.hidden = true;
    this.darkness = h('div.fatal.dark', { role: 'alert' }, h('h2', 'Se cortó la luz'), h('p', 'Ya la volvemos a prender.'), again);
    this.layer.append(this.darkness);
    setTimeout(() => {
      again.hidden = false;
    }, 4000);
  }
  private darkness: HTMLElement | null = null;

  /** Shows a screen and resolves with whatever the player chose on it. */
  ask<T>(build: (done: (value: T) => void) => HTMLElement): Promise<T> {
    if (this.stage.cancelled) return Promise.reject(new Cancelled());
    this.asking++;
    this.syncPlay();
    this.stage.hud.hushAll();
    return new Promise((resolve) => {
      let el: HTMLElement | null = null;
      let closed = false;
      const done = (value: T): void => {
        if (closed) return;
        closed = true;
        this.asking--;
        this.syncPlay();
        el?.classList.add('leaving');
        setTimeout(() => el?.remove(), 220);
        resolve(value);
      };
      el = build(done);
      el.classList.add('screen');
      this.layer.append(el);
      this.paintBars();
      // Enter moves on from any card.
      if (!isTouch && el.classList.contains('modal')) el.querySelector<HTMLElement>('.btn.sol')?.focus({ preventScroll: true });
    });
  }

  /** Adds a non-blocking element, such as the match ticker. */
  mount(el: HTMLElement): () => void {
    this.layer.append(el);
    return () => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 220);
    };
  }

  private paintBars(): void {
    const { theme } = this.stage.stadium.spec;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.skyTop);
  }

  /** Switches between browsing and playing: HUD, pause button and hero. */
  setPlaying(on: boolean): void {
    this.playing = on;
    this.stage.hud.show(on);
    this.syncPlay();
    this.burn();
    if (on) this.menu.leave();
    else this.stage.hud.top.replaceChildren();
  }

  /** The keyboard and the pause button only work when nothing is open on top of the pitch. */
  private syncPlay(): void {
    const free = this.playing && !this.pausePanel && !this.guide && this.asking === 0;
    this.stage.keys.enabled = free;
    this.pauseBtn.hidden = !free;
  }

  /** On the home screen with nothing going on: a good moment to load a new version. */
  get idle(): boolean {
    return !this.playing && !this.guide && !this.wiping && !!this.layer.querySelector('.home:not(.leaving)');
  }

  /** Quick wipe that hides stadium and cast changes. */
  async wipe(change: () => void): Promise<void> {
    this.wiping = true;
    this.curtain.classList.add('on');
    await new Promise((r) => setTimeout(r, 230));
    change();
    await new Promise((r) => setTimeout(r, 90));
    this.curtain.classList.remove('on');
    this.wiping = false;
    // The app went to the background behind the curtain.
    if (document.hidden && this.playing) this.pause();
  }

  toMenu(mode: 'home' | 'shop' | 'far' = 'home', blend = 0.9): void {
    this.setPlaying(false);
    this.stage.audio.ambience(0.25, 0.12);
    this.menu.enter(this.save.data, mode, blend);
  }

  homeStadium(): void {
    this.stage.setStadium(this.save.data.equipped.stadium);
    this.stage.setBall(this.save.data.equipped.ball);
  }

  earn(n: number): void {
    this.save.update((d) => {
      d.coins += Math.round(n);
    });
  }

  // The player ----------------------------------------------------------------

  /** Boots and training together. */
  get stats(): ShotStats {
    const { equipped, skills } = this.save.data;
    return playerStats((BOOTS.find((b) => b.id === equipped.boots) ?? BOOTS[0]!).stats, skills);
  }

  /** Once: that free kicks can be looked at from the side. The guide introduces itself first. */
  teachOrbit(): void {
    if (this.stage.control.guides?.isNew()) return;
    this.stage.hud.hint(isTouch ? 'Arrastrá al costado, o usá las flechas, para girar alrededor de la pelota' : 'Con A y D, o arrastrando al costado, girás alrededor de la pelota');
    this.save.update((d) => {
      d.seen.orbit = true;
    });
  }

  /** How far the player dives. */
  get reach(): number {
    return reachOf(this.save.data.skills);
  }

  /**
   * Books a kick of the player: records, streak and coins. Every mode goes
   * through here. It is booked at once, so closing the page is no way out of a
   * miss, and `undo` clears it line by line.
   */
  scored(r: ShotResult): Echo {
    const goal = r.outcome === 'gol';
    this.save.update((d) => {
      d.seen.shoot = true;
      if (goal) d.stats.goals++;
      if (r.corner) d.stats.corners++;
    });
    const { count } = this.streak;
    const longest = this.save.data.streak;
    const echo = goal ? this.reward(r.feats) : this.cool();
    const undo = (): void => {
      this.save.update((d) => {
        d.streak = longest;
        if (!goal) return;
        d.stats.goals--;
        if (r.corner) d.stats.corners--;
        d.coins = Math.max(0, d.coins - (echo.coins ?? 0));
        for (const f of r.feats) d.feats[f]--;
      });
      this.streak.restore(count);
      this.burn();
    };
    return { ...echo, undo };
  }

  /** The same for a penalty faced as a keeper. A goal of theirs breaks nothing, so there is nothing to clear. */
  saved(r: DefendResult): Echo {
    const saved = r.outcome === 'atajada';
    this.save.update((d) => {
      d.seen.keep = true;
      if (saved) d.stats.saves++;
    });
    return saved ? this.reward(r.feats) : {};
  }

  private reward(feats: readonly FeatId[]): Echo {
    const ignited = this.streak.hit();
    const { fire, count } = this.streak;
    const coins = coinsFor(feats, fire);
    this.save.update((d) => {
      d.coins += coins;
      d.streak = Math.max(d.streak, count);
      for (const f of feats) d.feats[f]++;
    });
    if (ignited) this.stage.audio.ignite();
    this.burn();
    return { coins, fire, ignited };
  }

  private cool(): Echo {
    if (this.streak.miss()) this.stage.audio.douse();
    this.burn();
    return {};
  }

  /** Brings the ball, the stands and the scoreboard up to the streak. */
  private burn(): void {
    const { stage, streak } = this;
    stage.fire = streak.fire;
    stage.audio.heat(this.playing && streak.fire);
    stage.hud.streak(this.playing ? streak.count : 0);
  }

  toggleMute(): boolean {
    const muted = !this.save.data.muted;
    this.stage.audio.setMuted(muted);
    this.save.update((d) => {
      d.muted = muted;
    });
    return muted;
  }

  soundButton(): HTMLButtonElement {
    const face = (m: boolean): HTMLSpanElement => icon(m ? 'mute' : 'sound');
    const b = button(face(this.save.data.muted), {
      cls: 'round sound',
      aria: 'Sonido',
      onTap: () => {
        const m = this.toggleMute();
        b.replaceChildren(face(m));
        b.setAttribute('aria-pressed', String(!m));
        if (!m) this.stage.audio.tap();
      },
    });
    b.setAttribute('aria-pressed', String(!this.save.data.muted));
    return b;
  }

  // Pause -------------------------------------------------------------------

  private pause(): void {
    if (this.pausePanel || this.asking > 0 || this.wiping) return;
    this.stage.paused = true;
    this.stage.audio.back();
    this.pausePanel = h(
      'div.screen.modal',
      { role: 'dialog', 'aria-label': 'Pausa' },
      h(
        'div.card.center',
        h('h2', 'Pausa'),
        button('Seguir', { cls: 'sol wide', onTap: () => this.resume() }),
        button([icon('help'), 'Controles'], { cls: 'celeste wide', onTap: () => this.openControls() }),
        h('div.setting', h('span', 'Arquero'), keeperToggle(this)),
        h('div.row', this.soundButton(), button('Salir al menú', { cls: 'paper grow', onTap: () => this.leave() })),
      ),
    );
    this.layer.append(this.pausePanel);
    this.syncPlay();
  }

  /** The guide opens on top of whatever is there: the menu or the pause card. */
  openControls(onLesson?: () => void): void {
    if (this.guide) return;
    this.stage.audio.tap();
    this.guide = controlsCard(
      this,
      () => this.closeControls(),
      onLesson && ((): void => {
        this.closeControls();
        onLesson();
      }),
    );
    this.guide.classList.add('screen');
    this.layer.append(this.guide);
    this.syncPlay();
  }

  private closeControls(): void {
    this.guide?.remove();
    this.guide = null;
    // The pause card may be showing the old choice of keeper.
    this.pausePanel?.querySelector('.tabs')?.replaceWith(keeperToggle(this));
    this.syncPlay();
  }

  private resume(): void {
    this.pausePanel?.remove();
    this.pausePanel = null;
    this.stage.paused = false;
    this.stage.audio.tap();
    // Otherwise the space bar would press the pause button again.
    (document.activeElement as HTMLElement | null)?.blur();
    this.syncPlay();
  }

  /** Out of the mode in play and back to the menu. */
  leave(): void {
    this.resume();
    this.stage.cancelAll();
  }

  // Flow ----------------------------------------------------------------------

  async run(): Promise<never> {
    this.toMenu('home', 0);
    let go: HomeChoice = this.save.data.seen.tutorial ? await homeScreen(this) : 'tutorial';
    for (;;) {
      try {
        if (go === 'tutorial') await tutorialMode(this);
        else if (go === 'copa') await cupMode(this);
        else if (go === 'libres') await levelsMode(this);
        else if (go === 'carrera') await careerMode(this);
        else if (go === 'dia') await dailyMode(this);
        else if (go === 'subita') await survivalMode(this);
        else await lockerScreen(this);
      } catch (e) {
        if (!(e instanceof Cancelled)) console.error(e);
      }
      this.stage.cancelled = false;
      await this.backHome();
      go = await homeScreen(this);
    }
  }

  private async backHome(): Promise<void> {
    const { stage } = this;
    const change = stage.stadium.spec.id !== this.save.data.equipped.stadium || this.playing;
    const reset = (): void => {
      this.menu.leave();
      stage.clearToys();
      this.homeStadium();
      this.toMenu('home', change ? 0 : 0.9);
    };
    if (change) await this.wipe(reset);
    else reset();
  }
}
