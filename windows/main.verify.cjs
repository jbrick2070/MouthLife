const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');
const assets = require('./assets.cjs');

const { win32 } = path;
const localAppData = 'C:\\Users\\Player\\AppData\\Local';
const family = 'MouthLife.Scratch_0123456789abc';
const familyRoot = win32.join(localAppData, 'Packages', family);
const backupName = 'backup.mouthlife.json';
const source = readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');

async function launch({ msix = true, downloads = 'D:\\Downloads', packageFamily = family,
  identity = packageFamily, appendFile = () => {}, assetsUnavailable = false, loadError = null } = {}) {
  const directories = [];
  const settings = new Map();
  const exitCodes = [];
  const loaded = [];
  const dialogs = [];
  let quits = 0;
  let downloadLookups = 0;
  let requestHandler;
  let checkPermission;
  let requestPermission;
  let zoomLevel = 0;
  const webContents = Object.assign(new EventEmitter(), {
    getURL: () => assets.startURL,
    setWindowOpenHandler: () => {},
    getZoomLevel: () => zoomLevel,
    setZoomLevel: (level) => { zoomLevel = level; },
  });
  class BrowserWindow {
    webContents = webContents;
    isDestroyed() { return false; }
    async loadURL(url) {
      loaded.push(url);
      if (loadError) {
        webContents.emit('did-fail-load', {}, loadError.errno, loadError.code, url, true);
        throw loadError;
      }
    }
  }
  const app = Object.assign(new EventEmitter(), {
    setPath: (name, value) => settings.set(name, value),
    getPath(name) {
      assert.equal(name, 'downloads');
      downloadLookups++;
      if (downloads instanceof Error) throw downloads;
      return downloads;
    },
    exit: (code) => exitCodes.push(code),
    quit: () => { quits++; },
    setAppUserModelId: () => {},
    commandLine: { appendSwitch: () => {} },
    requestSingleInstanceLock: () => true,
    whenReady: async () => {},
    getName: () => 'MouthLife',
    getVersion: () => '0.1.2',
    getGPUInfo: async () => ({}),
    getGPUFeatureStatus: () => ({}),
  });
  const browserSession = Object.assign(new EventEmitter(), {
    protocol: { handle: () => {} },
    webRequest: { onBeforeRequest: (handler) => { requestHandler = handler; } },
    setPermissionCheckHandler: (handler) => { checkPermission = handler; },
    setPermissionRequestHandler: (handler) => { requestPermission = handler; },
  });
  const modules = {
    electron: {
      app, BrowserWindow,
      dialog: { showErrorBox: (...args) => dialogs.push(args) },
      Menu: { setApplicationMenu: () => {} },
      protocol: { registerSchemesAsPrivileged: () => {} },
      session: { defaultSession: browserSession },
    },
    'node:child_process': { spawnSync: () => ({ status: 0, stdout: `${identity}\r\n` }) },
    'node:fs': {
      appendFileSync: appendFile,
      mkdirSync: (directory) => directories.push(directory),
      realpathSync(file) {
        if (assetsUnavailable) throw new Error('missing assets');
        return file;
      },
      statSync: () => ({ isDirectory: () => true }),
    },
    'node:path': win32,
    './assets.cjs': assets,
    './outbound.json': [],
    './package.json': msix ? { msixPackageFamilyName: packageFamily } : {},
  };
  runInNewContext(`(function () {\n${source}\n})()`, {
    setImmediate,
    require: (name) => {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    },
    process: {
      windowsStore: msix,
      env: { LOCALAPPDATA: localAppData },
      resourcesPath: 'C:\\MouthLife\\resources',
      stderr: { write: () => {} },
      pid: 1,
      versions: {},
    },
  });
  await new Promise(setImmediate);

  return {
    directories, settings, exitCodes, loaded, webContents, dialogs,
    quits: () => quits,
    downloadLookups: () => downloadLookups,
    permission(name, url = assets.startURL) {
      const replies = [];
      requestPermission(null, name, (reply) => replies.push(reply), { requestingUrl: url });
      assert.deepEqual(replies, [checkPermission(null, name, url)]);
      return replies[0];
    },
    zoomLevel: () => zoomLevel,
    key(input) {
      let handled = false;
      webContents.emit('before-input-event', { preventDefault: () => { handled = true; } },
        { type: 'keyDown', control: false, alt: false, meta: false, shift: false, ...input });
      return handled;
    },
    navigate(url, isMainFrame = true) {
      let blocked = false;
      webContents.emit('will-frame-navigate', { url, isMainFrame, preventDefault: () => { blocked = true; } });
      return !blocked;
    },
    request(url) {
      const replies = [];
      requestHandler({ url }, ({ cancel }) => replies.push(cancel));
      return replies;
    },
    download({ origin = assets.startURL, url = 'blob:app://mouthlife/probe', filename = backupName } = {}) {
      const result = { blocked: false, defaults: [] };
      const item = Object.assign(new EventEmitter(), {
        getURL: () => url,
        getFilename: () => filename,
        setSaveDialogOptions: ({ defaultPath }) => result.defaults.push(defaultPath),
        setSavePath: () => assert.fail('backup must go through Save As'),
      });
      browserSession.emit('will-download', { preventDefault: () => { result.blocked = true; } }, item, {
        getURL: () => origin,
      });
      return result;
    },
  };
}

