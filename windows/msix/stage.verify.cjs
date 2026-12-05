const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const identity = require('./identity.cjs');
const { decodePng, TILES } = require('./tiles.cjs');
const { findSecretLikeFiles, stageCandidate } = require('./stage.cjs');
const { verifyLayout } = require('./layout.cjs');

const repository = path.resolve(__dirname, '..', '..');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function fixture(context, files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mouthlife-msix-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const web = path.join(root, 'web');
  const entries = {
    'index.html': '<!doctype html><title>MouthLife</title>',
    'assets/app.js': 'console.log(1);',
    'music/toronto.m4a': '0123456789',
    'sw.js': 'self.addEventListener("fetch", () => {});',
    ...files,
  };
  for (const [name, content] of Object.entries(entries)) {
    fs.mkdirSync(path.dirname(path.join(web, name)), { recursive: true });
    fs.writeFileSync(path.join(web, name), content);
  }
  return { root, web };
}

function storeConfig() {
  const config = structuredClone(identity.loadIdentityConfig());
  Object.assign(config.profiles.store, {
    name: '12345MouthLifeOrg.MouthLife',
    publisher: 'CN=0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F9',
    publisherDisplayName: 'MouthLife Org',
    displayName: 'MouthLife: The Plaque Dimension',
    version: '1.0.0.0',
  });
  config.profiles.store.packageFamilyName = identity.packageFamilyName(
    config.profiles.store.name, config.profiles.store.publisher);
  return config;
}

function listFiles(directory) {
  return fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

test('scratch staging collects every package input with a content hash manifest', (context) => {
  const { root, web } = fixture(context);
  const outDir = path.join(root, 'out');
  const inputs = stageCandidate({ profileName: 'scratch', webDir: web, outDir });
  const profile = identity.resolveProfile(identity.loadIdentityConfig(), 'scratch');
  const stage = path.join(outDir, 'stage');

  assert.deepEqual(listFiles(stage), [
    'AppxManifest.xml',
    ...TILES.map((tile) => `Assets/${tile.file}`),
    'helper/package-family.c',
    'host/assets.cjs',
    'host/extra-metadata.json',
    'host/main.cjs',
    'host/outbound.json',
    'host/package.json',
    'resources/mouthlife/assets/app.js',
    'resources/mouthlife/index.html',
    'resources/mouthlife/music/toronto.m4a',
  ].sort());
  assert.deepEqual(inputs.files.map((file) => file.path), listFiles(stage));
  for (const file of inputs.files) {
    const data = fs.readFileSync(path.join(stage, file.path));
    assert.equal(file.sha256, sha256(data), file.path);
    assert.equal(file.size, data.length, file.path);
  }
  assert.equal(inputs.inputsSHA256, sha256(JSON.stringify(inputs.files)));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outDir, 'package-inputs.json'), 'utf8')), inputs);
  assert.deepEqual(inputs.identity, {
    profile: 'scratch',
    store: false,
    name: profile.name,
    publisher: profile.publisher,
    publisherDisplayName: profile.publisherDisplayName,
    displayName: profile.displayName,
    version: profile.version,
    applicationId: profile.applicationId,
    executable: `${profile.executable}.exe`,
    packageFamilyName: profile.packageFamilyName,
    aumid: profile.aumid,
  });
  const metadata = JSON.parse(fs.readFileSync(path.join(repository, 'windows', 'package.json'), 'utf8'));
  const pinned = /const electronArchiveSHA256 = '([0-9a-f]{64})'/.exec(
    fs.readFileSync(path.join(repository, 'windows', 'build.cjs'), 'utf8'));
  assert.deepEqual(inputs.electron, { version: metadata.build.electronVersion, archiveSHA256: pinned[1] });
  assert.equal(typeof inputs.source.revision, 'string');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(stage, 'host', 'extra-metadata.json'), 'utf8')),
    profile.extraMetadata);
  for (const name of ['main.cjs', 'assets.cjs', 'outbound.json', 'package.json']) {
    assert.deepEqual(fs.readFileSync(path.join(stage, 'host', name)),
      fs.readFileSync(path.join(repository, 'windows', name)), name);
  }
  assert.deepEqual(fs.readFileSync(path.join(stage, 'helper', 'package-family.c')),
    fs.readFileSync(path.join(__dirname, 'package-family.c')));
  const manifest = identity.parseXml(fs.readFileSync(path.join(stage, 'AppxManifest.xml'), 'utf8'));
  assert.equal(manifest.name, 'Package');
});

