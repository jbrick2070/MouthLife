const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const identity = require('./identity.cjs');
const { decodePng, deflateZlib, MAX_TILE_BYTES, renderTiles, TILES } = require('./tiles.cjs');
const { findSecretLikeFiles, packagingFiles, sourceRevision, stageCandidate } = require('./stage.cjs');
const { removeElectronLeftovers, verifyLayout } = require('./layout.cjs');

const repository = path.resolve(__dirname, '..', '..');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
// A `git archive` copy has no Git metadata; the Windows build machine receives the source that way.
const gitCheckout = (() => {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: repository, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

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
  assert.deepEqual(inputs.source, { revision: 'unknown', workingTreeDirty: null, from: 'external-web' });
  assert.deepEqual(inputs.packagingSource, sourceRevision());
  const payload = inputs.files.filter((file) => file.path.startsWith('resources/mouthlife/'));
  assert.equal(inputs.webSHA256, sha256(JSON.stringify(payload)));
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

test('only a web build run by staging inherits the checkout revision', (context) => {
  const checkout = sourceRevision();
  const older = checkout.revision.startsWith('a') ? 'bbbbbbbbbbbb' : 'aaaaaaaaaaaa';
  const { root, web } = fixture(context, { 'assets/app.js': `showVersion('0.1.0', '${older}');` });
  const out = path.join(root, 'out');
  // Substitute just the npm build in this host test. Both calls run the real staging CLI.
  const builder = path.join(root, 'fixture-build.cjs');
  fs.writeFileSync(builder, `
    const fs = require('node:fs');
    const path = require('node:path');
    const output = process.argv[process.argv.indexOf('--outDir') + 1];
    fs.writeFileSync(path.join(output, 'index.html'), '<title>Fresh build</title>');
  `);
  function stage(args) {
    const output = execFileSync(process.execPath, [path.join(__dirname, 'stage.cjs'),
      '--profile', 'scratch', '--out', out, ...args], {
      encoding: 'utf8', env: { ...process.env, npm_execpath: builder },
    });
    return { output, inputs: JSON.parse(fs.readFileSync(path.join(out, 'package-inputs.json'), 'utf8')) };
  }
  const fresh = stage([]).inputs;
  assert.deepEqual(fresh.source, checkout);
  assert.deepEqual(fresh.packagingSource, checkout);
  const { output, inputs } = stage(['--web', web]);
  assert.match(output, /External web payload, source revision unverified/);
  assert.deepEqual(inputs.source, { revision: 'unknown', workingTreeDirty: null, from: 'external-web' });
  assert.deepEqual(inputs.packagingSource, checkout);
  assert.notEqual(inputs.webSHA256, fresh.webSHA256);
  assert.equal(inputs.files.find((file) => file.path.endsWith('/app.js')).sha256,
    sha256(fs.readFileSync(path.join(web, 'assets', 'app.js'))));
});

test('staging is reproducible and replaces stale output', (context) => {
  const { root, web } = fixture(context);
  const first = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'a') });
  fs.writeFileSync(path.join(root, 'a', 'stage', 'stale.txt'), 'old');
  fs.writeFileSync(path.join(root, 'a', 'saved-receipt.txt'), 'keep');
  const again = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'a') });
  const second = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'b') });
  assert.deepEqual(again.files, first.files);
  assert.deepEqual(second.files, first.files);
  assert.equal(second.inputsSHA256, first.inputsSHA256);
  assert.equal(fs.existsSync(path.join(root, 'a', 'stage', 'stale.txt')), false);
  assert.equal(fs.readFileSync(path.join(root, 'a', 'saved-receipt.txt'), 'utf8'), 'keep');
  const bumped = stageCandidate({ profileName: 'scratch', webDir: web, outDir: path.join(root, 'c'), version: '0.1.9.0' });
  assert.equal(bumped.identity.version, '0.1.9.0');
  assert.notEqual(bumped.inputsSHA256, first.inputsSHA256);
  assert.equal(bumped.webSHA256, first.webSHA256);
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

test('tiles stay under the certification kit image limit and decode to the resampled pixels', () => {
  const icon = fs.readFileSync(path.join(repository, 'public', 'icon-512.png'));
  const tiles = renderTiles(icon);
  assert.deepEqual(tiles.map((tile) => tile.file), TILES.map((tile) => tile.file));
  for (const tile of tiles) {
    assert.ok(tile.data.length < MAX_TILE_BYTES, `${tile.file} is ${tile.data.length} bytes`);
    const image = decodePng(tile.data);
    assert.deepEqual(renderTiles(icon).find((again) => again.file === tile.file).data, tile.data, `${tile.file} repeats`);
    assert.equal(image.pixels.length, image.width * image.height * image.channels);
  }
});