test('the game may copy, go full screen and keep the screen on, and nothing else', async () => {
  const host = await launch();
  for (const name of ['clipboard-sanitized-write', 'fullscreen', 'screen-wake-lock']) {
    assert.equal(host.permission(name), true, name);
    assert.equal(host.permission(name, 'https://example.com/'), false, name);
  }
  for (const name of ['clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal']) {
    assert.equal(host.permission(name), false, name);
  }
});

test('Ctrl + / Ctrl - / Ctrl 0 zoom the page without a menu bar, within limits', async () => {
  const host = await launch();
  assert.equal(host.key({ control: true, key: '=', code: 'Equal' }), true);
  assert.equal(host.zoomLevel(), 0.5);
  assert.equal(host.key({ control: true, shift: true, key: '+', code: 'Equal' }), true);
  assert.equal(host.key({ control: true, key: '+', code: 'NumpadAdd' }), true);
  assert.equal(host.zoomLevel(), 1.5);
  assert.equal(host.key({ control: true, key: '-', code: 'Minus' }), true);
  assert.equal(host.zoomLevel(), 1);
  assert.equal(host.key({ control: true, key: '0', code: 'Digit0' }), true);
  assert.equal(host.zoomLevel(), 0);
  for (let i = 0; i < 40; i++) host.key({ control: true, key: '=', code: 'Equal' });
  assert.equal(host.zoomLevel(), 6);
  for (let i = 0; i < 40; i++) host.key({ control: true, key: '-', code: 'NumpadSubtract' });
  assert.equal(host.zoomLevel(), -4);
  // a whole number of steps: Ctrl + from the floor comes back through 100%
  for (let i = 0; i < 8; i++) host.key({ control: true, key: '+', code: 'Equal' });
  assert.equal(host.zoomLevel(), 0);
  host.key({ control: true, key: '0', code: 'Numpad0' });
  // the game keeps its own keys: no Ctrl, Alt with it, a key release, or another key do nothing
  for (const input of [
    { key: '=', code: 'Equal' },
    { key: '-', code: 'Minus' },
    { control: true, alt: true, key: '=', code: 'Equal' },
    { control: true, type: 'keyUp', key: '=', code: 'Equal' },
    { control: true, key: 'c', code: 'KeyC' },
  ]) {
    assert.equal(host.key(input), false, JSON.stringify(input));
  }
  assert.equal(host.zoomLevel(), 0);
});

