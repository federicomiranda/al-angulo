import { Cancelled, Stage } from './game/stage';
import { MenuScene } from './game/menu';
import { Save } from './game/save';
import { careerMode } from './game/modes/career';
import { cupMode } from './game/modes/cup';
import { levelsMode } from './game/modes/levels';
import { button, h, icon } from './ui/dom';
import { homeScreen } from './ui/screens/home';
import { lockerScreen } from './ui/screens/locker';

/** Owns the save, the stage and the screens, and moves between modes. */
export class App {
  readonly save = new Save();
  readonly stage: Stage;
  readonly menu: MenuScene;
  private readonly layer = h('div.screens');
  private readonly pauseBtn: HTMLButtonElement;
  private readonly curtain = h('div.curtain', { 'aria-hidden': 'true' });
  private pausePanel: HTMLElement | null = null;
  private playing = false;
  /** Screens waiting for an answer: nothing to pause while one is open. */
  private asking = 0;
  private wiping = false;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    const { data } = this.save;
    this.stage = new Stage(canvas, ui, { muted: data.muted, stadium: data.equipped.stadium, ball: data.equipped.ball });
    this.pauseBtn = button(icon('pause'), { cls: 'round pause', aria: 'Pausa', onTap: () => this.pause() });
    this.pauseBtn.hidden = true;
    ui.append(this.pauseBtn, this.layer, this.curtain);
    this.menu = new MenuScene(this.stage);
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.playing) return;
      if (this.pausePanel) this.resume();
      else this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.playing && !this.pausePanel) this.pause();
    });
  }

  /** Shows a screen and resolves with whatever the player chose on it. */
  ask<T>(build: (done: (value: T) => void) => HTMLElement): Promise<T> {
    if (this.stage.cancelled) return Promise.reject(new Cancelled());
    this.asking++;
    this.pauseBtn.hidden = true;
    return new Promise((resolve) => {
      let el: HTMLElement | null = null;
      let closed = false;
      const done = (value: T): void => {
        if (closed) return;
        closed = true;
        this.asking--;
        this.pauseBtn.hidden = !this.playing || this.asking > 0;
        el?.classList.add('leaving');
        setTimeout(() => el?.remove(), 220);
        resolve(value);
      };
      el = build(done);
      el.classList.add('screen');
      this.layer.append(el);
      this.paintBars();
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
    this.pauseBtn.hidden = !on || this.asking > 0;
    this.stage.hud.show(on);
    if (on) this.menu.leave();
    else {
      this.stage.hud.top.replaceChildren();
      this.stage.engine.pip = null;
    }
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
        h('div.row', this.soundButton(), button('Salir al menú', { cls: 'paper grow', onTap: () => this.quit() })),
      ),
    );
    this.layer.append(this.pausePanel);
  }

  private resume(): void {
    this.pausePanel?.remove();
    this.pausePanel = null;
    this.stage.paused = false;
    this.stage.audio.tap();
  }

  private quit(): void {
    this.resume();
    this.stage.cancelAll();
  }

  // Flow ----------------------------------------------------------------------

  async run(): Promise<never> {
    this.toMenu('home', 0);
    for (;;) {
      const go = await homeScreen(this);
      try {
        if (go === 'copa') await cupMode(this);
        else if (go === 'libres') await levelsMode(this);
        else if (go === 'carrera') await careerMode(this);
        else await lockerScreen(this);
      } catch (e) {
        if (!(e instanceof Cancelled)) console.error(e);
      }
      this.stage.cancelled = false;
      await this.backHome();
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
