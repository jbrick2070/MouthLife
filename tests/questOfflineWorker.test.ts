import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { keepForOffline, type OfflineState, type WorkerHost } from '../src/quest/offline';

// The VR edition's offline worker runs by itself in the browser, so its text is read and run here
// against a pretend site and file store, with its two slots filled the way the build fills them
// (vite.config.ts, questPage).
const SOURCE = readFileSync(join(__dirname, '..', 'src/quest/offlineWorker.js'), 'utf8');
const BASE = 'https://kids.example/MouthLife/vr/';

const pageOf = (build: string) =>
  `<!DOCTYPE html><link rel="icon" href="./quest-icon.svg" /><script type="module" crossorigin src="./assets/quest-${build}.js"></script><link rel="modulepreload" crossorigin href="./assets/three-AAA.js"><!-- ${build} -->`;
const filesOf = (build: string) => ['./index.html', './quest-icon.svg', './assets/de-LANG.js', `./assets/quest-${build}.js`, './assets/three-AAA.js', './assets/tower-PROP.mlp'];

interface Stored {
  body: string;
  status: number;
  type: string;
}

/** What the worker asks with: an address, or a request (the browser's, or the worker's copy of it). */
type Ask = string | { url: string; cache?: string };

/**
 * The website's vr/ folder. An update replaces every file: the old hashed names are gone.
 * With `browserCache` set, the browser keeps each answer for a while, as it does for a host that sends
 * `Cache-Control: max-age` (GitHub Pages: ten minutes): a plain request is then answered from that
 * copy without asking the site, and only a `no-cache` request goes to the site.
 */
class Site {
  online = true;
  files = new Map<string, string>();
  asked: string[] = [];
  browserCache: Map<string, string> | null = null;

  deploy(build: string, without: string[] = []): void {
    this.files = new Map(filesOf(build).filter((f) => !without.includes(f)).map((f) => [this.url(f), f === './index.html' ? pageOf(build) : `${f} of the site`]));
    if (this.files.has(this.url('./index.html'))) this.files.set(BASE, pageOf(build));
  }

  url(ask: Ask): string {
    return new URL(typeof ask === 'string' ? ask : ask.url, BASE).href;
  }

  fetch = async (ask: Ask, init?: { cache?: string; signal?: AbortSignal }): Promise<Response> => {
    const url = this.url(ask);
    const type = url.endsWith('.js') ? 'text/javascript' : url.endsWith('.css') ? 'text/css'
      : url.includes('/assets/') ? 'application/octet-stream' : 'text/html';
    const headers = { 'Content-Type': type };
    const cacheMode = init?.cache ?? (typeof ask === 'string' ? undefined : ask.cache) ?? 'default';
    const kept = cacheMode === 'default' ? this.browserCache?.get(url) : undefined;
    if (kept !== undefined) return new Response(kept, { status: 200, headers });
    this.asked.push(url);
    if (!this.online) throw new TypeError('Failed to fetch');
    const body = this.files.get(url);
    if (body === undefined) return new Response('not here', { status: 404 });
    this.browserCache?.set(url, body);
    return new Response(body, { status: 200, headers });
  };
}

/**
 * The browser's Request, as far as the worker uses it: a copy of a request with an option. A page
 * request copied with an option stops being a `navigate` request (the Fetch standard makes it
 * `same-origin`); the address and the method stay.
 */
class RequestCopy {
  readonly url: string;
  readonly method: string;
  readonly mode: string;
  readonly cache: string;
  constructor(from: { url: string; method?: string; mode?: string; cache?: string }, init: { cache?: string } = {}) {
    this.url = from.url;
    this.method = from.method ?? 'GET';
    this.mode = from.mode === 'navigate' && Object.keys(init).length > 0 ? 'same-origin' : (from.mode ?? 'cors');
    this.cache = init.cache ?? from.cache ?? 'default';
  }
}

class Store {
  readonly files = new Map<string, Stored>();
  constructor(private readonly site: Site) {}
  async match(ask: Ask): Promise<Response | undefined> {
    const hit = this.files.get(this.site.url(ask));
    return hit && new Response(hit.body, { status: hit.status, headers: { 'Content-Type': hit.type } });
  }
  async put(ask: string, answer: Response): Promise<void> {
    this.files.set(this.site.url(ask), { body: await answer.text(), status: answer.status, type: answer.headers.get('content-type') ?? '' });
  }
}

class Stores {
  readonly all = new Map<string, Store>();
  constructor(private readonly site: Site) {}
  async keys(): Promise<string[]> {
    return [...this.all.keys()];
  }
  async open(name: string): Promise<Store> {
    let store = this.all.get(name);
    if (!store) this.all.set(name, (store = new Store(this.site)));
    return store;
  }
  async delete(name: string): Promise<boolean> {
    return this.all.delete(name);
  }
}

