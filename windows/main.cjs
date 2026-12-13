const { app, BrowserWindow, dialog, Menu, protocol, session, shell } = require('electron');
const { spawnSync } = require('node:child_process');
const { appendFileSync, mkdirSync, realpathSync, rmSync, statSync } = require('node:fs');
const path = require('node:path');

const { localAddress, serveAsset, startURL } = require('./assets.cjs');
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
  browserSession.protocol.handle('app', (request) => serveAsset(request, dist));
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
  // Only the game's own page may load again (Reload on the graphics-failure card).
  contents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame || event.url !== startURL) event.preventDefault();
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
    // The game invokes window.open from the existing parent-gated external link path.
    if ((frameName === '_blank' || frameName === '') && disposition !== 'background-tab' &&
        !referrer?.url && localAddress(contents.getURL()) && outbound.has(url)) {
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
