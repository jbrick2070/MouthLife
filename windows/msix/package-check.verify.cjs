const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { stageCandidate } = require('./stage.cjs');
const { verifyLayout } = require('./layout.cjs');
const { verifyPackage } = require('./package-check.cjs');

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// Stages a tiny payload, assembles a layout the way layout.cjs does and returns what MakeAppx
// unpack would give back for it.
function packedFixture(context) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mouthlife-package-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const web = path.join(root, 'web');
  for (const [name, content] of Object.entries({
    'index.html': '<!doctype html><title>MouthLife</title>',
    'assets/app.js': 'console.log(1);',
    'music/toronto.m4a': '0123456789',
  })) {
    fs.mkdirSync(path.dirname(path.join(web, name)), { recursive: true });
    fs.writeFileSync(path.join(web, name), content);
  }
  const outDir = path.join(root, 'out');
  const inputs = stageCandidate({ profileName: 'scratch', webDir: web, outDir });
  const stage = path.join(outDir, 'stage');
  const layoutDir = path.join(root, 'layout');
  fs.cpSync(path.join(stage, 'resources'), path.join(layoutDir, 'resources'), { recursive: true });
  fs.cpSync(path.join(stage, 'Assets'), path.join(layoutDir, 'Assets'), { recursive: true });
  fs.copyFileSync(path.join(stage, 'AppxManifest.xml'), path.join(layoutDir, 'AppxManifest.xml'));
  fs.writeFileSync(path.join(layoutDir, inputs.identity.executable), 'MZ');
  fs.writeFileSync(path.join(layoutDir, 'resources', 'app.asar'), 'asar');
  fs.writeFileSync(path.join(layoutDir, 'resources', 'package-family.exe'), 'MZ helper');
  const metadata = JSON.parse(fs.readFileSync(path.join(stage, 'host', 'package.json'), 'utf8'));
  const extra = JSON.parse(fs.readFileSync(path.join(stage, 'host', 'extra-metadata.json'), 'utf8'));
  const asar = {
    'main.cjs': fs.readFileSync(path.join(stage, 'host', 'main.cjs')),
    'assets.cjs': fs.readFileSync(path.join(stage, 'host', 'assets.cjs')),
    'outbound.json': fs.readFileSync(path.join(stage, 'host', 'outbound.json')),
    'package.json': Buffer.from(JSON.stringify({ ...metadata, ...extra })),
  };
  const layout = verifyLayout({
    layoutDir, stageDir: stage, inputs, readAsar: (file) => asar[file], helperSHA256: sha256('MZ helper'),
  });
  const unpackedDir = path.join(root, 'unpacked');
  fs.cpSync(layoutDir, unpackedDir, { recursive: true });
  fs.writeFileSync(path.join(unpackedDir, 'AppxBlockMap.xml'), '<BlockMap/>');
  return { root, inputs, layout, unpackedDir };
}

test('the unpacked MSIX matches the verified layout and the staged inputs file by file', (context) => {
  const { inputs, layout, unpackedDir } = packedFixture(context);
  const report = verifyPackage({ unpackedDir, layout, inputs });
  assert.equal(report.packageFamilyName, 'MouthLife.MsixScratch_kr4wvfjbyyp6y');
  assert.equal(report.packageFamilyName, inputs.identity.packageFamilyName);
  assert.equal(report.layoutFiles, layout.files.length);
  assert.equal(report.matchedLayoutFiles, layout.files.length);
  const packagedInputs = inputs.files.filter((file) => /^(?:AppxManifest\.xml$|Assets\/|resources\/mouthlife\/)/.test(file.path));
  assert.equal(report.matchedInputFiles, packagedInputs.length);
  assert.deepEqual(report.makeAppxMetadata, ['AppxBlockMap.xml']);
  assert.equal(report.inputsSHA256, inputs.inputsSHA256);
  assert.deepEqual(report.source, inputs.source);
  assert.deepEqual(report.packagingSource, inputs.packagingSource);
  assert.equal(report.webSHA256, inputs.webSHA256);
  assert.equal(report.layoutSHA256, layout.layoutSHA256);
  assert.deepEqual(report.identity, {
    name: 'MouthLife.MsixScratch',
    publisher: 'CN=MouthLife Scratch Signing Test',
    version: inputs.identity.version,
    processorArchitecture: 'x64',
    applicationId: 'Main',
    executable: 'MouthLife.exe',
  });
});

test('a package that differs from the layout or the staged identity is refused', (context) => {
  const { root, inputs, layout, unpackedDir } = packedFixture(context);
  const damages = [
    ['a missing payload file', (dir) => fs.rmSync(path.join(dir, 'resources', 'mouthlife', 'music', 'toronto.m4a'))],
    ['a changed payload file', (dir) => fs.writeFileSync(path.join(dir, 'resources', 'mouthlife', 'index.html'), 'x')],
    ['an extra file', (dir) => fs.writeFileSync(path.join(dir, 'extra.dll'), 'MZ')],
    ['Electron\'s default app', (dir) => fs.writeFileSync(path.join(dir, 'resources', 'default_app.asar'), 'a')],
    ['no block map', (dir) => fs.rmSync(path.join(dir, 'AppxBlockMap.xml'))],
    ['a changed helper', (dir) => fs.writeFileSync(path.join(dir, 'resources', 'package-family.exe'), 'MZ other')],
  ];
  for (const [label, damage] of damages) {
    const copy = path.join(root, `unpacked-${label.replace(/\W+/g, '-')}`);
    fs.cpSync(unpackedDir, copy, { recursive: true });
    damage(copy);
    assert.throws(() => verifyPackage({ unpackedDir: copy, layout, inputs }), /MSIX package check failed/, label);
  }

  const otherInputs = structuredClone(inputs);
  otherInputs.inputsSHA256 = '0'.repeat(64);
  assert.throws(() => verifyPackage({ unpackedDir, layout, inputs: otherInputs }), /inputs/);

  const otherSource = { ...inputs, source: { ...inputs.source, revision: 'unrelated' } };
  assert.throws(() => verifyPackage({ unpackedDir, layout, inputs: otherSource }), /source/);
  const otherPayload = { ...inputs, webSHA256: '0'.repeat(64) };
  assert.throws(() => verifyPackage({ unpackedDir, layout, inputs: otherPayload }), /web payload/);

  const otherIdentity = structuredClone(inputs);
  otherIdentity.identity.packageFamilyName = 'MouthLife.MsixScratch_0000000000000';
  assert.throws(() => verifyPackage({ unpackedDir, layout, inputs: otherIdentity }), /identity/);

  const otherFile = structuredClone(inputs);
  otherFile.files.find((file) => file.path === 'resources/mouthlife/assets/app.js').sha256 = '1'.repeat(64);
  assert.throws(() => verifyPackage({ unpackedDir, layout, inputs: otherFile }), /package-inputs\.json|inputs/);
});