test('staging is reproducible and replaces stale output', (context) => {
  const { root, web } = fixture(context);
  const first = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'a') });
  fs.writeFileSync(path.join(root, 'a', 'stage', 'stale.txt'), 'old');
  const again = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'a') });
  const second = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'b') });
  assert.deepEqual(again.files, first.files);
  assert.deepEqual(second.files, first.files);
  assert.equal(second.inputsSHA256, first.inputsSHA256);
  assert.equal(fs.existsSync(path.join(root, 'a', 'stage', 'stale.txt')), false);
  const bumped = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'c'), version: '0.1.9.0' });
  assert.equal(bumped.identity.version, '0.1.9.0');
  assert.notEqual(bumped.inputsSHA256, first.inputsSHA256);
});

test('tiles have the required MSIX sizes and come from the shipped icon', (context) => {
  const { root, web } = fixture(context);
  const outDir = path.join(root, 'out');
  stageCandidate({ profileName: 'scratch', webDir: web, outDir });
  const required = ['StoreLogo.png', 'Square44x44Logo.png', 'Square150x150Logo.png'];
  for (const file of required) assert.ok(TILES.some((tile) => tile.file === file), file);
  for (const tile of TILES) {
    const image = decodePng(fs.readFileSync(path.join(outDir, 'stage', 'Assets', tile.file)));
    assert.deepEqual([image.width, image.height], [tile.width, tile.height], tile.file);
    const center = ((image.height >> 1) * image.width + (image.width >> 1)) * image.channels;
    assert.ok(image.pixels[center] + image.pixels[center + 1] + image.pixels[center + 2] > 300,
      `${tile.file} center should show the bright tooth`);
  }
  const icon = decodePng(fs.readFileSync(path.join(repository, 'public', 'icon-512.png')));
  assert.deepEqual([icon.width, icon.height], [512, 512]);
});

test('secret-looking files stop staging', (context) => {
  for (const [name, content] of [
    ['signing.pfx', 'x'], ['keys/dev.p12', 'x'], ['.env', 'A=1'], ['store-password.txt', 'x'],
    ['notes.txt', `-----BEGIN ${'PRIVATE'} KEY-----\nabc\n-----END ${'PRIVATE'} KEY-----`],
    ['pgp.asc', `-----BEGIN PGP ${'PRIVATE'} KEY BLOCK-----\nabc`], ['upload.jks', 'x'],
    ['AuthKey_ABC.p8', 'x'], ['cert.pvk', 'x'],
  ]) {
    const { root, web } = fixture(context, { [name]: content });
    assert.equal(findSecretLikeFiles(web).length, 1, name);
    assert.throws(() => stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'out') }),
      (error) => /secret/.test(error.message) && error.message.includes(path.basename(name)), name);
    assert.equal(fs.existsSync(path.join(root, 'out', 'package-inputs.json')), false, name);
  }
  const { web } = fixture(context);
  assert.deepEqual(findSecretLikeFiles(web), []);
});

test('the Store profile cannot stage with placeholders and stages once filled', (context) => {
  const { root, web } = fixture(context);
  const config = identity.loadIdentityConfig();
  if (identity.placeholderFields(config.profiles.store).length) {
    assert.throws(() => stageCandidate({ profileName: 'store', webDir: web, outDir: path.join(root, 'store') }),
      /placeholder/);
    assert.equal(fs.existsSync(path.join(root, 'store')), false);
  }
  const filled = stageCandidate({ profileName: 'store', config: storeConfig(), webDir: web, outDir: path.join(root, 'filled') });
  const scratch = stageCandidate({ profileName: 'scratch', config: storeConfig(), webDir: web, outDir: path.join(root, 'scratch') });
  assert.equal(filled.identity.store, true);
  assert.notEqual(filled.identity.packageFamilyName, scratch.identity.packageFamilyName);
  const shared = (list) => list.files.filter((file) => file.path.startsWith('resources/'));
  assert.deepEqual(shared(filled), shared(scratch));
  const collide = storeConfig();
  collide.profiles.store.name = collide.profiles.scratch.name;
  collide.profiles.store.packageFamilyName = identity.packageFamilyName(collide.profiles.store.name,
    collide.profiles.store.publisher);
  assert.throws(() => stageCandidate({ profileName: 'store', config: collide, webDir: web, outDir: path.join(root, 'x') }),
    /name/);
});

test('staging refuses unsafe output directories', (context) => {
  const { web } = fixture(context);
  for (const outDir of [path.parse(repository).root, repository, path.dirname(repository), path.join(repository, 'windows')]) {
    assert.throws(() => stageCandidate({ profileName: 'scratch', webDir: web, outDir }), /output/, outDir);
  }
});

