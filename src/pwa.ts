/** How often an open game asks for a new version. */
const CHECK_EVERY = 20 * 60_000;

/** The entry script this page was loaded with. Its name changes with every build. */
const entry = (): string => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src.split('/').pop() ?? '';

/** True when the server already hands out another build. */
async function outdated(): Promise<boolean> {
  try {
    const page = await fetch('./', { cache: 'no-store' });
    return page.ok && entry() !== '' && !(await page.text()).includes(entry());
  } catch {
    // Offline: whatever is on screen is the newest there is.
    return false;
  }
}

/**
 * Registers the service worker and keeps the game on the latest deploy. A new
 * worker takes over at once; the page reloads as soon as nobody is playing.
 */
export function keepFresh(idle: () => boolean): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  // The very first install also takes control, but there is nothing to update.
  let known = serviceWorker.controller !== null;
  let waiting = 0;
  const reload = (): void => {
    clearInterval(waiting);
    if (idle()) location.reload();
    else waiting = window.setInterval(() => idle() && location.reload(), 1000);
  };
  serviceWorker.addEventListener('controllerchange', () => {
    if (known) void outdated().then((old) => old && reload());
    known = true;
  });
  void serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((worker) => {
      const check = (): void => {
        if (!document.hidden && navigator.onLine) void worker.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      setInterval(check, CHECK_EVERY);
    })
    .catch(() => {});
}
