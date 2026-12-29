// MouthLife Offline PWA Service Worker
// Network-first for HTML/shell (instant updates when online) + cache-first for immutable hashed Vite bundles.

// Keep this name from now on (frozen at v8, 29 November): the shell is network-first and the bundles
// carry their content hash, so nothing needs a new name, and a new name would start an empty cache
// whose page is not stored until its bundles are (see below). Should it ever change anyway,
// `activate` carries the old caches' files over before deleting them, so a working copy remains.
const CACHE_NAME = 'mouthlife-shell-v8';
const SHELL_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './privacy.html',
];

// Hosts may send `Vary: Origin`; a module script asks with an Origin header and the stored copy was
// fetched without one, so a strict match misses it offline. These files are same-origin and their
// names carry their content hash, so the header cannot change what they hold.
const MATCH = { ignoreVary: true, ignoreSearch: false };

const UPDATE_WAIT_MS = 2000;
const GAME_PATH = new URL('./', self.location.href).pathname;
const isGamePage = (url) => url.pathname === GAME_PATH || url.pathname === GAME_PATH + 'index.html';

// The VR edition is published next to the game, at vr/, and has its own worker and its own store.
// Its requests pass straight through here: this worker would answer an offline one with the flat
// game's page, whose files are not under vr/, and the screen would stay blank.
const VR_PATH = new URL('./vr/', self.location.href).pathname;

// A stored page is only useful if the game can start from it with no connection. After an update
// the new page names new script and style files. A launch cut short just after the page arrived
// used to store that page without them, on top of the older page that still worked: a blank screen
// at every launch without a connection. So a page is stored only once every script and style file
// it names is stored. Until then the page from before stays, with its own files, and the game
// still starts. During an update, also check the new bundles before giving the browser the page.
// That protects the launch in progress as well as the next offline one.

// The script and style files a page names, as full addresses. The build writes them into the page
// as src="./assets/index-<hash>.js" and href="./assets/index-<hash>.css". Pictures do not count:
// the game starts without them.
const isBundle = (url) => /\.(?:m?js|css)$/i.test(url.pathname);

function namedBundles(html, pageUrl) {
  const named = [];
  // src=… or href=…, written in double quotes, single quotes or none.
  const attribute = /(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
  let found = attribute.exec(html);
  while (found) {
    const written = found[1] || found[2] || found[3] || '';
    try {
      // A page writes "&" as "&amp;"; the browser asks for the file with a plain "&".
      const url = new URL(written.replace(/&amp;/g, '&'), pageUrl);
      url.hash = '';
      if (
        url.origin === self.location.origin &&
        url.pathname.includes('/assets/') &&
        isBundle(url) &&
        named.indexOf(url.href) < 0
      ) {
        named.push(url.href);
      }
    } catch (e) {
      // Not an address at all, so not a file the game could need.
    }
    found = attribute.exec(html);
  }
  return named;
}

// Hosts can return their HTML error page with a 200. A module or stylesheet must actually load.
function usableBundle(url, res) {
  if (!res || res.status !== 200 || res.redirected) return false;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  return /\.css$/i.test(new URL(url).pathname)
    ? type === 'text/css'
    : /^(?:application|text)\/(?:x-)?(?:java|ecma)script$/.test(type);
}

async function bundleReady(cache, url, fetchMissing) {
  if (usableBundle(url, await cache.match(url, MATCH))) return true;
  if (!fetchMissing) return false;
  const res = await fetch(url, { cache: 'no-cache' }).catch(() => undefined);
  if (!usableBundle(url, res)) return false;
  // Wait for the entire response body. A dropped connection can follow successful headers.
  try {
    await cache.put(url, res.clone());
  } catch (error) {
    // A full store should still allow online play. Distinguish it from a broken download.
    try { await res.arrayBuffer(); } catch { return false; }
    throw error;
  }
  return true;
}

function bundlesAreStored(cache, html, pageUrl, fetchMissing) {
  const urls = namedBundles(html, pageUrl);
  // A truncated index or a host's error page may be HTML with status 200 but no game.
  if (isGamePage(new URL(pageUrl)) && !urls.some((u) => /\.m?js$/i.test(new URL(u).pathname))) {
    return Promise.resolve(false);
  }
  return Promise.all(urls.map((u) => bundleReady(cache, u, fetchMissing))).then((stored) => stored.every(Boolean));
}

async function savedPage(cache) {
  return (await cache.match('./index.html', MATCH)) || cache.match('./', MATCH);
}

// Stage only the scripts and styles needed at startup, and only when there is a previous game.
// The browser's module requests then find the staged files in the normal cache-first path.
async function pageForLaunch(req, res) {
  let fallback = res;
  let timer;
  async function check() {
    const cache = await caches.open(CACHE_NAME);
    const prior = await savedPage(cache);
    if (!prior || prior.redirected) return res;
    fallback = prior;
    if (res.status >= 500) return prior;
    if (!/^text\/html\b/i.test(res.headers.get('content-type'))) return prior;
    const probe = res.clone();
    let html;
    try {
      html = await probe.text();
    } catch {
      // If the stream failed after reading began, the navigation shares
      // that broken stream. If we could not even start the copy, leave
      // the browser its original network response.
      return probe.bodyUsed ? prior : res;
    }
    if (html === (await prior.clone().text())) return res;
    return (await bundlesAreStored(cache, html, req.url, true)) ? res : prior;
  }
  // Bound a stalled store or download. The running page's usual report can finish a slow update.
  try {
    const deadline = new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), UPDATE_WAIT_MS);
    });
    return await Promise.race([check(), deadline]);
  } catch {
    return res; // Storage unavailable. Let the browser load directly from the host.
  } finally {
    clearTimeout(timer);
  }
}

