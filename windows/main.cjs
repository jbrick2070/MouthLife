const { app, BrowserWindow, dialog, Menu, protocol, session, shell } = require('electron');
const { spawnSync } = require('node:child_process');
const { appendFileSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const { localAddress, serveAsset, startURL } = require('./assets.cjs');
const folderURL = startURL.slice(0, startURL.lastIndexOf('/') + 1);
const outbound = new Set(require('./outbound.json'));
const metadata = require('./package.json');

const isMsix = process.windowsStore === true;
const hasMsixIdentity = Object.hasOwn(metadata, 'msixPackageFamilyName');

function verifiedMsixPackageRoot() {
  const expected = metadata.msixPackageFamilyName;
  if (!isMsix || typeof expected !== 'string' || expected !== expected.trim() ||
      !/^[A-Za-z0-9.-]{3,50}_[a-z0-9]{13}$/.test(expected)) {
    throw new Error('invalid-package-identity');
  }
  const localAppData = process.env.LOCALAPPDATA;
  const resources = process.resourcesPath;
  if (!localAppData || !path.isAbsolute(localAppData) || !resources || !path.isAbsolute(resources)) {
    throw new Error('invalid-package-path');
  }

  let identity;
  try {
    identity = spawnSync(path.join(resources, 'package-family.exe'), [String(process.pid)], {
      shell: false,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 5_000,
      maxBuffer: 1_024,
    });
  } catch {
    throw new Error('package-identity-query-failed');
  }
  if (identity.error || identity.signal || identity.status !== 0) {
    throw new Error('package-identity-query-failed');
  }
  if (identity.stdout !== expected + '\n' && identity.stdout !== expected + '\r\n') {
    throw new Error('package-family-mismatch');
  }
  const packageRoot = path.join(localAppData, 'Packages', expected);
  try {
    if (statSync(packageRoot, { throwIfNoEntry: false })?.isDirectory()) return packageRoot;
  } catch {
    throw new Error('package-data-root-query-failed');
  }
  throw new Error('missing-package-data-root');
}

let profilePath;
let msixPackageRoot;
if (isMsix || hasMsixIdentity) {
  try {
    msixPackageRoot = verifiedMsixPackageRoot();
    profilePath = path.join(msixPackageRoot, 'LocalState', 'MouthLife');
  } catch (error) {
    process.stderr.write(`MouthLife MSIX startup: ${error.message}\n`);
    app.exit(1);
    return;
  }
} else {
  profilePath = path.join(process.env.LOCALAPPDATA, 'MouthLife Windows QA');
}
const downloadPath = isMsix ? null : path.join(profilePath, 'downloads');
mkdirSync(downloadPath ?? profilePath, { recursive: true });
app.setPath('userData', profilePath);
app.setPath('sessionData', profilePath);
if (downloadPath) app.setPath('downloads', downloadPath);
if (!isMsix) {
  // Keep this Windows shell identity in sync with electron-builder's build.appId.
  app.setAppUserModelId('org.mouthlife.plaque.windowsqa');
}
app.commandLine.appendSwitch('disable-background-networking');

const logPath = path.join(profilePath, 'host-evidence.jsonl');
try {
  // The log stays on this PC and starts again once it is large.
  if (statSync(logPath, { throwIfNoEntry: false })?.size > 262_144) rmSync(logPath, { force: true });
} catch {
  // Evidence is optional.
}
function record(event, fields = {}) {
  try {
    appendFileSync(logPath, JSON.stringify({ utc: new Date().toISOString(), event, ...fields }) + '\n');
  } catch {
    // Evidence is optional. Launch, request filtering and the file picker must still work.
  }
}

// The Store build's note that a newer version is in the Microsoft Store (owner, 2026-12-18). The
// Store installs updates itself; the note only opens the game's Store page, after the grown-up
// question. The Store has no public version lookup, so the website keeps the version that is live
// there (store/store-versions.json, published by scripts/build-pages.mjs). Asked at most once a day,
// silent on any error, and only by a verified Store package: the NSIS QA build and a scratch package
// have no Store ID and never ask.
const storeProductId = isMsix && msixPackageRoot && typeof metadata.msixStoreProductId === 'string' &&
  /^[0-9A-Z]{12}$/.test(metadata.msixStoreProductId) ? metadata.msixStoreProductId : null;
const storePageURL = storeProductId ? `ms-windows-store://pdp/?productid=${storeProductId}` : null;
const STORE_VERSIONS_URL = 'https://jbrick2070.github.io/MouthLife/store-versions.json';
// Where the game asks the host (a path no packaged file can have: assets.cjs refuses "~").
const STORE_UPDATE_URL = 'app://mouthlife/~host/store-update';
const STORE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const STORE_CHECK_TIMEOUT_MS = 15_000;
const STORE_ANSWER_MAX_BYTES = 4_096;
const storeCachePath = path.join(profilePath, 'store-update.json');

/** A version's numbers ("1.0.5.0" -> [1, 0, 5, 0]), or null: one to four numbers of up to 5 digits. */
function versionParts(text) {
  return typeof text === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(text) ? text.split('.').map(Number) : null;
}

/** True when `candidate` is higher, number by number; a missing number is 0 (1.0.5 = 1.0.5.0). */
function isNewerVersion(candidate, current) {
  const a = versionParts(candidate);
  const b = versionParts(current);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

function readStoreCache() {
  try {
    const cached = JSON.parse(readFileSync(storeCachePath, 'utf8'));
    return {
      checkedAt: Number.isFinite(cached?.checkedAt) ? cached.checkedAt : null,
      version: versionParts(cached?.version) ? cached.version : null,
    };
  } catch {
    return { checkedAt: null, version: null };
  }
}

function writeStoreCache(cache) {
  try {
    writeFileSync(storeCachePath, JSON.stringify(cache) + '\n');
  } catch {
    // Without the note on disk the next launch asks again; nothing else depends on it.
  }
}

// Its own in-memory session (no cookies, no cache, no permissions) that may reach this one address
// only. The game's session keeps refusing everything outside app://mouthlife.
let storeSession = null;
function storeCheckSession() {
  if (!storeSession) {
    storeSession = session.fromPartition('mouthlife-store-check', { cache: false });
    storeSession.webRequest.onBeforeRequest((details, done) => done({ cancel: details.url !== STORE_VERSIONS_URL }));
    storeSession.setPermissionCheckHandler(() => false);
    storeSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  }
  return storeSession;
}

/** The Windows version the website names, or null on any error. */
async function fetchStoreVersion() {
  try {
    const response = await storeCheckSession().fetch(STORE_VERSIONS_URL, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(STORE_CHECK_TIMEOUT_MS),
    });
    if (!response.ok || Number(response.headers.get('content-length')) > STORE_ANSWER_MAX_BYTES) return null;
    const text = await response.text();
    if (text.length > STORE_ANSWER_MAX_BYTES) return null;
    const version = JSON.parse(text)?.windows;
    return versionParts(version) ? version : null;
  } catch {
    return null;
  }
}

/** The newer version to mention ("1.0.6", as Settings names versions), or null. */
async function checkStoreVersion(now) {
  const cached = readStoreCache();
  let latest = cached.version;
  const since = cached.checkedAt === null ? Infinity : now - cached.checkedAt;
  // At most once a day; a clock set back before the last check asks again.
  if (since >= STORE_CHECK_INTERVAL_MS || since < 0) {
    // Noted first, so a failure or a quit half-way still waits a day.
    writeStoreCache({ checkedAt: now, version: latest });
    const answer = await fetchStoreVersion();
    if (answer) latest = answer;
    writeStoreCache({ checkedAt: now, version: latest });
    record('store-check', { answered: Boolean(answer) });
  }
  return latest && isNewerVersion(latest, app.getVersion()) ? latest.split('.').slice(0, 3).join('.') : null;
}

let storeCheck = null;
let storeCheckAt = 0;
function storeUpdate() {
  if (!storeProductId) return Promise.resolve(null);
  const now = Date.now();
  if (!storeCheck || now - storeCheckAt >= STORE_CHECK_INTERVAL_MS || now < storeCheckAt) {
    storeCheckAt = now;
    storeCheck = checkStoreVersion(now).catch(() => null);
  }
  return storeCheck;
}

async function storeUpdateResponse(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  return new Response(JSON.stringify({ version: await storeUpdate() }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

function msixBackupDialogPath(filename) {
  try {
    const folder = app.getPath('downloads');
    if (typeof folder !== 'string') return null;
    const winPath = path.win32;
    const normalized = winPath.normalize(folder);
    const drivePath = /^[a-z]:\\/i.test(normalized);
    const uncPath = /^\\\\[^\\]+\\[^\\]+\\/.test(normalized);
    if ((!drivePath && !uncPath) || /[<>:"|?*\x00-\x1f]/.test(drivePath ? normalized.slice(2) : normalized) ||
        normalized.split('\\').some((part) => /[. ]$/.test(part))) return null;

    // Check the whole package family directory, including LocalCache, with Windows path rules.
    const relative = winPath.relative(msixPackageRoot.toLowerCase(), normalized.toLowerCase());
    if (relative === '..' || relative.startsWith('..\\') || winPath.isAbsolute(relative)) {
      return winPath.join(normalized, filename);
    }
  } catch {
    // An unavailable Known Folder leaves the picker at its ordinary default.
  }
  return null;
}

function configureSession(browserSession) {
  const dist = realpathSync(path.join(process.resourcesPath, 'mouthlife'));
  browserSession.protocol.handle('app', (request) =>
    request.url === STORE_UPDATE_URL ? storeUpdateResponse(request) : serveAsset(request, dist));
  browserSession.webRequest.onBeforeRequest((details, done) => {
    const permitted = localAddress(details.url) ||
      /^(?:blob:app:\/\/mouthlife\/|data:|about:blank$)/.test(details.url);
    if (!permitted) record('request-blocked', { protocol: details.url.split(':', 1)[0] });
    done({ cancel: !permitted });
  });

  // Sync Code copy can write, F is full screen, and the screen stays on during a brush or a finale.
  // Clipboard reads and all other permissions stay denied.
  const granted = new Set(['clipboard-sanitized-write', 'fullscreen', 'screen-wake-lock']);
  browserSession.setPermissionCheckHandler((_contents, permission, origin) =>
    granted.has(permission) && Boolean(localAddress(origin)));
  browserSession.setPermissionRequestHandler((_contents, permission, respond, details) =>
    respond(granted.has(permission) && Boolean(localAddress(details.requestingUrl))));
  browserSession.on('will-download', (event, item, contents) => {
    const filename = 'backup.mouthlife.json';
    if (!localAddress(contents.getURL()) || !item.getURL().startsWith('blob:app://mouthlife/') ||
        item.getFilename() !== filename) {
      event.preventDefault();
      return;
    }
    const defaultPath = downloadPath ? path.join(downloadPath, filename) : msixBackupDialogPath(filename);
    if (defaultPath) item.setSaveDialogOptions({ defaultPath });
    item.once('done', (_event, state) => record('backup-download', { state }));
  });
}

// Ctrl + / Ctrl - / Ctrl 0 zoom the page as in a browser. The window has no menu bar (and so none of
// a menu's zoom shortcuts), so the keys are read here, before the page sees them. Steps of half a
// zoom level (about 10%), as Chromium's own; from 50% to 300%.
const ZOOM_STEP = 0.5;
const ZOOM_MIN = -4; // a whole number of steps below 100%, so Ctrl + comes back through it
const ZOOM_MAX = 6;
function zoomKey(input) {
  if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return null;
  if (input.code === 'Equal' || input.code === 'NumpadAdd' || input.key === '+' || input.key === '=') return 'in';
  if (input.code === 'Minus' || input.code === 'NumpadSubtract' || input.key === '-') return 'out';
  if (input.code === 'Digit0' || input.code === 'Numpad0' || input.key === '0') return 'reset';
  return null;
}

function createWindow() {
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({
    title: app.getName(),
    width: 1280,
    height: 800,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      devTools: false,
      spellcheck: false,
    },
  });
  const contents = window.webContents;
  let currentLoad = 0;
  let loading = false;
  let recoveryScheduled = false;
  let recoveryAttempted = false;
  let closing = false;
  async function loadGame() {
    const load = ++currentLoad;
    loading = true;
    try {
      await window.loadURL(startURL);
    } catch (error) {
      record('launch-failed', { code: error.code });
      if (load === currentLoad && error.code !== 'ERR_ABORTED') recover();
    } finally {
      if (load === currentLoad) loading = false;
    }
  }
  function recover() {
    if (recoveryScheduled || closing || window.isDestroyed()) return;
    recoveryScheduled = true;
    setImmediate(() => {
      recoveryScheduled = false;
      if (window.isDestroyed()) return;
      if (!recoveryAttempted) {
        recoveryAttempted = true;
        record('reload-after-host-failure');
        void loadGame();
        return;
      }
      closing = true;
      dialog.showErrorBox(app.getName(), 'MouthLife could not open the game window. Open MouthLife again from Start.');
      app.quit();
    });
  }
  // Only the game's own page may load again (Reload on the graphics-failure card). The page's Retry
  // link asks for its folder, as it must on the website: here that is the same page. It loads after this
  // event: Electron drops a load that starts inside it.
  contents.on('will-frame-navigate', (event) => {
    if (event.isMainFrame && event.url === startURL) return;
    event.preventDefault();
    if (event.isMainFrame && event.url === folderURL) {
      setImmediate(() => { if (!window.isDestroyed()) void loadGame(); });
    }
  });
  contents.on('before-input-event', (event, input) => {
    const zoom = zoomKey(input);
    if (!zoom) return;
    event.preventDefault();
    const level = zoom === 'reset' ? 0 : contents.getZoomLevel() + (zoom === 'in' ? ZOOM_STEP : -ZOOM_STEP);
    contents.setZoomLevel(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level)));
  });
  contents.on('will-redirect', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url, frameName, disposition, referrer }) => {
    // The game invokes window.open from the existing parent-gated external link path. The Store page
    // is on the list too, but opens only from the Store build, whose own page it is.
    if ((frameName === '_blank' || frameName === '') && disposition !== 'background-tab' &&
        !referrer?.url && localAddress(contents.getURL()) && outbound.has(url) &&
        (!url.startsWith('ms-windows-store:') || url === storePageURL)) {
      void shell.openExternal(url).then(() => record('authored-link-opened'))
        .catch(() => record('authored-link-failed'));
    } else {
      record('popup-blocked');
    }
    return { action: 'deny' };
  });
  contents.on('did-finish-load', () => record('document-loaded', { url: contents.getURL() }));
  contents.on('did-fail-load', (_event, code, reason, url, isMainFrame) => {
    record('document-load-failed', { code, reason });
    // A host-initiated load has its own rejection handler.
    if (!loading && isMainFrame && url === startURL && code !== -3) recover();
  });
  contents.on('render-process-gone', (_event, details) => {
    record('renderer-exited', details);
    recover();
  });
  void loadGame();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
    record('launch', {
      version: app.getVersion(),
      arch: process.arch,
      electron: process.versions.electron,
      chromium: process.versions.chrome,
    });
    configureSession(session.defaultSession);
    createWindow();
    void app.getGPUInfo('complete').then(({ auxAttributes }) => {
      record('graphics', {
        feature: app.getGPUFeatureStatus(),
        renderer: auxAttributes?.glRenderer,
        driver: auxAttributes?.driverVersion,
      });
    }).catch(() => record('graphics-info-failed'));
  }).catch((error) => {
    record('setup-failed', { code: error.code });
    app.exit(1);
  });
  app.on('before-quit', () => record('quit'));
  app.on('window-all-closed', () => app.quit());
}