/** One running copy of the worker, as built for `build`. */
function startWorker(build: string, site: Site, stores: Stores, RequestCtor: unknown = RequestCopy) {
  const handlers = new Map<string, (event: unknown) => void>();
  const calls = { skipWaiting: 0, claim: 0 };
  const self = {
    registration: { scope: BASE },
    addEventListener: (type: string, handler: (event: unknown) => void) => void handlers.set(type, handler),
    skipWaiting: async () => void calls.skipWaiting++,
    clients: { claim: async () => void calls.claim++ },
  };
  const text = SOURCE.replace("'__VR_BUILD__'", JSON.stringify(build)).replace("['__VR_FILES__']", JSON.stringify(filesOf(build)));
  expect(text).not.toContain('__VR_');
  new Function('self', 'caches', 'fetch', 'Response', 'Request', text)(self, stores, site.fetch, Response, RequestCtor);

  const lifecycle = (type: 'install' | 'activate') => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(type)!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    return work;
  };
  return {
    calls,
    install: () => lifecycle('install'),
    activate: () => lifecycle('activate'),
    /** The worker's answer, or 'left alone' when it lets the browser handle the request. */
    async ask(url: string, { method = 'GET', mode = 'cors' } = {}): Promise<Response | 'left alone'> {
      let answer: Promise<Response> | null = null;
      handlers.get('fetch')!({ request: { url: new URL(url, BASE).href, method, mode }, respondWith: (a: Promise<Response>) => (answer = a) });
      return answer ? await answer : 'left alone';
    },
  };
}

const bodyOf = async (answer: Response | 'left alone') => (answer === 'left alone' ? answer : answer.type === 'error' ? 'no answer' : answer.text());

async function visited(build: string, site = new Site(), stores = new Stores(site)) {
  site.deploy(build);
  const worker = startWorker(build, site, stores);
  await worker.install();
  await worker.activate();
  return { site, stores, worker };
}

