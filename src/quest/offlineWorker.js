// MouthLife VR: the offline worker. The build writes it next to the VR page as sw.js.
//
// FILES is the list of every file in the build (vite.config.ts, questPage), so a single visit stores
// the whole VR edition and a headset can start it with no connection. The web game next door has its
// own worker (public/sw.js) and its own store; neither touches the other's files.

const BUILD = '__VR_BUILD__';
const FILES = ['__VR_FILES__'];
const STORE_PREFIX = 'mouthlife-vr-';
const STORE = STORE_PREFIX + BUILD;
const PAGE = './index.html';

// Hosts may send `Vary: Origin`; a module script asks with an Origin header and the stored copy was
// fetched without one, so a strict match would miss it offline. The names carry the content's hash.
const MATCH = { ignoreVary: true };

const isHashed = (file) => file.startsWith('./assets/');

/** The script and style files a page starts from. */
function bundlesNamedIn(html) {
  return [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
}

// A static host may serve an error document with a successful status. The browser
// checks script and style MIME types even when a response comes from an old cache.
function usableAsset(file, res) {
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (file.endsWith('.js')) return /^(?:application|text)\/(?:x-)?(?:java|ecma)script$/.test(type);
  if (file.endsWith('.css')) return type === 'text/css';
  return type !== 'text/html';
}

async function download(file, revalidate, signal) {
  const res = await fetch(file, revalidate ? { cache: 'no-cache', signal } : undefined);
  if (res.status !== 200 || res.redirected) throw new Error(`${file} answered ${res.status}`);
  // Some hosts serve their HTML fallback with status 200 when a bundle is absent.
  if (isHashed(file) && /^text\/html\b/i.test(res.headers.get('content-type'))) throw new Error(`${file} answered HTML`);
  if (isHashed(file) && !usableAsset(file, res)) throw new Error(`${file} has the wrong content type`);
  return res;
}

async function storeOne(store, earlier, file) {
  if (isHashed(file)) {
    // The same name in an earlier build is the same file: no need to download it again.
    for (const old of earlier) {
      const kept = await old.match(file, MATCH);
      if (kept && usableAsset(file, kept)) return store.put(file, kept);
    }
  }
  const res = await download(file, !isHashed(file));
  if (file === PAGE) {
    // The site may have moved on since this worker was fetched. A page from another build would name
    // files that are not stored here, and would open blank offline.
    const bundles = bundlesNamedIn(await res.clone().text());
    const missing = bundles.filter((f) => !FILES.includes(f));
    if (bundles.length === 0 || missing.length > 0) throw new Error(`the page belongs to another build: ${missing.join(' ')}`);
  }
  return store.put(file, res);
}

/** Stores the whole build, or nothing: a half-stored edition must never replace one that works. */
async function storeBuild() {
  const names = (await caches.keys()).filter((name) => name.startsWith(STORE_PREFIX) && name !== STORE);
  const earlier = await Promise.all(names.map((name) => caches.open(name)));
  const store = await caches.open(STORE);
  try {
    await Promise.all(FILES.map((file) => storeOne(store, earlier, file)));
  } catch (err) {
    await caches.delete(STORE);
    throw err;
  }
}

async function fromStore(request) {
  try {
    const hit = await (await caches.open(STORE)).match(request, MATCH);
    const reqPath = typeof request === 'string' ? request : new URL(request.url).pathname;
    const asset = reqPath.includes('/assets/');
    if (hit && (!asset || usableAsset(reqPath, hit))) return hit;
    if (asset) {
      const names = (await caches.keys()).filter((n) => n.startsWith(STORE_PREFIX) && n !== STORE);
      for (const name of names) {
        const fallback = await (await caches.open(name)).match(request, MATCH);
        if (fallback && usableAsset(reqPath, fallback)) return fallback;
      }
    }
    return undefined;
  } catch {
    return undefined; // the store cannot be read: the network still can be asked
  }
}

/**
 * The page's request again, asked past the browser's own cache. A host may let that cache keep a page
 * for minutes (GitHub Pages: ten), and the previous build's page would name files this worker deleted
 * with the previous build's store. Copying a page request with an option is allowed (its mode becomes
 * same-origin, and a redirect is still handed back unfollowed); should a browser refuse, it is asked as it came.
 */
function pastBrowserCache(request) {
  try {
    return new Request(request, { cache: 'no-cache' });
  } catch {
    return request;
  }
}

/** A deploy can publish index.html before its entry script. Keep the working page until the new one can start. */
async function navigate(request) {
  const fallback = await fromStore(PAGE);
  if (!fallback) return fetch(pastBrowserCache(request));

  // Bound the launch check independently of the full offline installation. Cancel
  // stalled requests so the next navigation can actually retry the same URLs.
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      stageUpdate(request, fallback, controller.signal),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          resolve(fallback);
          controller.abort();
        }, 2000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function stageUpdate(request, fallback, signal) {
  const res = await fetch(pastBrowserCache(request), { signal });
  if (!res || res.status !== 200 || res.redirected) return fallback;
  const bundles = bundlesNamedIn(await res.clone().text());
  if (!bundles.length) return fallback;
  const changed = [...new Set(bundles.filter((file) => !FILES.includes(file)))];
  if (!changed.length) return res;
  const store = await caches.open(STORE).catch(() => null);
  await Promise.all(changed.map(async (file) => {
    if (!new URL(file, self.registration.scope).href.startsWith(self.registration.scope + 'assets/')) {
      throw new Error('Bundle outside the VR build');
    }
    if (await fromStore(file)) return;
    const asset = await download(file, true, signal);
    // A dropped body and a full cache both reject put(). Only the latter can
    // still launch online. Read the other copy on failure to tell them apart.
    if (store) {
      try {
        await store.put(file, asset.clone());
        return;
      } catch { /* verify the download below */ }
    }
    await asset.arrayBuffer();
  }));
  return res;
}

// No skipWaiting: a new build waits until every open VR page is closed. A page that is already open
// may still ask for a language or a landmark from its own build, which only the old store has.
self.addEventListener('install', (event) => event.waitUntil(storeBuild()));

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(STORE_PREFIX) && n !== STORE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request).catch(async () => (await fromStore(PAGE)) ?? Response.error()));
    return;
  }
  event.respondWith(fromStore(request).then((stored) => stored ?? fetch(request)));
});