test('only the game page itself may load again', async () => {
  const host = await launch();
  assert.equal(host.navigate(assets.startURL), true);
  assert.equal(host.navigate(assets.startURL, false), false);
  for (const url of ['https://example.com/', 'app://mouthlife/other.html', 'app://other/index.html', 'file:///C:/x.html']) {
    assert.equal(host.navigate(url), false, url);
  }
});

test('a renderer crash retries once and gives a native error if the renderer exits again', async () => {
  const host = await launch();
  host.webContents.emit('did-fail-load', {}, -3, 'ERR_ABORTED', assets.startURL, true);
  host.webContents.emit('did-fail-load', {}, -2, 'ERR_FAILED', assets.startURL, false);
  await new Promise(setImmediate);
  assert.deepEqual(host.loaded, [assets.startURL]);

  host.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
  host.webContents.emit('did-fail-load', {}, -2, 'ERR_FAILED', assets.startURL, true);
  await new Promise(setImmediate);
  assert.deepEqual(host.loaded, [assets.startURL, assets.startURL]);
  assert.equal(host.dialogs.length, 0);

  host.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
  await new Promise(setImmediate);
  assert.equal(host.loaded.length, 2);
  assert.equal(host.dialogs.length, 1);
  assert.equal(host.quits(), 1);
});

test('a repeated initial load failure shows the native error without a retry loop', async () => {
  const loadError = Object.assign(new Error('missing game page'), { errno: -2, code: 'ERR_FAILED' });
  const host = await launch({ loadError });
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.deepEqual(host.loaded, [assets.startURL, assets.startURL]);
  assert.equal(host.dialogs.length, 1);
  assert.equal(host.quits(), 1);
});

test('verified MSIX uses its LocalState profile and suggests an external Downloads directory', async () => {
  const host = await launch({ downloads: 'D:\\User Downloads' });
  const profile = win32.join(familyRoot, 'LocalState', 'MouthLife');
  assert.equal(host.settings.get('userData'), profile);
  assert.equal(host.settings.get('sessionData'), profile);
  assert.equal(host.settings.has('downloads'), false);
  assert.deepEqual(host.directories, [profile]);
  assert.equal(host.downloadLookups(), 0);
  for (const options of [
    { origin: 'https://mouthlife/index.html' },
    { url: 'blob:app://other/probe' },
    { filename: '..\\backup.mouthlife.json' },
  ]) {
    assert.deepEqual(host.download(options), { blocked: true, defaults: [] });
  }
  assert.equal(host.downloadLookups(), 0);
  assert.deepEqual(host.download(), { blocked: false, defaults: ['D:\\User Downloads\\' + backupName] });
  assert.equal(host.downloadLookups(), 1);
});

test('MSIX uses the ordinary picker if Downloads is invalid or within the package family', async () => {
  for (const downloads of [
    new Error('missing Known Folder'), null, '', 'Downloads', 'C:Downloads', '\\Downloads',
    '\\\\server', '\\\\?\\C:\\Downloads',
    familyRoot, win32.join(familyRoot.toUpperCase(), 'LocalCache', 'Downloads'),
    `${familyRoot}\\..\\${family}\\LocalState\\Downloads`,
    `${familyRoot}. \\LocalState\\Downloads`,
  ]) {
    const host = await launch({ downloads });
    assert.deepEqual(host.download(), { blocked: false, defaults: [] }, String(downloads));
  }
  for (const downloads of [
    '\\\\server\\share\\Downloads',
    `${familyRoot}-other\\Downloads`,
  ]) {
    const host = await launch({ downloads });
    assert.deepEqual(host.download().defaults, [win32.join(downloads, backupName)]);
  }
});

