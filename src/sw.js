/*
 * Service worker. The page always comes from the network when there is one, so
 * a new deploy shows up on the very next visit. The rest of the files carry
 * their version in the name and come from the cache, which also makes the game
 * work offline. Every build has a cache of its own, whole or not at all.
 */

/** Files of this build, written here by the build: { url, revision }. */
const FILES = self.__WB_MANIFEST;
const PAGE = new URL('index.html', self.registration.scope).href;
/** With a hopeless connection, the stored page answers after this long. */
const PATIENCE = 4000;

const version = (text) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
const CACHE = `al-angulo-${version(JSON.stringify(FILES))}`;
const hrefOf = (file) => new URL(file.url, self.registration.scope).href;
const ASSETS = new Set(FILES.map(hrefOf).filter((href) => href !== PAGE));

/** Caches of older builds, the ones made by Workbox included. Whatever else lives on this origin is left alone. */
const isOld = (name) => name !== CACHE && (name.startsWith('al-angulo-') || name === 'pagina' || (name.startsWith('workbox-') && name.endsWith(self.registration.scope)));

async function store() {
  const cache = await caches.open(CACHE);
  await Promise.all(
    FILES.map(async (file) => {
      const href = hrefOf(file);
      // Files without a version in their name have to skip the cache of the browser.
      const res = await fetch(href, { cache: file.revision ? 'reload' : 'default' });
      if (!res.ok) throw new Error(`${res.status} ${href}`);
      await cache.put(href, res);
    }),
  );
}

async function takeOver() {
  for (const name of await caches.keys()) if (isOld(name)) await caches.delete(name);
  await self.clients.claim();
}

const stored = async (href) => (await caches.open(CACHE)).match(href);

async function page(request) {
  const network = fetch(request, { cache: 'no-cache' });
  // If it loses the race it may still fail later, with nobody listening.
  network.catch(() => {});
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE));
  try {
    const res = await Promise.race([network, late]);
    if (res && res.status < 500) return res;
  } catch {
    // Offline.
  }
  return (await stored(PAGE)) ?? network;
}

async function asset(request) {
  return (await stored(request.url)) ?? fetch(request);
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(store());
});

self.addEventListener('activate', (e) => e.waitUntil(takeOver()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') e.respondWith(page(request));
  else if (ASSETS.has(request.url)) e.respondWith(asset(request));
});
