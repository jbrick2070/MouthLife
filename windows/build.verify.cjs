// Checks for the NSIS QA installer build (build.cjs). They run on any host without electron-builder
// installed: build.cjs loads electron-builder only when it builds.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { builtinModules } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { packagingFiles } = require('./msix/stage.cjs');

const repository = path.dirname(__dirname);
const builderSource = fs.readFileSync(path.join(__dirname, 'build.cjs'), 'utf8');

function tempDir(context, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function listFiles(directory) {
  return fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

function electronApp(context) {
  const app = tempDir(context, 'mouthlife-nsis-app-');
  fs.mkdirSync(path.join(app, 'resources', 'mouthlife'), { recursive: true });
  for (const file of ['resources/default_app.asar', 'version', 'resources/app.asar', 'MouthLife Windows QA.exe',
    'LICENSE.electron.txt', 'resources/mouthlife/index.html']) {
    fs.writeFileSync(path.join(app, file), 'x');
  }
  return app;
}

test('the NSIS build removes Electron\'s default app and version file before the installer is made', async (context) => {
  const builder = require('./build.cjs');
  const archive = path.join(os.tmpdir(), 'electron-v45.6.1-win32-x64.zip');
  const config = builder.nsisConfig(archive);
  assert.equal(config.electronDist, archive);
  // electron-builder runs afterPack on win-unpacked after copying extraResources and before it
  // builds the NSIS target, so the installer is made from the cleaned folder.
  assert.equal(typeof config.afterPack, 'function');
  const app = electronApp(context);
  await config.afterPack({ appOutDir: app });
  assert.deepEqual(listFiles(app), ['LICENSE.electron.txt', 'MouthLife Windows QA.exe', 'resources/app.asar',
    'resources/mouthlife/index.html']);

  // The MSIX layout's helper and leftover pattern are reused rather than copied.
  assert.match(builderSource, /require\('\.\/msix\/layout\.cjs'\)/);
  assert.doesNotMatch(builderSource, /default_app/);
});

test('the NSIS build stops if the unpacked app still has Electron or installer leftovers', (context) => {
  const builder = require('./build.cjs');
  const app = electronApp(context);
  assert.throws(() => builder.assertNoLeftovers(app), /default_app\.asar/);
  fs.rmSync(path.join(app, 'resources', 'default_app.asar'));
  assert.throws(() => builder.assertNoLeftovers(app), /version/);
  fs.rmSync(path.join(app, 'version'));
  assert.doesNotThrow(() => builder.assertNoLeftovers(app));
  fs.writeFileSync(path.join(app, 'resources', 'mouthlife', 'sw.js'), 'x');
  assert.throws(() => builder.assertNoLeftovers(app), /sw\.js/);
});

test('the NSIS build loads and names its commit from a git archive without Git', (context) => {
  // A `git archive` copy: the Windows packaging files, the root package.json and the expanded marker.
  const archive = tempDir(context, 'mouthlife-nsis-archive-');
  for (const file of [...packagingFiles(repository), 'package.json']) {
    const target = path.join(archive, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(repository, file), target);
  }
  const commit = '01bb92bfc86b69b8b9a4d2a1afcbe62e17bc415d';
  fs.writeFileSync(path.join(archive, '.git-archive-revision'), `${commit}\n`);
  // No Git and no installed packages: PATH is empty and the copy has no node_modules.
  const script = `process.stdout.write(JSON.stringify(require(${JSON.stringify(path.join(archive, 'windows', 'build.cjs'))}).evidenceSource()))`;
  const output = execFileSync(process.execPath, ['-e', script], { cwd: archive, env: { PATH: '' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output), { revision: commit, workingTreeDirty: null, revisionFrom: 'git-archive' });

  // build.cjs reads the revision through stage.cjs instead of running Git itself.
  assert.doesNotMatch(builderSource, /['"]git['"]/);
  assert.match(builderSource, /sourceRevision/);
});

test('the NSIS build names the checkout commit when Git is available', (context) => {
  let head;
  try {
    head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    context.skip('not a Git checkout');
    return;
  }
  const source = require('./build.cjs').evidenceSource();
  assert.equal(source.revision, head);
  assert.equal(source.revisionFrom, 'git');
  assert.equal(typeof source.workingTreeDirty, 'boolean');
});

test('every package the Windows scripts require is pinned in package.json and the lockfile', () => {
  const metadata = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(__dirname, 'package-lock.json'), 'utf8'));
  const declared = { ...metadata.dependencies, ...metadata.devDependencies };
  const builtins = new Set(builtinModules);
  const required = new Set();
  // The build and host scripts; the .verify.cjs checks use Node built-ins only.
  const scripts = listFiles(__dirname).filter((name) => /\.cjs$/.test(name) && !/\.verify\.cjs$/.test(name) &&
    !/(?:^|\/)(?:node_modules|\.build)\//.test(name));
  for (const file of scripts) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const [, name] of source.matchAll(/require\('([^']+)'\)/g)) {
      if (name.startsWith('.') || name.startsWith('node:') || builtins.has(name)) continue;
      // The packaged host runs inside Electron, which provides this module.
      if (name === 'electron') continue;
      required.add(name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0]);
    }
  }
  assert.ok(required.has('@electron/asar'));
  assert.ok(required.has('electron-builder'));
  for (const name of required) {
    assert.match(declared[name] ?? '', /^\d+\.\d+\.\d+$/, `${name} is pinned in windows/package.json`);
    assert.equal(lock.packages[''].devDependencies?.[name] ?? lock.packages[''].dependencies?.[name], declared[name],
      `${name} is in the lockfile root`);
    assert.equal(lock.packages[`node_modules/${name}`]?.version, declared[name], `${name} resolves to the pinned version`);
  }
  assert.deepEqual(lock.packages[''].devDependencies, metadata.devDependencies);
  assert.equal(declared['@electron/asar'], '3.4.1');
});

test('the NSIS QA installer keeps its product name and version', () => {
  const metadata = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(__dirname, 'package-lock.json'), 'utf8'));
  assert.equal(metadata.productName, 'MouthLife Windows QA');
  assert.equal(metadata.version, '0.1.3');
  assert.equal(lock.version, '0.1.3');
  assert.equal(lock.packages[''].version, '0.1.3');
  assert.equal(metadata.build.win.target, 'nsis');
  assert.equal(metadata.build.artifactName, 'MouthLife-Windows-QA-Setup-${version}-${arch}.${ext}');
});

