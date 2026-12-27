import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const SCOPE = 'https://juego.test/';
const source = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8');

/** Runs the worker in a browser made of maps. `net` answers the requests. */
function worker(files: { url: string; revision: string | null }[], net: (url: string) => Promise<Response>, stores = new Map<string, Map<string, Response>>()) {
  const listeners = new Map<string, (e: unknown) => void>();
  const open = (name: string) => {
    let s = stores.get(name);
    if (!s) stores.set(name, (s = new Map()));
    return { match: async (href: string) => s.get(href)?.clone(), put: async (href: string, r: Response) => void s.set(href, r) };
  };
  const self = {
    __WB_MANIFEST: files,
    registration: { scope: SCOPE },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => {}) },
    addEventListener: (t: string, f: (e: unknown) => void) => listeners.set(t, f),
  };
  const caches = { open: async (n: string) => open(n), keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) };
  const fetch = vi.fn((r: string | { url: string }) => net(typeof r === 'string' ? r : r.url));
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch);
  const life = async (type: string): Promise<void> => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  const get = async (path: string, mode = 'cors'): Promise<string | null> => {
    let answer: Promise<Response> | null = null;
    listeners.get('fetch')!({ request: { url: SCOPE + path, method: 'GET', mode }, respondWith: (p: Promise<Response>) => (answer = p) });
    return answer && (await (await (answer as Promise<Response>)).text());
  };
  return { self, stores, fetch, life, get };
}

const build = (v: string) => [
  { url: 'index.html', revision: v },
  { url: `assets/index-${v}.js`, revision: null },
];
const online = (v: string) => async (url: string) => new Response(url.endsWith('.js') ? `js ${v}` : `página ${v}`);
const offline = async (): Promise<Response> => {
  throw new TypeError('sin conexión');
};

describe('service worker', () => {
  it('toma el control enseguida y borra las copias viejas, no las ajenas', async () => {
    const stores = new Map([`workbox-precache-v2-${SCOPE}`, 'pagina', 'al-angulo-vieja', 'otra-cosa'].map((n) => [n, new Map<string, Response>()]));
    const w = worker(build('b'), online('b'), stores);
    await w.life('install');
    await w.life('activate');
    expect(w.self.skipWaiting).toHaveBeenCalled();
    expect(w.self.clients.claim).toHaveBeenCalled();
    const left = [...stores.keys()];
    expect(left).toHaveLength(2);
    expect(left).toContain('otra-cosa');
  });

  it('la página sale primero de la red', async () => {
    let v = 'a';
    const w = worker(build('a'), (u) => online(v)(u));
    await w.life('install');
    v = 'b';
    expect(await w.get('', 'navigate')).toBe('página b');
    expect(await w.get('index.html', 'navigate')).toBe('página b');
    // Los archivos de esta versión no vuelven a bajar.
    expect(await w.get('assets/index-a.js')).toBe('js a');
    // Y los de la nueva pasan de largo, a la red.
    expect(await w.get('assets/index-b.js')).toBeNull();
  });

  it('sin conexión, o con el servidor caído, usa la copia de la misma versión', async () => {
    let net: (u: string) => Promise<Response> = online('a');
    const w = worker(build('a'), (u) => net(u));
    await w.life('install');
    net = offline;
    expect(await w.get('', 'navigate')).toBe('página a');
    expect(await w.get('assets/index-a.js')).toBe('js a');
    net = async () => new Response('uy', { status: 503 });
    expect(await w.get('', 'navigate')).toBe('página a');
  });

  it('con una conexión imposible no espera para siempre', async () => {
    vi.useFakeTimers();
    let net: (u: string) => Promise<Response> = online('a');
    const w = worker(build('a'), (u) => net(u));
    await w.life('install');
    net = () => new Promise(() => {});
    const page = w.get('', 'navigate');
    await vi.advanceTimersByTimeAsync(4100);
    expect(await page).toBe('página a');
    vi.useRealTimers();
  });

  it('si falta un archivo no se instala a medias', async () => {
    const w = worker(build('a'), async (u) => (u.endsWith('.js') ? new Response('no', { status: 404 }) : new Response('página a')));
    await expect(w.life('install')).rejects.toThrow('404');
  });
});