describe("the VR edition's offline worker", () => {
  it('stores the whole build on the first visit, so the page and every file open with no connection', async () => {
    const { site, stores, worker } = await visited('V1');
    expect([...stores.all.keys()]).toEqual(['mouthlife-vr-V1']);
    site.online = false;
    for (const address of ['./', './index.html', './?from=menu']) {
      expect(await bodyOf(await worker.ask(address, { mode: 'navigate' }))).toBe(pageOf('V1'));
    }
    for (const file of filesOf('V1').slice(1)) expect(await bodyOf(await worker.ask(file))).toBe(`${file} of the site`);
    await expect(worker.ask('./assets/quest-V9.js')).rejects.toThrow('Failed to fetch');
  });

  it('asks the site for the page first and the store first for everything else', async () => {
    const { site, worker } = await visited('V1');
    site.deploy('V2');
    site.asked = [];
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(await bodyOf(await worker.ask('./assets/three-AAA.js'))).toBe('./assets/three-AAA.js of the site');
    // Only the new script needs checking. The page can use that copy without a second download.
    expect(site.asked).toEqual([BASE, site.url('./assets/quest-V2.js')]);
    expect(await bodyOf(await worker.ask('./assets/quest-V2.js'))).toBe('./assets/quest-V2.js of the site');
    expect(site.asked).toEqual([BASE, site.url('./assets/quest-V2.js')]);
    site.online = false;
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
  });

  it('keeps a working online launch through an incomplete update, then accepts the repaired build', async () => {
    const { site, stores, worker } = await visited('V1');
    site.deploy('V2', ['./assets/quest-V2.js']);
    await expect(startWorker('V2', site, stores).install()).rejects.toThrow(/404/);
    const html = await bodyOf(await worker.ask('./', { mode: 'navigate' }));
    expect(html).toBe(pageOf('V1'));
    const entry = html.match(/src="([^"]+\.js)"/)![1];
    expect(await bodyOf(await worker.ask(entry))).toBe('./assets/quest-V1.js of the site');
    site.deploy('V2');
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(await bodyOf(await worker.ask('./assets/quest-V2.js'))).toBe('./assets/quest-V2.js of the site');
  });

  it.each(['./assets/third-V2.js', './assets/style-V2.css', './assets/main-FgHiJk34.js'])('checks the other startup bundles too, including %s', async (file) => {
    const { site, worker } = await visited('V1');
    site.deploy('V2');
    site.files.set(BASE, pageOf('V2') + `<link href="${file}">`);
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
    expect(site.asked).toContain(site.url(file));
  });

  it('serves the online page without probing bundles when the offline store is gone', async () => {
    const { site, stores, worker } = await visited('V1');
    stores.all.clear();
    site.deploy('V2');
    site.asked = [];
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(site.asked).toEqual([BASE]);
    expect(await bodyOf(await worker.ask('./assets/quest-V2.js'))).toBe('./assets/quest-V2.js of the site');
  });

  it('uses a waiting worker’s verified script without downloading it again', async () => {
    const { site, stores, worker } = await visited('V1');
    site.deploy('V2');
    await startWorker('V2', site, stores).install();
    site.asked = [];
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(await bodyOf(await worker.ask('./assets/quest-V2.js'))).toBe('./assets/quest-V2.js of the site');
    expect(site.asked).toEqual([BASE]);
  });

  it('still serves a working online update when there is no space to store the new script', async () => {
    const { site, stores, worker } = await visited('V1');
    site.deploy('V2');
    vi.spyOn(await stores.open('mouthlife-vr-V1'), 'put').mockRejectedValue(new Error('Quota exceeded'));
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(await bodyOf(await worker.ask('./assets/quest-V2.js'))).toBe('./assets/quest-V2.js of the site');
    site.online = false;
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
  });

  it.each(['broken body', 'plain text'])('keeps the previous VR launch after a 200 with %s', async (failure) => {
    const site = new Site();
    const fetch = site.fetch;
    let interrupted = true;
    site.fetch = (ask, init) => {
      if (!interrupted || !site.url(ask).endsWith('quest-V2.js')) return fetch(ask, init);
      if (failure === 'plain text') return Promise.resolve(new Response('temporarily unavailable'));
      return Promise.resolve(new Response(new ReadableStream({
        start(controller) { controller.error(new Error('connection dropped')); },
      }), { headers: { 'Content-Type': 'application/javascript' } }));
    };
    const { worker, stores } = await visited('V1', site);
    site.deploy('V2');
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
    await expect(startWorker('V2', site, stores).install()).rejects.toThrow();
    expect(await stores.keys()).toEqual(['mouthlife-vr-V1']);
    interrupted = false;
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(await bodyOf(await worker.ask('./assets/quest-V2.js'))).toBe('./assets/quest-V2.js of the site');
  });

  it.each(['', 'assets/quest-V2.js'])('cancels a stalled VR update at ./%s and allows a retry', async (path) => {
    const site = new Site();
    const fetch = site.fetch;
    let aborted = false;
    site.fetch = (ask, init) => {
      if (aborted || site.url(ask) !== BASE + path) return fetch(ask, init);
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
      });
    };
    const { worker } = await visited('V1', site);
    site.deploy('V2');
    vi.useFakeTimers();
    try {
      const page = worker.ask('./', { mode: 'navigate' }).then(bodyOf);
      const limit = new Promise<string>((resolve) => setTimeout(() => resolve('still waiting'), 3000));
      const result = Promise.race([page, limit]);
      await vi.advanceTimersByTimeAsync(3000);
      expect(await result).toBe(pageOf('V1'));
      expect(aborted).toBe(true);
      expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not copy an older worker’s plain-text error into the next offline build', async () => {
    const { site, stores, worker } = await visited('V1');
    const script = './assets/three-AAA.js';
    await (await stores.open('mouthlife-vr-V1')).put(script, new Response('server error'));
    expect(await bodyOf(await worker.ask(script))).toBe(script + ' of the site');
    site.deploy('V2');
    const next = startWorker('V2', site, stores);
    await next.install();
    await next.activate();
    site.online = false;
    expect(await bodyOf(await next.ask(script))).toBe(script + ' of the site');
  });

  it('rejects a host’s HTML fallback for a missing script on both install and navigation', async () => {
    const site = new Site();
    const fetch = site.fetch;
    site.fetch = (ask, init) => site.url(ask).endsWith('quest-V2.js')
      ? Promise.resolve(new Response('not found', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
      : fetch(ask, init);
    const { stores, worker } = await visited('V1', site);
    site.deploy('V2');
    await expect(startWorker('V2', site, stores).install()).rejects.toThrow(/answered HTML/);
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
  });

  it("asks the site for the page past the browser's own cache, so a page kept from the previous build is never shown over the new build's store", async () => {
    const site = new Site();
    site.browserCache = new Map();
    const stores = new Stores(site);
    const { worker: first } = await visited('V1', site, stores);
    // The player opens the page: the browser keeps its own copy of the V1 page for a while.
    expect(await bodyOf(await first.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
    expect(site.browserCache.get(BASE)).toBe(pageOf('V1'));

    // The site moves on; the new worker stores V2, the page closes, and V1's store is deleted.
    site.deploy('V2');
    const second = startWorker('V2', site, stores);
    await second.install();
    await second.activate();
    expect([...stores.all.keys()]).toEqual(['mouthlife-vr-V2']);

    // Opened again while the browser still holds the V1 page: the V1 page would name quest-V1.js,
    // which neither the store nor the site has any more.
    site.asked = [];
    expect(await bodyOf(await second.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
    expect(site.asked).toEqual([BASE]);

    // With no connection the stored page still answers (the browser's copy is not asked for either).
    site.online = false;
    expect(await bodyOf(await second.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
  });

  it('still answers with the page where the browser will not copy a page request', async () => {
    const site = new Site();
    const stores = new Stores(site);
    site.deploy('V1');
    class NoCopies {
      constructor() {
        throw new TypeError('Cannot construct a Request with a Request whose mode is "navigate"');
      }
    }
    const worker = startWorker('V1', site, stores, NoCopies);
    await worker.install();
    await worker.activate();
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
    site.online = false;
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
  });

  it("leaves the web game's files, its songs and anything that is not a plain request alone", async () => {
    const { worker } = await visited('V1');
    expect(await worker.ask('../')).toBe('left alone');
    expect(await worker.ask('../music/tokyo.m4a')).toBe('left alone');
    expect(await worker.ask('https://elsewhere.example/assets/x.js')).toBe('left alone');
    expect(await worker.ask('./', { method: 'POST' })).toBe('left alone');
  });

  it('downloads only what changed, waits for open pages to close, then clears only its own old store', async () => {
    const { site, stores, worker: first } = await visited('V1');
    await stores.open('mouthlife-shell-v8');
    site.deploy('V2');
    site.asked = [];
    const second = startWorker('V2', site, stores);
    await second.install();
    expect(site.asked.map((u) => u.slice(BASE.length)).sort()).toEqual(['assets/quest-V2.js', 'index.html', 'quest-icon.svg']);
    // An open page of the first build can still start a language or landmark it has not asked for yet.
    expect(second.calls.skipWaiting).toBe(0);
    site.online = false;
    expect(await bodyOf(await first.ask('./assets/quest-V1.js'))).toBe('./assets/quest-V1.js of the site');

    await second.activate();
    expect([...stores.all.keys()].sort()).toEqual(['mouthlife-shell-v8', 'mouthlife-vr-V2']);
    expect(await bodyOf(await second.ask('./', { mode: 'navigate' }))).toBe(pageOf('V2'));
  });

  it('keeps the build that works when an update cannot be stored whole', async () => {
    const { site, stores, worker } = await visited('V1');
    site.deploy('V2', ['./assets/quest-V2.js']);
    await expect(startWorker('V2', site, stores).install()).rejects.toThrow('./assets/quest-V2.js answered 404');
    expect([...stores.all.keys()]).toEqual(['mouthlife-vr-V1']);
    site.online = false;
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe(pageOf('V1'));
  });

  it('never stores the page of another build, which would open blank', async () => {
    const site = new Site();
    const stores = new Stores(site);
    site.deploy('V2');
    for (const [url, body] of [...site.files]) if (url.includes('quest-V2')) site.files.set(url.replace('V2', 'V1'), body);
    await expect(startWorker('V1', site, stores).install()).rejects.toThrow('the page belongs to another build: ./assets/quest-V2.js');
    expect(stores.all.size).toBe(0);
  });

  it('with nothing stored and no connection, the page fails plainly', async () => {
    const site = new Site();
    const stores = new Stores(site);
    site.online = false;
    const worker = startWorker('V1', site, stores);
    expect(await bodyOf(await worker.ask('./', { mode: 'navigate' }))).toBe('no answer');
  });
});

describe('what the VR page says about offline play', () => {
  async function reported(host: WorkerHost | undefined, then?: () => void): Promise<OfflineState[]> {
    const said: OfflineState[] = [];
    await keepForOffline(host, (state) => said.push(state));
    then?.();
    return said;
  }
  const installing = () => {
    const listeners: Array<() => void> = [];
    const worker = { state: 'installing', addEventListener: (_type: 'statechange', listener: () => void) => void listeners.push(listener) };
    return { worker, becomes: (state: string) => ((worker.state = state), listeners.forEach((l) => l())) };
  };

  it('is ready once every file is stored', async () => {
    const { worker, becomes } = installing();
    const register = vi.fn(async () => ({ active: null, waiting: null, installing: worker }));
    expect(await reported({ register }, () => becomes('installed'))).toEqual(['saving', 'ready']);
    expect(register).toHaveBeenCalledWith('./sw.js');
  });

  it('says at once that an earlier visit stored the game', async () => {
    expect(await reported({ register: async () => ({ active: {}, waiting: null, installing: null }) })).toEqual(['ready']);
  });

  it('says so when the game could not be stored or the browser has no offline store', async () => {
    const { worker, becomes } = installing();
    expect(await reported({ register: async () => ({ active: null, waiting: null, installing: worker }) }, () => becomes('redundant'))).toEqual(['saving', 'unavailable']);
    expect(await reported(undefined)).toEqual(['unavailable']);
    expect(await reported({ register: async () => Promise.reject(new Error('refused')) })).toEqual(['unavailable']);
  });
});