test('the assembled Windows layout is checked against the staged inputs', (context) => {
  const { root, web } = fixture(context);
  const outDir = path.join(root, 'out');
  const inputs = stageCandidate({ profileName: 'scratch', webDir: web, outDir });
  const layout = path.join(root, 'layout');
  const stage = path.join(outDir, 'stage');
  fs.cpSync(path.join(stage, 'resources'), path.join(layout, 'resources'), { recursive: true });
  fs.cpSync(path.join(stage, 'Assets'), path.join(layout, 'Assets'), { recursive: true });
  fs.copyFileSync(path.join(stage, 'AppxManifest.xml'), path.join(layout, 'AppxManifest.xml'));
  fs.writeFileSync(path.join(layout, inputs.identity.executable), 'MZ');
  fs.writeFileSync(path.join(layout, 'resources', 'app.asar'), 'asar');
  fs.writeFileSync(path.join(layout, 'resources', 'package-family.exe'), 'MZ helper');
  const metadata = JSON.parse(fs.readFileSync(path.join(stage, 'host', 'package.json'), 'utf8'));
  const asar = {
    'main.cjs': fs.readFileSync(path.join(stage, 'host', 'main.cjs')),
    'assets.cjs': fs.readFileSync(path.join(stage, 'host', 'assets.cjs')),
    'outbound.json': fs.readFileSync(path.join(stage, 'host', 'outbound.json')),
    'package.json': Buffer.from(JSON.stringify({ ...metadata, ...JSON.parse(
      fs.readFileSync(path.join(stage, 'host', 'extra-metadata.json'), 'utf8')) })),
  };
  const readAsar = (file) => asar[file];
  const helperSHA256 = sha256('MZ helper');

  const report = verifyLayout({ layoutDir: layout, stageDir: stage, inputs, readAsar, helperSHA256 });
  assert.equal(report.identity.packageFamilyName, inputs.identity.packageFamilyName);
  assert.equal(report.inputsSHA256, inputs.inputsSHA256);
  assert.ok(report.files.some((file) => file.path === 'resources/package-family.exe' && file.sha256 === helperSHA256));

  const failures = [
    (dir) => fs.writeFileSync(path.join(dir, 'resources', 'mouthlife', 'sw.js'), 'x'),
    (dir) => fs.writeFileSync(path.join(dir, 'resources', 'mouthlife', 'index.html'), 'changed'),
    (dir) => fs.rmSync(path.join(dir, 'resources', 'mouthlife', 'music', 'toronto.m4a')),
    (dir) => fs.writeFileSync(path.join(dir, 'AppxManifest.xml'), '<Package/>'),
    (dir) => fs.writeFileSync(path.join(dir, 'Assets', TILES[0].file), 'png'),
    (dir) => fs.rmSync(path.join(dir, inputs.identity.executable)),
    (dir) => fs.writeFileSync(path.join(dir, 'resources', 'package-family.exe'), 'other'),
    (dir) => fs.writeFileSync(path.join(dir, 'Uninstall MouthLife.exe'), 'MZ'),
    (dir) => fs.writeFileSync(path.join(dir, 'dev.pfx'), 'x'),
    () => { asar['package.json'] = Buffer.from(JSON.stringify(metadata)); },
    () => { asar['main.cjs'] = Buffer.from('changed'); },
  ];
  for (const [index, damage] of failures.entries()) {
    const copy = path.join(root, `layout-${index}`);
    fs.cpSync(layout, copy, { recursive: true });
    const saved = { ...asar };
    damage(copy);
    assert.throws(() => verifyLayout({ layoutDir: copy, stageDir: stage, inputs, readAsar, helperSHA256 }), Error,
      `damage ${index}`);
    Object.assign(asar, saved);
  }
});

test('tracked Windows packaging files hold no signing material and ignore it locally', () => {
  const tracked = execFileSync('git', ['ls-files', '--', 'windows'], { cwd: repository, encoding: 'utf8' })
    .split('\n').filter(Boolean);
  assert.ok(tracked.length > 0);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mouthlife-tracked-'));
  try {
    for (const file of tracked) {
      const target = path.join(temp, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(repository, file), target);
    }
    assert.deepEqual(findSecretLikeFiles(temp), []);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  for (const file of ['windows/msix/dev.pfx', 'windows/msix/key.p12', 'windows/msix/key.pvk', 'windows/msix/a.pem']) {
    assert.doesNotThrow(() => execFileSync('git', ['check-ignore', '-q', file], { cwd: repository }), file);
  }
});

test('the Windows-side script builds, packs and certifies without secrets on the command line', () => {
  const script = fs.readFileSync(path.join(__dirname, 'build-msix.ps1'), 'utf8');
  for (const expected of [
    'stage.cjs', 'layout.cjs', 'cl.exe', '/WX', '/MT', 'package-family.c', 'makeappx.exe', 'pack',
    'signtool.exe', '/sha1', 'verify', 'appcert.exe', '-appxpackagepath', 'Get-FileHash',
  ]) {
    assert.ok(script.includes(expected), expected);
  }
  assert.doesNotMatch(script, /signtool[^\n]*\s\/(?:p|f)\s/i);
  assert.doesNotMatch(script, /IDREAM/i);
});
