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
  identity = packageFamily, appendFile = () => {}, assetsUnavailable = false, loadError = null,
  storeProductId = null, version = '0.1.2', outbound = [], files = new Map(), clock = { now: 1_800_000_000_000 },
  storeFetch = async () => { throw new Error('no network in tests'); } } = {}) {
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
  let protocolHandler;
  let windowOpenHandler;
  let zoomLevel = 0;
  const opened = [];
  const partitions = [];
  const storeFetches = [];
  const webContents = Object.assign(new EventEmitter(), {
    getURL: () => assets.startURL,
    setWindowOpenHandler: (handler) => { windowOpenHandler = handler; },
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
    getVersion: () => version,
    getGPUInfo: async () => ({}),
    getGPUFeatureStatus: () => ({}),
  });
  const browserSession = Object.assign(new EventEmitter(), {
    protocol: { handle: (_scheme, handler) => { protocolHandler = handler; } },
    webRequest: { onBeforeRequest: (handler) => { requestHandler = handler; } },
    setPermissionCheckHandler: (handler) => { checkPermission = handler; },
    setPermissionRequestHandler: (handler) => { requestPermission = handler; },
  });
  // The Store check's own session: what it lets through and what it fetched.
  const storeSession = {
    filter: null,
    permissionCheck: null,
    permissionRequest: null,
    webRequest: { onBeforeRequest(handler) { storeSession.filter = handler; } },
    setPermissionCheckHandler(handler) { storeSession.permissionCheck = handler; },
    setPermissionRequestHandler(handler) { storeSession.permissionRequest = handler; },
    async fetch(url, init) {
      storeFetches.push({ url, init });
      return storeFetch(url, init);
    },
  };
  const metadata = msix ? { msixPackageFamilyName: packageFamily } : {};
  if (storeProductId !== null) metadata.msixStoreProductId = storeProductId;
  class FakeDate extends Date {
    static now() { return clock.now; }
  }
  const modules = {
    electron: {
      app, BrowserWindow,
      dialog: { showErrorBox: (...args) => dialogs.push(args) },
      Menu: { setApplicationMenu: () => {} },
      protocol: { registerSchemesAsPrivileged: () => {} },
      session: {
        defaultSession: browserSession,
        fromPartition(name, options) {
          partitions.push({ name, options });
          return storeSession;
        },
      },
      shell: { openExternal: async (url) => { opened.push(url); } },
    },
    'node:child_process': { spawnSync: () => ({ status: 0, stdout: `${identity}\r\n` }) },
    'node:fs': {
      appendFileSync: appendFile,
      readFileSync(file) {
        if (!files.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
        return files.get(file);
      },
      writeFileSync: (file, text) => files.set(file, text),
      mkdirSync: (directory) => directories.push(directory),
      realpathSync(file) {
        if (assetsUnavailable) throw new Error('missing assets');
        return file;
      },
      statSync: () => ({ isDirectory: () => true }),
    },
    'node:path': win32,
    './assets.cjs': assets,
    './outbound.json': outbound,
    './package.json': metadata,
  };
  runInNewContext(`(function () {\n${source}\n})()`, {
    setImmediate,
    Response,
    AbortSignal,
    Date: FakeDate,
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
    directories, settings, exitCodes, loaded, webContents, dialogs, opened, partitions, storeFetches, storeSession, files,
    quits: () => quits,
    /** What the game hears from the host's Store address (or any other app:// address). */
    async ask(url = 'app://mouthlife/~host/store-update', method = 'GET') {
      const response = await protocolHandler({ url, method, headers: new Headers() });
      // Parsed here, so the body is an object of this realm and not of the host's.
      return { status: response.status, body: response.status === 200 ? JSON.parse(await response.text()) : null,
        headers: response.headers };
    },
    open(url, extra = {}) {
      const reply = windowOpenHandler({ url, frameName: '_blank', disposition: 'new-window', referrer: { url: '' }, ...extra });
      assert.equal(reply.action, 'deny');
    },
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
  assert.deepEqual(host.loaded, [assets.startURL]);
});

test('the Retry link of a page that did not start loads the game again', async () => {
  const html = readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const retry = new URL(html.match(/<a id="launch-retry" href="([^"]+)"/)[1], assets.startURL).href;
  const host = await launch();
  assert.equal(host.navigate(retry, false), false);
  assert.deepEqual(host.loaded, [assets.startURL]);
  assert.equal(host.navigate(retry), false);
  // Electron drops a load that starts inside the event that stops the link (seen in the packaged app).
  assert.deepEqual(host.loaded, [assets.startURL]);
  await new Promise(setImmediate);
  assert.deepEqual(host.loaded, [assets.startURL, assets.startURL]);
  assert.deepEqual(host.dialogs, []);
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

// ---------------------------------------------------------------- the Microsoft Store note

const storeId = '9PJQC97W6XFQ';
const storePage = `ms-windows-store://pdp/?productid=${storeId}`;
const versionsURL = 'https://jbrick2070.github.io/MouthLife/store-versions.json';
const day = 24 * 60 * 60 * 1000;
const storeCache = win32.join(familyRoot, 'LocalState', 'MouthLife', 'store-update.json');

/** The website's answer, as a Response. */
function website(body, { status = 200, headers = {} } = {}) {
  return async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
}

test('the NSIS QA build and a scratch package never ask about Store updates', async () => {
  for (const options of [{ msix: false, storeProductId: storeId }, { msix: true }]) {
    const host = await launch(options);
    assert.deepEqual((await host.ask()).body, { version: null }, JSON.stringify(options));
    assert.deepEqual(host.partitions, []);
    assert.deepEqual(host.storeFetches, []);
  }
});

test('a Store package asks the website once a day and names a newer version as Settings does', async () => {
  const clock = { now: 1_800_000_000_000 };
  const files = new Map();
  let answer = { windows: '1.0.6.0' };
  const host = await launch({ storeProductId: storeId, version: '1.0.5', clock, files,
    storeFetch: async () => new Response(JSON.stringify(answer)) });
  assert.deepEqual(host.storeFetches, [], 'nothing is asked before the game asks');
  const reply = await host.ask();
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { version: '1.0.6' });
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  assert.equal(host.storeFetches.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(host.partitions)), [{ name: 'mouthlife-store-check', options: { cache: false } }]);
  assert.deepEqual(JSON.parse(files.get(storeCache)), { checkedAt: clock.now, version: '1.0.6.0' });

  // the same day: the answer is remembered, nothing is asked again
  clock.now += day - 1;
  assert.deepEqual((await host.ask()).body, { version: '1.0.6' });
  assert.equal(host.storeFetches.length, 1);

  // a day later it asks again; the Store now has the version this package is (1.0.5 = 1.0.5.0)
  clock.now += 1;
  answer = { windows: '1.0.5.0' };
  assert.deepEqual((await host.ask()).body, { version: null });
  assert.equal(host.storeFetches.length, 2);

  // a relaunch the same day reads the note on disk and does not ask
  const relaunched = await launch({ storeProductId: storeId, version: '1.0.5', clock, files });
  assert.deepEqual((await relaunched.ask()).body, { version: null });
  assert.deepEqual(relaunched.storeFetches, [], 'no request the same day');

  // a clock set back before the last check asks again rather than waiting
  clock.now -= 2 * day;
  answer = { windows: '1.1.0.0' };
  const setBack = await launch({ storeProductId: storeId, version: '1.0.5', clock, files,
    storeFetch: async () => new Response(JSON.stringify(answer)) });
  assert.deepEqual((await setBack.ask()).body, { version: '1.1.0' });
  assert.equal(setBack.storeFetches.length, 1);
});

test('the Store check reaches the one website address in its own session, and the game still cannot', async () => {
  const host = await launch({ storeProductId: storeId, storeFetch: website({ windows: '1.0.6.0' }) });
  await host.ask();
  const [{ url, init }] = host.storeFetches;
  assert.equal(url, versionsURL);
  assert.equal(init.method, 'GET');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal);
  const filter = (address) => {
    const replies = [];
    host.storeSession.filter({ url: address }, ({ cancel }) => replies.push(cancel));
    return replies;
  };
  assert.deepEqual(filter(versionsURL), [false]);
  for (const other of [`${versionsURL}?x=1`, 'https://jbrick2070.github.io/MouthLife/', 'http://jbrick2070.github.io/MouthLife/store-versions.json',
    'https://example.com/store-versions.json']) {
    assert.deepEqual(filter(other), [true], other);
  }
  assert.equal(host.storeSession.permissionCheck(null, 'notifications', versionsURL), false);
  const replies = [];
  host.storeSession.permissionRequest(null, 'media', (reply) => replies.push(reply));
  assert.deepEqual(replies, [false]);
  // the game's own session keeps refusing every address outside the package, this one included
  assert.deepEqual(host.request(versionsURL), [true]);
});

test('any failure is silent, keeps the last answer and still waits a day', async () => {
  const clock = { now: 1_800_000_000_000 };
  const files = new Map([[storeCache, JSON.stringify({ checkedAt: clock.now - day, version: '1.0.6.0' })]]);
  const failures = [
    async () => { throw new Error('offline'); },
    website('missing', { status: 404 }),
    website('<html>not json</html>'),
    website({ windows: '1.0.7.0-beta' }),
    website({ windows: 107 }),
    website({ mac: '1.2.0' }),
    website({ windows: '1.0.7.0', padding: 'x'.repeat(5000) }),
    website({ windows: '1.0.7.0' }, { headers: { 'content-length': '999999' } }),
  ];
  for (const storeFetch of failures) {
    clock.now += day;
    const host = await launch({ storeProductId: storeId, version: '1.0.5', clock, files, storeFetch });
    assert.deepEqual((await host.ask()).body, { version: '1.0.6' }, String(storeFetch));
    assert.equal(host.storeFetches.length, 1);
    assert.deepEqual(JSON.parse(files.get(storeCache)), { checkedAt: clock.now, version: '1.0.6.0' });
    const again = await launch({ storeProductId: storeId, version: '1.0.5', clock, files });
    assert.deepEqual((await again.ask()).body, { version: '1.0.6' });
    assert.deepEqual(again.storeFetches, [], 'a failed check still counts as the day\'s');
  }
  // a damaged note on disk is ignored and asked again
  files.set(storeCache, '{not json');
  const damaged = await launch({ storeProductId: storeId, version: '1.0.5', clock, files, storeFetch: website({ windows: '1.0.5.0' }) });
  assert.deepEqual((await damaged.ask()).body, { version: null });
  assert.equal(damaged.storeFetches.length, 1);
});

test('the host answers only a GET at its Store address; other ~ paths are not files', async () => {
  const host = await launch({ storeProductId: storeId, storeFetch: website({ windows: '1.0.5.0' }) });
  assert.equal((await host.ask(undefined, 'POST')).status, 405);
  assert.equal((await host.ask('app://mouthlife/~host/other')).status, 404);
  assert.equal((await host.ask('app://mouthlife/~host/store-update?x=1')).status, 404);
});

test('the Store page opens only from the Store package, and only through the authored list', async () => {
  const outbound = require('./outbound.json');
  assert.ok(outbound.includes(storePage), 'outbound.json names the Store page');
  const store = await launch({ storeProductId: storeId, outbound });
  store.open(storePage);
  store.open('ms-windows-store://pdp/?productid=9NLDHDVWDRL7');
  store.open(`ms-windows-store://pdp/?productid=${storeId}`, { disposition: 'background-tab' });
  await new Promise(setImmediate);
  assert.deepEqual(store.opened, [storePage]);

  for (const options of [{ msix: false, storeProductId: storeId }, { msix: true }]) {
    const other = await launch({ ...options, outbound });
    other.open(storePage);
    other.open('https://smileonu.org/');
    await new Promise(setImmediate);
    assert.deepEqual(other.opened, ['https://smileonu.org/'], JSON.stringify(options));
  }
});

test('the Store page in outbound.json is the Store profile\'s product', () => {
  const identity = require('./msix/identity.cjs');
  const config = identity.loadIdentityConfig();
  const store = identity.resolveProfile(config, 'store');
  assert.equal(store.storeProductId, storeId);
  assert.equal(store.extraMetadata.msixStoreProductId, storeId);
  const scratch = identity.resolveProfile(config, 'scratch');
  assert.equal(scratch.storeProductId, null);
  assert.equal(Object.hasOwn(scratch.extraMetadata, 'msixStoreProductId'), false);
  const pages = require('./outbound.json').filter((url) => url.startsWith('ms-windows-store:'));
  assert.deepEqual(pages, [`ms-windows-store://pdp/?productid=${store.storeProductId}`]);
  // only the Store profile may carry a Store ID, and only a well-formed one
  const scratchWithId = structuredClone(config);
  scratchWithId.profiles.scratch.storeProductId = storeId;
  assert.throws(() => identity.resolveProfile(scratchWithId, 'scratch'), /storeProductId/);
  for (const bad of ['9pjqc97w6xfq', '9PJQC97W6XF', 'ms-windows-store://pdp/?productid=9PJQC97W6XFQ', 42]) {
    const malformed = structuredClone(config);
    malformed.profiles.store.storeProductId = bad;
    assert.throws(() => identity.resolveProfile(malformed, 'store'), /storeProductId/, String(bad));
  }
});
