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

// The VR edition is published next to the game, at vr/, and has its own worker and its own store.
// Its requests pass straight through here: this worker would answer an offline one with the flat
// game's page, whose files are not under vr/, and the screen would stay blank.
const VR_PATH = new URL('./vr/', self.location.href).pathname;

// A stored page is only useful if the game can start from it with no connection. After an update
// the new page names new script and style files. A launch cut short just after the page arrived
// used to store that page without them, on top of the older page that still worked: a blank screen
// at every launch without a connection. So a page is stored only once every script and style file
// it names is stored. Until then the page from before stays, with its own files, and the game
// still starts. This only decides what is kept for later: what the player is sent right now does
// not change, and no stored file is ever deleted.

// The script and style files a page names, as full addresses. The build writes them into the page
// as src="./assets/index-<hash>.js" and href="./assets/index-<hash>.css". Pictures do not count:
// the game starts without them.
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
        /\.(?:m?js|css)$/i.test(url.pathname) &&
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

// True when every script and style file the page names is stored. `fetchMissing` is used only once
// a page has started: a file that is not stored yet is then downloaded first, and if that download
// fails the promise fails, so the caller stores nothing.
function bundlesAreStored(cache, html, pageUrl, fetchMissing) {
  return Promise.all(
    namedBundles(html, pageUrl).map((u) =>
      cache.match(u, MATCH).then((hit) => {
        if (hit) return true;
        return fetchMissing ? cache.add(u).then(() => true) : false;
      })
    )
  ).then((stored) => stored.every(Boolean));
}

// Stores one answer from the network. A page waits for its bundles (see above); everything else
// (icons, the manifest) is stored as it comes.
function storeShell(cache, key, res, fetchMissing) {
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (!type.includes('text/html')) return cache.put(key, res);
  // A page that reached us by way of a redirect cannot open the game later (browsers refuse to
  // start from one), so it must not take the place of a stored page that can.
  if (res.redirected) return Promise.resolve();
  // The address the page will be opened at, which is what its "./assets/…" names are read against.
  const pageUrl = new URL(typeof key === 'string' ? key : key.url, self.location.href).href;
  return res
    .clone()
    .text()
    .then((html) => bundlesAreStored(cache, html, pageUrl, fetchMissing))
    .then((ready) => (ready ? cache.put(key, res) : undefined));
}

// Stores an answer while the player already has it. Nothing in here may get in the way of that
// answer, so every failure ends here and the copy stored before stays as it was.
function storeLater(event, key, copy) {
  try {
    const stored = caches
      .open(CACHE_NAME)
      .then((cache) => storeShell(cache, key, copy))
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
  return fetch('./').then((res) => {
    if (!res || res.status !== 200) return undefined;
    const second = res.clone();
    return storeShell(cache, './', res, true).then(() => storeShell(cache, './index.html', second));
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
          cache.match(u, MATCH).then((hit) => hit || cache.add(u).catch(() => undefined))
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
          if (cached) return cached;
          const shared = inFlightAssets.get(url.href);
          if (shared) return shared.then((res) => (res ? res.clone() : fetch(req))).catch(() => fetch(req));
          return fetch(req).then((res) => {
            if (res && res.status === 200) {
              storeLater(event, req, res.clone());
            }
            return res;
          });
        })
    );
    return;
  }

  // HTML navigation & app shell: network-first so deployments never go stale, fallback to cache offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          storeLater(event, req, copy);
        }
        return res;
      })
      .catch(() =>
        caches.match(req, MATCH).then((cached) => cached || (req.mode === 'navigate' ? caches.match('./index.html', MATCH) : Response.error()))
      )
  );
});