test('the tile deflate round-trips through zlib, including long runs and empty input', () => {
  const { inflateSync } = require('node:zlib');
  let seed = 7;
  const noise = Buffer.alloc(70000, 0).map(() => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24);
  const runs = Buffer.concat([Buffer.alloc(40000, 9), Buffer.from('abcabcabcabcabc'), Buffer.alloc(300, 1)]);
  const repeats = Buffer.concat(Array.from({ length: 2000 }, (_, i) => Buffer.from(`row ${i % 37} `)));
  const boundaryRuns = [257, 258, 259, 516, 517].map((length) => Buffer.concat([Buffer.from([1]), Buffer.alloc(length, 2), Buffer.from([3])]));
  const far = (gap) => Buffer.concat([Buffer.from('needle!'), noise.subarray(0, gap), Buffer.from('needle!')]);
  const windowEdges = [32760, 32761, 32762, 40000].map(far);
  for (const data of [Buffer.alloc(0), Buffer.from([5]), Buffer.from([1, 2]), noise, runs, repeats, ...boundaryRuns,
    ...windowEdges]) {
    assert.deepEqual(inflateSync(deflateZlib(data)), data, `length ${data.length}`);
  }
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
  // As a `git archive` copy of this commit would say it: the clone running the tests may be dirty.
  const built = { ...sourceRevision(), workingTreeDirty: null };
  const filled = stageCandidate({ profileName: 'store', config: storeConfig(), webDir: web, outDir: path.join(root, 'filled') }, built);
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

test('a test web build is never staged for the Store', (context) => {
  for (const marker of ['data-share-test-diary', '__MOUTHLIFE_DEBUG__']) {
    const { root, web } = fixture(context, { 'assets/app.js': `x("${marker}")` });
    const outDir = path.join(root, 'out');
    assert.throws(() => stageCandidate({ profileName: 'store', webDir: web, outDir, config: storeConfig() }), /test web build/);
    assert.equal(fs.existsSync(outDir), false);
  }
});

test('the Store package is staged only from committed source', (context) => {
  // A copy of the packaging sources, so the checkout's own state cannot decide the result.
  const { root } = fixture(context);
  const copy = path.join(root, 'repo');
  for (const file of ['windows/msix', 'windows/package.json', 'windows/main.cjs', 'windows/assets.cjs',
    'windows/outbound.json', 'public/icon-512.png']) {
    fs.cpSync(path.join(repository, file), path.join(copy, file), { recursive: true });
  }
  fs.mkdirSync(path.join(copy, 'src'));
  fs.writeFileSync(path.join(copy, '.gitignore'), 'out/\n');
  const config = storeConfig();
  fs.writeFileSync(path.join(copy, 'windows', 'msix', 'store-identity.json'), JSON.stringify(config));
  const builder = path.join(root, 'fixture-build.cjs');
  fs.writeFileSync(builder, `
    const output = process.argv[process.argv.indexOf('--outDir') + 1];
    require('node:fs').writeFileSync(require('node:path').join(output, 'index.html'), '<title>Built</title>');
  `);
  const out = path.join(copy, 'out');
  const stage = (...args) => execFileSync(process.execPath, [path.join(copy, 'windows', 'msix', 'stage.cjs'),
    '--profile', 'store', '--out', out, ...args], { env: { ...process.env, npm_execpath: builder }, stdio: 'pipe' });
  const refused = (args, message) => {
    fs.rmSync(out, { recursive: true, force: true });
    assert.throws(() => stage(...args), message);
    assert.equal(fs.existsSync(out), false);
  };
  const source = () => JSON.parse(fs.readFileSync(path.join(out, 'package-inputs.json'), 'utf8')).source;

  // Neither Git nor an archive marker: the revision is unknown.
  refused([], /unknown revision|uncommitted/);

  // A `git archive` copy records the commit and no working-tree state.
  const marker = path.join(copy, '.git-archive-revision');
  fs.writeFileSync(marker, 'a'.repeat(40) + '\n');
  stage();
  assert.deepEqual(source(), { revision: 'a'.repeat(40), workingTreeDirty: null, from: 'git-archive' });
  refused(['--web', path.join(root, 'web')], /unknown revision/);
  fs.rmSync(marker);

  if (!gitCheckout) return;
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t', '-c', 'commit.gpgsign=false',
    ...args], { cwd: copy, stdio: 'pipe' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'fixture');
  fs.rmSync(out, { recursive: true, force: true });
  stage();
  assert.equal(source().workingTreeDirty, false);
  fs.writeFileSync(path.join(copy, 'src', 'experiment.ts'), '// not committed');
  refused([], /uncommitted/);
  fs.rmSync(path.join(copy, 'src', 'experiment.ts'));

  // A host file edited while the web build runs is not in the commit either.
  fs.appendFileSync(builder, `require('node:fs').appendFileSync(${JSON.stringify(path.join(copy, 'windows', 'main.cjs'))}, '// late');`);
  fs.rmSync(out, { recursive: true, force: true });
  assert.throws(() => stage(), /uncommitted/);
  assert.equal(fs.existsSync(path.join(out, 'stage')), false);
});

test('staging refuses unsafe output directories', (context) => {
  const { root, web } = fixture(context);
  const original = fs.readFileSync(path.join(web, 'index.html'));
  const alias = path.join(root, 'web-link');
  fs.symlinkSync(web, alias, 'junction');
  for (const outDir of [path.parse(repository).root, repository, path.dirname(repository), path.join(repository, 'windows'),
    root, web, path.join(web, 'new'), alias, path.join(alias, 'new')]) {
    assert.throws(() => stageCandidate({ profileName: 'scratch', webDir: web, outDir }), /output/, outDir);
  }
  assert.deepEqual(fs.readFileSync(path.join(web, 'index.html')), original);
});

test('staging leaves an unrecognized nonempty output directory intact', (context) => {
  const { root, web } = fixture(context);
  const outDir = path.join(root, 'out');
  fs.mkdirSync(outDir);
  fs.writeFileSync(path.join(outDir, 'notes.txt'), 'keep');
  assert.throws(() => stageCandidate({ profileName: 'scratch', webDir: web, outDir }), /unrecognized MSIX output/);
  assert.deepEqual(fs.readdirSync(outDir), ['notes.txt']);
  assert.equal(fs.readFileSync(path.join(outDir, 'notes.txt'), 'utf8'), 'keep');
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
  assert.deepEqual(report.source, inputs.source);
  assert.deepEqual(report.packagingSource, inputs.packagingSource);
  assert.equal(report.webSHA256, inputs.webSHA256);
  assert.throws(() => verifyLayout({ layoutDir: layout, stageDir: stage,
    inputs: { ...inputs, webSHA256: '0'.repeat(64) }, readAsar, helperSHA256 }), /webSHA256/);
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
    (dir) => fs.writeFileSync(path.join(dir, 'resources', 'default_app.asar'), 'asar'),
    (dir) => fs.writeFileSync(path.join(dir, 'version'), '45.6.1'),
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
  const tracked = packagingFiles(repository);
  assert.ok(tracked.length > 0);
  assert.ok(tracked.includes('windows/msix/build-msix.ps1'));
  assert.ok(!tracked.some((file) => /^windows\/(?:node_modules|\.build)\//.test(file)));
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
  const signingMaterial = ['windows/msix/dev.pfx', 'windows/msix/key.p12', 'windows/msix/key.pvk', 'windows/msix/a.pem'];
  if (gitCheckout) {
    for (const file of signingMaterial) {
      assert.doesNotThrow(() => execFileSync('git', ['check-ignore', '-q', file], { cwd: repository }), file);
    }
  } else {
    const ignored = fs.readFileSync(path.join(repository, 'windows', '.gitignore'), 'utf8').split(/\r?\n/);
    for (const file of signingMaterial) assert.ok(ignored.includes(`*${path.extname(file)}`), file);
  }
});

test('a source archive without Git lists the same packaging files and names its commit', (context) => {
  const archive = fs.mkdtempSync(path.join(os.tmpdir(), 'mouthlife-archive-'));
  context.after(() => fs.rmSync(archive, { recursive: true, force: true }));
  const tracked = packagingFiles(repository);
  for (const file of tracked) {
    const target = path.join(archive, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(repository, file), target);
  }
  fs.mkdirSync(path.join(archive, 'windows', 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(archive, 'windows', 'node_modules', 'pkg', 'index.js'), '');
  fs.mkdirSync(path.join(archive, 'windows', '.build', 'msix'), { recursive: true });
  fs.writeFileSync(path.join(archive, 'windows', '.build', 'msix', 'out.json'), '{}');
  assert.deepEqual(packagingFiles(archive), tracked);

  // git archive expands the placeholder through export-subst; a checkout keeps it.
  const commit = 'a60aa1bd025c86c530cfe184b69776998c8035c5';
  fs.writeFileSync(path.join(archive, '.git-archive-revision'), `${commit}\n`);
  assert.deepEqual(sourceRevision(archive), { revision: commit, workingTreeDirty: null, from: 'git-archive' });
  fs.writeFileSync(path.join(archive, '.git-archive-revision'), '$Format:%H$\n');
  assert.deepEqual(sourceRevision(archive), { revision: 'unknown', workingTreeDirty: true, from: 'unknown' });
});

test('the web build and staging read the archive revision that git archive writes', () => {
  const attributes = fs.readFileSync(path.join(repository, '.gitattributes'), 'utf8').split(/\r?\n/);
  assert.ok(attributes.includes('/.git-archive-revision export-subst'));
  const marker = fs.readFileSync(path.join(repository, '.git-archive-revision'), 'utf8').trim();
  assert.match(marker, /^(?:\$Format:%H\$|[0-9a-f]{40}(?:[0-9a-f]{24})?)$/);
  if (gitCheckout) {
    assert.equal(marker, '$Format:%H$');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
    assert.deepEqual(sourceRevision(repository).revision, head);
    assert.equal(sourceRevision(repository).from, 'git');
  }
  // The Settings revision is part of the hashed web payload, so Mac and Windows stagings agree
  // only if a source archive embeds the same revision as the checkout it came from.
  const vite = fs.readFileSync(path.join(repository, 'vite.config.ts'), 'utf8');
  assert.match(vite, /\.git-archive-revision/);
});

test('Electron files that electron-builder keeps for a custom archive are removed from the layout', (context) => {
  const layout = fs.mkdtempSync(path.join(os.tmpdir(), 'mouthlife-leftovers-'));
  context.after(() => fs.rmSync(layout, { recursive: true, force: true }));
  fs.mkdirSync(path.join(layout, 'resources'));
  for (const file of ['resources/default_app.asar', 'version', 'resources/app.asar', 'MouthLife.exe', 'LICENSE.electron.txt']) {
    fs.writeFileSync(path.join(layout, file), 'x');
  }
  assert.deepEqual(removeElectronLeftovers(layout), ['resources/default_app.asar', 'version']);
  assert.deepEqual(listFiles(layout), ['LICENSE.electron.txt', 'MouthLife.exe', 'resources/app.asar']);
  assert.deepEqual(removeElectronLeftovers(layout), []);
});

test('the Windows-side script builds, packs and certifies without secrets on the command line', () => {
  const script = fs.readFileSync(path.join(__dirname, 'build-msix.ps1'), 'utf8');
  for (const expected of [
    'stage.cjs', 'layout.cjs', 'cl.exe', '/WX', '/MT', '/guard:cf', 'package-family.c', 'makeappx.exe', 'pack',
    'unpack', 'package-check.cjs', 'signtool.exe', '/sha1', 'verify', 'appcert.exe', '-appxpackagepath', 'Get-FileHash',
  ]) {
    assert.ok(script.includes(expected), expected);
  }
  assert.doesNotMatch(script, /signtool[^\n]*\s\/(?:p|f)\s/i);
  assert.doesNotMatch(script, /IDREAM/i);
});

test('the Windows-side script runs in Windows PowerShell 5.1 and writes JSON without a BOM', () => {
  const script = fs.readFileSync(path.join(__dirname, 'build-msix.ps1'), 'utf8');
  const code = script.replace(/<#[\s\S]*?#>/g, '').split(/\r?\n/).map((line) => line.replace(/(^|\s)#.*$/, '')).join('\n');
  // PowerShell 7-only syntax: null-coalescing, null-conditional member access, pipeline chains,
  // the ternary operator and ForEach-Object -Parallel.
  for (const pattern of [/\?\?/, /\?\./, /\)\s*&&|&&\s*\(/, /\s\|\|\s/, /\s\?\s[^:\n]+\s:\s/, /-Parallel\b/]) {
    assert.doesNotMatch(code, pattern, String(pattern));
  }
  assert.match(script, /#Requires -Version 5\.1/);
  // Windows PowerShell 5.1 writes a byte order mark with Set-Content -Encoding utf8.
  assert.doesNotMatch(code, /Set-Content[^\n]*-Encoding\s+utf8/i);
  assert.match(code, /New-Object System\.Text\.UTF8Encoding \$false/);
});
