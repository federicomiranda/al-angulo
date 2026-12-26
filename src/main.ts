import '@fontsource/chango/latin-400.css';
import '@fontsource-variable/asap/wght.css';
import './ui/styles.css';
import { App } from './app';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

async function boot(): Promise<void> {
  // The kits, boards and banners are painted with this font.
  await Promise.race([document.fonts.load('40px Chango', 'GOLAZÓÑ10'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  let app: App;
  try {
    app = new App(canvas, ui);
  } catch (e) {
    console.error(e);
    ui.innerHTML = '<div class="fatal"><h2>No pudimos prender las luces</h2><p>Golazo Party necesita WebGL. Probá con otro navegador o activá la aceleración por hardware.</p></div>';
    return;
  }
  if (import.meta.env.DEV) Object.assign(window, { app, stage: app.stage });
  app.stage.engine.start();
  document.body.classList.add('ready');
  await app.run();
}

void boot();