// Tabs can finish their page refreshes out of order. Compare request order only
// after all bundles are ready, separately for the two offline launch addresses.
// A failed update must never block an earlier complete copy.
let pageRequest = 0;
const readyPageRequests = new Map();

// Stores one answer from the network. A page waits for its bundles (see above); everything else
// (icons, the manifest) is stored as it comes.
function storeShell(cache, key, res, fetchMissing, requestId = 0) {
  // Read relative names against the address the page will open at.
  const page = new URL(typeof key === 'string' ? key : key.url, self.location.href);
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (!type.includes('text/html')) return isGamePage(page) ? Promise.resolve() : cache.put(key, res);
  // A page that reached us by way of a redirect cannot open the game later (browsers refuse to
  // start from one), so it must not take the place of a stored page that can.
  if (res.redirected) return Promise.resolve();
  return res
    .clone()
    .text()
    .then((html) => bundlesAreStored(cache, html, page.href, fetchMissing))
    .then((ready) => {
      if (!ready) return;
      if (isGamePage(page) && !page.search) {
        if (requestId < (readyPageRequests.get(page.pathname) || 0)) return;
        readyPageRequests.set(page.pathname, requestId);
      }
      return cache.put(key, res);
    });
}

// Stores an answer while the player already has it. Nothing in here may get in the way of that
// answer, so every failure ends here and the copy stored before stays as it was.
function storeLater(event, key, copy, requestId) {
  try {
    const stored = caches
      .open(CACHE_NAME)
      .then((cache) => storeShell(cache, key, copy, false, requestId))
      .catch(() => undefined);
    // Ask the browser to keep this worker awake until the page has been read and stored.
    event.waitUntil(stored);
  } catch (e) {
    // The answer is already on its way; the next launch stores it.
  }
}