test('NSIS retains its profile and its Downloads override', async () => {
  const host = await launch({ msix: false, downloads: new Error('unexpected lookup') });
  const profile = win32.join(localAppData, 'MouthLife Windows QA');
  const downloads = win32.join(profile, 'downloads');
  assert.equal(host.settings.get('userData'), profile);
  assert.equal(host.settings.get('sessionData'), profile);
  assert.equal(host.settings.get('downloads'), downloads);
  assert.deepEqual(host.directories, [downloads]);
  assert.deepEqual(host.download(), { blocked: false, defaults: [win32.join(downloads, backupName)] });
  assert.equal(host.downloadLookups(), 0);
});

test('evidence failure does not affect startup, request replies, or Save As', async () => {
  const host = await launch({ appendFile: () => { throw new Error('unwritable log'); } });
  assert.deepEqual(host.loaded, [assets.startURL]);
  assert.deepEqual(host.exitCodes, []);
  assert.deepEqual(host.request(assets.startURL), [false]);
  assert.deepEqual(host.request('blob:app://mouthlife/probe'), [false]);
  assert.deepEqual(host.request('https://outside.invalid/'), [true]);
  assert.equal(host.download().blocked, false);

  const evidence = [];
  const ordinaryHost = await launch({ appendFile: (_file, line) => evidence.push(JSON.parse(line).event) });
  const circular = {};
  circular.self = circular;
  assert.doesNotThrow(() => ordinaryHost.webContents.emit('render-process-gone', {}, circular));
  assert.deepEqual(ordinaryHost.request('https://outside.invalid/'), [true]);
  assert.ok(evidence.includes('request-blocked'));
  assert.ok(!evidence.includes('renderer-exited'));
});

test('an identity mismatch or unavailable assets still prevents startup', async () => {
  const unverified = await launch({ identity: 'Wrong.Identity_0123456789abc' });
  assert.deepEqual(unverified.exitCodes, [1]);
  assert.deepEqual(unverified.loaded, []);
  assert.deepEqual(unverified.directories, []);

  const failedSetup = await launch({
    assetsUnavailable: true,
    appendFile: () => { throw new Error('unwritable log'); },
  });
  assert.deepEqual(failedSetup.exitCodes, [1]);
  assert.deepEqual(failedSetup.loaded, []);
});

test('scratch and Store package families keep saves in LocalState and backups outside package data', async () => {
  const identity = require('./msix/identity.cjs');
  const config = structuredClone(identity.loadIdentityConfig());
  Object.assign(config.profiles.store, {
    name: '12345MouthLifeOrg.MouthLife',
    publisher: 'CN=0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F9',
    publisherDisplayName: 'MouthLife Org',
    displayName: 'MouthLife: The Plaque Dimension',
  });
  config.profiles.store.packageFamilyName = identity.packageFamilyName(config.profiles.store.name,
    config.profiles.store.publisher);
  const profiles = ['scratch', 'store'].map((name) => identity.resolveProfile(config, name));
  for (const { extraMetadata, packageFamilyName } of profiles) {
    const root = win32.join(localAppData, 'Packages', packageFamilyName);
    const userDownloads = 'C:\\Users\\Player\\Downloads';
    const host = await launch({ packageFamily: extraMetadata.msixPackageFamilyName, downloads: userDownloads });
    assert.deepEqual(host.exitCodes, [], packageFamilyName);
    assert.equal(host.settings.get('userData'), win32.join(root, 'LocalState', 'MouthLife'));
    assert.deepEqual(host.download(), { blocked: false, defaults: [win32.join(userDownloads, backupName)] });

    const redirected = await launch({ packageFamily: packageFamilyName,
      downloads: win32.join(root, 'LocalCache', 'Local', 'Downloads') });
    assert.deepEqual(redirected.download(), { blocked: false, defaults: [] });
    const other = profiles.find((profile) => profile.packageFamilyName !== packageFamilyName);
    const crossed = await launch({ packageFamily: packageFamilyName, identity: other.packageFamilyName });
    assert.deepEqual(crossed.exitCodes, [1]);
    assert.deepEqual(crossed.directories, []);
  }
});