test('layout.cjs exports its helpers before it runs, so build.cjs gets them when layout.cjs loads it', (context) => {
  // layout.cjs requires build.cjs from main(), and build.cjs requires layout.cjs back. Run as a
  // script, layout.cjs must set module.exports first or build.cjs captures an empty object.
  const dir = tempDir(context, 'mouthlife-layout-cycle-');
  fs.writeFileSync(path.join(dir, 'version'), '45.6.1');
  const layoutPath = path.join(__dirname, 'msix', 'layout.cjs');
  // Load layout.cjs as the main module, with main() replaced by build.cjs's afterPack hook.
  const replacement = `(async () => { await require(${JSON.stringify(path.join(__dirname, 'build.cjs'))})` +
    `.nsisConfig('x').afterPack({ appOutDir: ${JSON.stringify(dir)} }); })()`;
  const source = fs.readFileSync(layoutPath, 'utf8').replace('main().catch(', `${replacement}.catch(`);
  assert.ok(source.includes(replacement));
  const probe = [
    "const Module = require('node:module');",
    `const file = ${JSON.stringify(layoutPath)};`,
    'const layout = new Module(file, null);',
    'layout.filename = file;',
    "layout.paths = Module._nodeModulePaths(require('node:path').dirname(file));",
    'require.cache[file] = layout;',
    `layout._compile(${JSON.stringify(source)}.replace('require.main === module', 'true'), file);`,
  ].join('\n');
  execFileSync(process.execPath, ['-e', probe], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(fs.existsSync(path.join(dir, 'version')), false);
});

// electron-builder 26.18 runs the nsis 1.2.1 toolset through makensis.cmd on Windows, and cmd.exe
// breaks the quoted -X arguments. build.cjs points ELECTRON_BUILDER_NSIS_DIR at the toolset's
// windows folder so electron-builder runs windows\Bin\makensis.exe directly.
function nsisToolset(context, { exe = true } = {}) {
  const cache = tempDir(context, 'mouthlife-nsis-cache-');
  const bundle = path.join(cache, 'nsis@1.2.1', 'nsis-bundle-3.12-abcde');
  fs.mkdirSync(path.join(bundle, 'windows', 'Bin'), { recursive: true });
  fs.writeFileSync(path.join(bundle, 'makensis.cmd'), '@echo off');
  fs.writeFileSync(path.join(bundle, 'windows', 'makensis.exe'), 'x');
  if (exe) fs.writeFileSync(path.join(bundle, 'windows', 'Bin', 'makensis.exe'), 'x');
  const calls = [];
  const getMakeNsisPath = async (...args) => {
    calls.push(args);
    return { path: path.join(bundle, 'makensis.cmd') };
  };
  return { bundle, calls, getMakeNsisPath };
}

test('on Windows the NSIS build finds the toolset electron-builder downloaded and its makensis.exe', async (context) => {
  const builder = require('./build.cjs');
  const { bundle, calls, getMakeNsisPath } = nsisToolset(context);
  for (const env of [{}, { ELECTRON_BUILDER_NSIS_DIR: '' }, { ELECTRON_BUILDER_NSIS_DIR: '  ' }]) {
    const dir = await builder.resolveNsisDir({ platform: 'win32', env, getMakeNsisPath });
    assert.equal(dir, path.join(bundle, 'windows'));
  }
  // electron-builder resolves (and on first use downloads) the toolset pinned in package.json.
  assert.deepEqual(calls, [['1.2.1'], ['1.2.1'], ['1.2.1']]);
});

test('the NSIS build leaves ELECTRON_BUILDER_NSIS_DIR alone off Windows or when it is already set', async (context) => {
  const builder = require('./build.cjs');
  const { calls, getMakeNsisPath } = nsisToolset(context);
  for (const platform of ['darwin', 'linux']) {
    assert.equal(await builder.resolveNsisDir({ platform, env: {}, getMakeNsisPath }), null);
  }
  const env = { ELECTRON_BUILDER_NSIS_DIR: 'C:\\nsis\\windows' };
  assert.equal(await builder.resolveNsisDir({ platform: 'win32', env, getMakeNsisPath }), null);
  assert.equal(env.ELECTRON_BUILDER_NSIS_DIR, 'C:\\nsis\\windows');
  assert.deepEqual(calls, []);
});

test('the NSIS build stops with a clear message when the toolset has no makensis.exe', async (context) => {
  const builder = require('./build.cjs');
  const missing = nsisToolset(context, { exe: false });
  await assert.rejects(builder.resolveNsisDir({ platform: 'win32', env: {}, getMakeNsisPath: missing.getMakeNsisPath }),
    (error) => error.message.includes(path.join(missing.bundle, 'windows', 'Bin', 'makensis.exe')) &&
      /ELECTRON_BUILDER_NSIS_DIR/.test(error.message));

  // An electron-builder that no longer uses the makensis.cmd entry point needs a review.
  const other = nsisToolset(context);
  await assert.rejects(builder.resolveNsisDir({ platform: 'win32', env: {},
    getMakeNsisPath: async () => ({ path: path.join(other.bundle, 'windows', 'Bin', 'makensis.exe') }) }),
  /makensis\.cmd/);

  // A failed download or cache lookup names the toolset.
  await assert.rejects(builder.resolveNsisDir({ platform: 'win32', env: {},
    getMakeNsisPath: async () => { throw new Error('offline'); } }),
  (error) => /nsis 1\.2\.1/.test(error.message) && /offline/.test(error.message));
});

function fakeBuilder(env, seen) {
  return {
    Arch: { x64: 'x64' },
    Platform: { WINDOWS: { createTarget: (target, arch) => `${target}:${arch}` } },
    build: async (options) => {
      seen.push({ options, nsisDir: env.ELECTRON_BUILDER_NSIS_DIR });
      if (options.fail) throw new Error('build failed');
      return ['MouthLife-Windows-QA-Setup-0.1.2-x64.exe'];
    },
  };
}

test('the NSIS build sets ELECTRON_BUILDER_NSIS_DIR only while electron-builder runs', async (context) => {
  const builder = require('./build.cjs');
  const { bundle, getMakeNsisPath } = nsisToolset(context);
  const archive = path.join(os.tmpdir(), 'electron-v45.6.1-win32-x64.zip');

  const env = { PATH: 'x' };
  const seen = [];
  const artifacts = await builder.buildInstaller(archive, { platform: 'win32', env, getMakeNsisPath,
    builder: fakeBuilder(env, seen) });
  assert.deepEqual(artifacts, ['MouthLife-Windows-QA-Setup-0.1.2-x64.exe']);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].nsisDir, path.join(bundle, 'windows'));
  assert.equal(seen[0].options.targets, 'nsis:x64');
  assert.equal(seen[0].options.config.electronDist, archive);
  assert.equal(seen[0].options.publish, 'never');
  assert.deepEqual(env, { PATH: 'x' });

  // A blank value is restored after the build, even when the build fails.
  const blank = { ELECTRON_BUILDER_NSIS_DIR: ' ' };
  const failing = fakeBuilder(blank, seen);
  const build = failing.build;
  failing.build = (options) => build({ ...options, fail: true });
  await assert.rejects(builder.buildInstaller(archive, { platform: 'win32', env: blank, getMakeNsisPath, builder: failing }),
    /build failed/);
  assert.equal(seen[1].nsisDir, path.join(bundle, 'windows'));
  assert.deepEqual(blank, { ELECTRON_BUILDER_NSIS_DIR: ' ' });

  // Off Windows electron-builder runs with the environment untouched.
  const mac = {};
  await builder.buildInstaller(archive, { platform: 'darwin', env: mac, getMakeNsisPath, builder: fakeBuilder(mac, seen) });
  assert.equal(seen[2].nsisDir, undefined);
  assert.deepEqual(mac, {});

  // main() builds through buildInstaller.
  assert.match(builderSource, /await buildInstaller\(archive\)/);
});