// A page that reports in has started, so its bundles are stored: now the page itself can be, under
// both names it is opened by. Should the host hold a newer page by now, its bundles are downloaded
// first, and if one of them cannot be had the page stored before stays.
function storeStartedPage(cache) {
  const requestId = ++pageRequest;
  // Keep this background request out of the HTTP cache. Otherwise a stalled refresh
  // can hold the cache entry open and block the next tab's navigation to the same URL.
  return fetch('./', { cache: 'no-store' }).then((res) => {
    if (!res || res.status !== 200) return undefined;
    const second = res.clone();
    return storeShell(cache, './', res, true, requestId)
      .then(() => storeShell(cache, './index.html', second, false, requestId));
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        // One file at a time, so a page that has to wait for its bundles does not hold back the
        // icons, and one missing file does not hold back the rest.
        Promise.all(
          SHELL_URLS.map((u) =>
            fetch(u)
              .then((res) => (res && res.status === 200 ? storeShell(cache, u, res) : undefined))
              .catch(() => undefined)
          )
        )
      )
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

// Older "mouthlife-shell-" caches are folded into this one before they go: whatever this cache does
// not hold yet (the page and bundles that still start the game offline) is copied over, never on top
// of what it has. A renamed cache therefore never leaves a phone without a copy that starts.
function foldOldCaches() {
  return caches.open(CACHE_NAME).then((cache) =>
    caches.keys().then((keys) =>
      keys
        .filter((k) => k.startsWith('mouthlife-shell-') && k !== CACHE_NAME)
        .reduce(
          (done, name) =>
            done.then(() =>
              caches
                .open(name)
                .then((old) =>
                  old.keys().then((reqs) =>
                    reqs.reduce(
                      (copied, req) =>
                        copied.then(() =>
                          cache.match(req, MATCH).then((have) =>
                            have ? undefined : old.match(req, MATCH).then((res) => (res ? cache.put(req, res) : undefined))
                          )
                        ),
                      Promise.resolve()
                    )
                  )
                )
                .then(() => caches.delete(name))
            ),
          Promise.resolve()
        )
    )
  );
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    foldOldCaches()
      .catch(() => undefined)
      .then(() => self.clients.claim())
  );
});

// The page sends the hashed bundle URLs it loaded; cache them so the first visit already works offline.
const inFlightAssets = new Map();

function fetchAssetOnce(cache, url) {
  return cache.match(url, MATCH).then((hit) => {
    if (hit) return hit;
    const existing = inFlightAssets.get(url);
    if (existing) return existing.then((res) => res && res.clone());
    const task = fetch(url)
      .then((res) => {
        if (!res || res.status !== 200) return res;
        return cache
          .put(url, res.clone())
          .catch(() => undefined)
          .then(() => res);
      })
      .finally(() => {
        inFlightAssets.delete(url);
      });
    inFlightAssets.set(url, task);
    return task.then((res) => res && res.clone());
  });
}

function shellReadyForWarm(cache) {
  const key = './index.html';
  return cache.match(key, MATCH).then((hit) => hit || cache.match('./', MATCH)).then((pageRes) => {
    if (!pageRes) return false;
    const pageUrl = new URL(key, self.location.href).href;
    return pageRes.clone().text().then((html) => bundlesAreStored(cache, html, pageUrl, false));
  }).catch(() => false);
}

// The detailed models the page asked for, not yet fetched. On a first visit it asks before its own
// page is stored, and it asks only once a visit, so the request waits here for the page.
let wantedModels = [];

function warmWantedModels(cache) {
  return shellReadyForWarm(cache).then((ready) => {
    if (!ready) return undefined;
    const urls = wantedModels;
    wantedModels = [];
    // Serialize missing fetches so partial successes are kept and retries skip cached files.
    return urls.reduce(
      (chain, u) => chain.then(() => fetchAssetOnce(cache, u).catch(() => undefined)),
      Promise.resolve()
    );
  });
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || !Array.isArray(data.urls)) return;
  if (data.type === 'warm-models') {
    const modelUrls = data.urls.filter(
      (u) =>
        typeof u === 'string' &&
        u.startsWith(self.location.origin) &&
        u.includes('/assets/') &&
        /\.(?:mlp|webp)$/i.test(u.split('?')[0])
    );
    if (modelUrls.length === 0) return;
    // Noted before anything is awaited, so a page stored meanwhile finds the request.
    wantedModels = modelUrls.slice(0, 16);
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) => warmWantedModels(cache))
        .catch(() => undefined)
    );
    return;
  }
  if (data.type !== 'precache') return;
  const urls = data.urls.filter(
    (u) => typeof u === 'string' && u.startsWith(self.location.origin) && u.includes('/assets/')
  );
  if (urls.length === 0) return;
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        urls.slice(0, 40).map((u) =>
          isBundle(new URL(u))
            ? bundleReady(cache, u, true).catch(() => false)
            : cache.match(u, MATCH).then((hit) => hit || cache.add(u).catch(() => undefined))
        )
      )
        // The bundles are in, so the page that named them can be stored too.
        .then(() => storeStartedPage(cache))
        .catch(() => undefined)
        .then(() => warmWantedModels(cache))
        .catch(() => undefined)
    )
  );
});

