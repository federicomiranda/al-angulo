import '@fontsource/chango/latin-400.css';
import '@fontsource-variable/asap/wght.css';
import './ui/styles.css';
import { App } from './app';
import { keepFresh } from './pwa';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

async function boot(): Promise<void> {
  // Kits, boards and banners are painted with these fonts.
  const fonts = Promise.all([document.fonts.load('40px Chango', 'ÁNGULO10'), document.fonts.load('900 40px "Asap Variable"', '0123456789'), document.fonts.load('800 40px "Asap Variable"', 'ÁNGULO')]);
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  let app: App;
  try {
    app = new App(canvas, ui);
  } catch (e) {
    console.error(e);
    ui.innerHTML = '<div class="fatal"><h2>No pudimos prender las luces</h2><p>Al Ángulo necesita WebGL. Probá con otro navegador o activá la aceleración por hardware.</p></div>';
    return;
  }
  if (import.meta.env.DEV) Object.assign(window, { app, stage: app.stage });
  app.stage.engine.start();
  document.body.classList.add('ready');
  keepFresh(() => app.idle);
  await app.run();
}

void boot();
