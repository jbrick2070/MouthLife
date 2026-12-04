const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron');
const { appendFileSync, mkdirSync, realpathSync } = require('node:fs');
const path = require('node:path');

const { localAddress, serveAsset, startURL } = require('./assets.cjs');
const outbound = new Set(require('./outbound.json'));

const profilePath = path.join(process.env.LOCALAPPDATA, 'MouthLife Windows QA');
const downloadPath = path.join(profilePath, 'downloads');
mkdirSync(downloadPath, { recursive: true });
app.setPath('userData', profilePath);
app.setPath('sessionData', profilePath);
app.setPath('downloads', downloadPath);
// Keep this Windows shell identity in sync with electron-builder's build.appId.
app.setAppUserModelId('org.mouthlife.plaque.windowsqa');
app.commandLine.appendSwitch('disable-background-networking');

const logPath = path.join(profilePath, 'host-evidence.jsonl');
function record(event, fields = {}) {
  appendFileSync(logPath, JSON.stringify({ utc: new Date().toISOString(), event, ...fields }) + '\n');
}

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

function configureSession(browserSession) {
  const dist = realpathSync(path.join(process.resourcesPath, 'mouthlife'));
  browserSession.protocol.handle('app', (request) => serveAsset(request, dist));
  browserSession.webRequest.onBeforeRequest((details, done) => {
    const permitted = localAddress(details.url) ||
      /^(?:blob:app:\/\/mouthlife\/|data:|about:blank$)/.test(details.url);
    if (!permitted) record('request-blocked', { protocol: details.url.split(':', 1)[0] });
    done({ cancel: !permitted });
  });

  // Sync Code copy can write. Clipboard reads and all other permissions stay denied.
  browserSession.setPermissionCheckHandler((_contents, permission, origin) =>
    permission === 'clipboard-sanitized-write' && Boolean(localAddress(origin)));
  browserSession.setPermissionRequestHandler((_contents, permission, respond, details) =>
    respond(permission === 'clipboard-sanitized-write' && Boolean(localAddress(details.requestingUrl))));
  browserSession.on('will-download', (event, item, contents) => {
    if (!localAddress(contents.getURL()) || !item.getURL().startsWith('blob:app://mouthlife/') ||
        item.getFilename() !== 'backup.mouthlife.json') {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({ defaultPath: path.join(downloadPath, item.getFilename()) });
    item.once('done', (_event, state) => record('backup-download', { state }));
  });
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
  contents.on('will-frame-navigate', (event) => event.preventDefault());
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
  contents.on('did-fail-load', (_event, code, reason) => record('document-load-failed', { code, reason }));
  contents.on('render-process-gone', (_event, details) => record('renderer-exited', details));
  void window.loadURL(startURL).catch((error) => record('launch-failed', { code: error.code }));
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