// A connection can stall before the host sends even the page headers. Only abandon
// that request when a saved game can take its place. A first visit still needs the host.
async function fetchShell(event, req, gameNavigation, key) {
  const requestId = gameNavigation ? ++pageRequest : 0;
  let res;
  if (gameNavigation) {
    const controller = new AbortController();
    const network = fetch(req, { signal: controller.signal });
    let timer;
    try {
      const saved = new Promise((resolve) => {
        timer = setTimeout(async () => {
          try {
            const cache = await caches.open(CACHE_NAME);
            const prior = await savedPage(cache);
            if (prior && !prior.redirected) resolve({ prior });
          } catch {
            // A missing or unavailable store leaves the network request in charge.
          }
        }, UPDATE_WAIT_MS);
      });
      const result = await Promise.race([network.then((response) => ({ response })), saved]);
      if (result.prior) {
        controller.abort();
        return result.prior;
      }
      res = result.response;
    } finally {
      clearTimeout(timer);
    }
  } else {
    res = await fetch(req);
  }
  if (res && res.status === 200) storeLater(event, key, res.clone(), requestId);
  // Keep client errors and unrelated requests unchanged.
  if (gameNavigation && res && (res.status === 200 || res.status >= 500)) return pageForLaunch(req, res);
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(VR_PATH) || url.pathname + '/' === VR_PATH) return;

  // Bundled soundtrack (/music/*): streamed with Range requests straight from the network; 70 MB of
  // audio never belongs in the shell cache.
  if (url.pathname.includes('/music/')) return;

  // Immutable content-hashed Vite bundles (/assets/*): cache-first, populate on miss
  // A store that cannot be read or written never stands between the player and the network.
  if (url.pathname.includes('/assets/')) {
    let lookup;
    try { lookup = caches.match(req, MATCH); } catch (e) { lookup = undefined; }
    event.respondWith(
      Promise.resolve(lookup)
        .catch(() => undefined)
        .then((cached) => {
          // A first visit may have cached an HTML outage under a script or style
          // URL before any page was saved. Repair that entry on the next request.
          const bundle = isBundle(url);
          if (cached && (!bundle || usableBundle(url.href, cached))) return cached;
          const shared = inFlightAssets.get(url.href);
          if (shared) return shared.then((res) => (res ? res.clone() : fetch(req))).catch(() => fetch(req));
          return fetch(req).then((res) => {
            if (res && res.status === 200 && (!bundle || usableBundle(url.href, res))) {
              storeLater(event, req, res.clone());
            }
            return res;
          });
        })
    );
    return;
  }

  // Keep launch parameters on the network request, but don't let a home-screen
  // shortcut keep a separate, permanently stale copy of the game. An older
  // worker's query-specific entry is still useful if it's the only one left.
  const gameNavigation = req.mode === 'navigate' && isGamePage(url);
  const key = gameNavigation && url.search ? url.origin + url.pathname : req;
  event.respondWith(
    fetchShell(event, req, gameNavigation, key).catch(async () => {
      const cached = await caches.match(key, MATCH);
      if (cached) return cached;
      if (req.mode !== 'navigate') return Response.error();
      const index = await caches.match('./index.html', MATCH);
      if (index || key === req) return index;
      return (await caches.match('./', MATCH)) || caches.match(req, MATCH);
    })
  );
});