test('electron-builder 26.18 resolves the NSIS toolset through makensis.cmd from its own app-builder-lib', (context) => {
  const metadata = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(__dirname, 'package-lock.json'), 'utf8'));
  // build.cjs loads app-builder-lib through electron-builder, which pins the same version.
  assert.equal(lock.packages['node_modules/electron-builder'].dependencies['app-builder-lib'], metadata.devDependencies['electron-builder']);
  assert.equal(lock.packages['node_modules/app-builder-lib'].version, metadata.devDependencies['electron-builder']);
  assert.equal(metadata.build.toolsets.nsis, '1.2.1');
  // With ELECTRON_BUILDER_NSIS_DIR set, electron-builder looks for elevate.exe in that folder, which
  // the toolset's windows folder lacks. The QA installer never packs the elevate helper.
  assert.equal(metadata.build.nsis.packElevateHelper, false);
  assert.equal(metadata.build.nsis.allowElevation, false);

  let getMakeNsisPath;
  try {
    require.resolve('electron-builder', { paths: [__dirname] });
  } catch {
    context.skip('electron-builder is not installed');
    return;
  }
  getMakeNsisPath = require('./build.cjs').loadMakeNsisPath();
  assert.equal(typeof getMakeNsisPath, 'function');
  const source = getMakeNsisPath.toString();
  assert.match(source, /ELECTRON_BUILDER_NSIS_DIR/);
  assert.match(source, /makensis\.cmd/);
  assert.match(source, /"Bin", "makensis\.exe"/);
});

