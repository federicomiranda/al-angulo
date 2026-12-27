import '@fontsource/chango/latin-400.css';
import '@fontsource-variable/asap/wght.css';
import './ui/styles.css';
import { App } from './app';
import { openRenderer } from './core/gl';
import { keepFresh } from './pwa';
import { button, h } from './ui/dom';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLElement>('#ui')!;
const atMost = (ms: number, p: Promise<unknown>): Promise<unknown> => Promise.race([p, new Promise((r) => setTimeout(r, ms))]).catch(() => {});

async function boot(): Promise<void> {
  // Kits, boards and banners are painted with these fonts.
  const fonts = Promise.all([document.fonts.load('40px Chango', 'ÁNGULO10'), document.fonts.load('900 40px "Asap Variable"', '0123456789'), document.fonts.load('800 40px "Asap Variable"', 'ÁNGULO')]);
  let app: App;
  try {
    const [renderer] = await Promise.all([openRenderer(canvas), atMost(2500, fonts)]);
    app = new App(renderer, ui);
  } catch (e) {
    console.error(e);
    ui.replaceChildren(
      h(
        'div.fatal',
        h('h2', 'No pudimos prender las luces'),
        h('p', 'El navegador no nos dejó usar los gráficos 3D. Probá de nuevo. Si sigue igual, cerrá otras pestañas o abrí el juego en otro navegador.'),
        button('Probar de nuevo', { cls: 'sol', onTap: () => location.reload() }),
      ),
    );
    return;
  }
  if (import.meta.env.DEV) Object.assign(window, { app, stage: app.stage });
  const { stage } = app;
  await atMost(3000, stage.engine.curtainUp());
  stage.engine.start();
  document.body.classList.add('ready');
  keepFresh(() => app.idle);
  void stage.warmUp();
  await app.run();
}

void boot();
