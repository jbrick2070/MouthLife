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
  assert.equal(metadata.version, '0.1.2');
  assert.equal(lock.version, '0.1.2');
  assert.equal(lock.packages[''].version, '0.1.2');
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