test('electron-builder\'s own Windows lookup gives build.cjs the toolset folder with Bin\\makensis.exe', (context) => {
  // Runs electron-builder's real cache code as if on Windows, offline, from a copy of the toolset
  // archive it already downloaded on this host.
  try {
    require.resolve('electron-builder', { paths: [__dirname] });
  } catch {
    context.skip('electron-builder is not installed');
    return;
  }
  const hostCache = process.env.ELECTRON_BUILDER_CACHE || {
    darwin: path.join(os.homedir(), 'Library', 'Caches', 'electron-builder'),
    win32: path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'electron-builder', 'Cache'),
  }[process.platform] || path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'electron-builder');
  const archive = path.join(hostCache, 'nsis@1.2.1', 'nsis-bundle-3.12.tar.gz');
  if (!fs.existsSync(archive)) {
    context.skip('electron-builder has not downloaded the nsis 1.2.1 toolset on this host');
    return;
  }
  const cache = tempDir(context, 'mouthlife-nsis-real-cache-');
  fs.mkdirSync(path.join(cache, 'nsis@1.2.1'));
  fs.copyFileSync(archive, path.join(cache, 'nsis@1.2.1', 'nsis-bundle-3.12.tar.gz'));
  const script = [
    "Object.defineProperty(process, 'platform', { value: 'win32' });",
    `const builder = require(${JSON.stringify(path.join(__dirname, 'build.cjs'))});`,
    'builder.resolveNsisDir({ env: {} }).then((dir) => process.stdout.write(JSON.stringify(dir)));',
  ].join('\n');
  const env = { ...process.env, ELECTRON_BUILDER_CACHE: cache, ELECTRON_BUILDER_BINARIES_MIRROR: 'http://127.0.0.1:9/',
    ELECTRON_BUILDER_BINARIES_ALLOW_HTTP: 'true' };
  delete env.ELECTRON_BUILDER_NSIS_DIR;
  const dir = JSON.parse(execFileSync(process.execPath, ['-e', script], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  assert.equal(path.dirname(path.dirname(path.dirname(dir))), cache);
  assert.equal(path.basename(path.dirname(dir)).startsWith('nsis-bundle-3.12-'), true);
  assert.equal(path.basename(dir), 'windows');
  assert.equal(fs.statSync(path.join(dir, 'Bin', 'makensis.exe')).isFile(), true);
  assert.equal(fs.statSync(path.join(path.dirname(dir), 'makensis.cmd')).isFile(), true);
});
