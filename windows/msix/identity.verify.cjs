const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const identity = require('./identity.cjs');
const { TILES } = require('./tiles.cjs');

const microsoftPublisher = 'CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US';
const template = readFileSync(path.join(__dirname, 'AppxManifest.template.xml'), 'utf8');
const mainSource = readFileSync(path.join(__dirname, '..', 'main.cjs'), 'utf8');

// A filled Store identity shaped like Partner Center's Product identity page. Test-only values.
const storeSample = {
  name: '12345MouthLifeOrg.MouthLife',
  publisher: 'CN=0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F9',
  publisherDisplayName: 'MouthLife Org',
  displayName: 'MouthLife: The Plaque Dimension',
  version: '1.0.0.0',
};

function filledConfig(overrides = {}) {
  const config = structuredClone(identity.loadIdentityConfig());
  const sample = { ...storeSample, ...overrides };
  sample.packageFamilyName ??= identity.packageFamilyName(sample.name, sample.publisher);
  Object.assign(config.profiles.store, sample);
  return config;
}

function element(root, name) {
  const stack = [root];
  while (stack.length) {
    const node = stack.shift();
    if (node.name === name) return node;
    stack.push(...node.children);
  }
  return null;
}

function elements(root, name) {
  const found = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.shift();
    if (node.name === name) found.push(node);
    stack.push(...node.children);
  }
  return found;
}

test('publisher ID and package family name follow the Windows algorithm', () => {
  assert.equal(identity.publisherId(microsoftPublisher), '8wekyb3d8bbwe');
  assert.equal(identity.packageFamilyName('Microsoft.WindowsCalculator', microsoftPublisher),
    'Microsoft.WindowsCalculator_8wekyb3d8bbwe');
  assert.match(identity.publisherId('CN=MouthLife'), /^[0-9a-hjkmnp-tv-z]{13}$/);
});

test('every computed family satisfies the identity pattern main.cjs enforces', () => {
  const literal = /\/(\^\[A-Za-z0-9\.-\]\{3,50\}_\[a-z0-9\]\{13\}\$)\/\.test\(expected\)/.exec(mainSource);
  assert.ok(literal, 'main.cjs must keep its package family pattern next to the live identity check');
  const pattern = new RegExp(literal[1]);
  const scratch = identity.resolveProfile(identity.loadIdentityConfig(), 'scratch');
  const store = identity.resolveProfile(filledConfig(), 'store');
  for (const profile of [scratch, store]) {
    assert.match(profile.packageFamilyName, pattern);
    assert.equal(profile.packageFamilyName, identity.packageFamilyName(profile.name, profile.publisher));
    assert.equal(profile.aumid, `${profile.packageFamilyName}!${profile.applicationId}`);
    assert.equal(profile.extraMetadata.msixPackageFamilyName, profile.packageFamilyName);
  }
  const longest = identity.packageFamilyName('A'.repeat(50), storeSample.publisher);
  assert.match(longest, pattern);
});

test('the checked-in scratch profile is complete and records its own family', () => {
  const config = identity.loadIdentityConfig();
  const scratch = identity.resolveProfile(config, 'scratch');
  assert.equal(config.profiles.scratch.packageFamilyName, scratch.packageFamilyName);
  assert.equal(scratch.store, false);
  assert.match(scratch.displayName, /scratch/i);
  assert.equal(scratch.extraMetadata.version, scratch.version.split('.').slice(0, 3).join('.'));
});

test('the Store profile refuses placeholders and a family that differs from Partner Center', () => {
  const config = identity.loadIdentityConfig();
  const placeholderFields = identity.placeholderFields(config.profiles.store);
  if (placeholderFields.length) {
    assert.throws(() => identity.resolveProfile(config, 'store'), (error) => {
      assert.match(error.message, /placeholder/);
      for (const field of placeholderFields) assert.match(error.message, new RegExp(field));
      return true;
    });
  }
  assert.ok(identity.placeholderFields({ name: 'REPLACE_WITH_X', publisher: 'CN=ok' }).includes('name'));
  const store = identity.resolveProfile(filledConfig(), 'store');
  assert.equal(store.store, true);
  assert.equal(store.packageFamilyName, `${storeSample.name}_${identity.publisherId(storeSample.publisher)}`);
  assert.throws(() => identity.resolveProfile(filledConfig({ packageFamilyName: `${storeSample.name}_0123456789abc` }), 'store'),
    /package family/);
  assert.throws(() => identity.resolveProfile(filledConfig({ version: '1.0.0.1' }), 'store'), /revision/);
  assert.throws(() => identity.resolveProfile(identity.loadIdentityConfig(), 'missing'), /profile/);
});

test('identity values are validated before any manifest is rendered', () => {
  const invalid = [
    { name: 'Mouth_Life' }, { name: 'ab' }, { name: 'A'.repeat(51) }, { name: 'Mouth Life' },
    { publisher: 'O=MouthLife' }, { publisher: 'CN=' }, { publisher: 'CN=A;B' }, { publisher: 'CN=A,O=B' },
    { publisherDisplayName: '' }, { publisherDisplayName: ' padded' }, { displayName: '' },
    { displayName: 'x'.repeat(257) }, { version: '1.0.0' }, { version: '1.0.0.0.0' },
    { version: '65536.0.0.0' }, { version: '01.0.0.0' }, { version: '1.0.0.0 ' },
  ];
  for (const override of invalid) {
    assert.throws(() => identity.resolveProfile(filledConfig(override), 'store'), Error, JSON.stringify(override));
  }
  const config = filledConfig();
  config.shared.applicationId = '1Main';
  assert.throws(() => identity.resolveProfile(config, 'store'), /applicationId/);
  const capabilities = filledConfig();
  capabilities.shared.capabilities = ['runFullTrust', 'broadFileSystemAccess'];
  assert.throws(() => identity.resolveProfile(capabilities, 'store'), /capabilit/);
  const executable = filledConfig();
  executable.shared.executable = '..\\MouthLife';
  assert.throws(() => identity.resolveProfile(executable, 'store'), /executable/);
  assert.equal(identity.resolveProfile(filledConfig({ publisher: 'CN="MouthLife, Org", O=MouthLife, C=US' }), 'store').store, true);
});

test('the template renders well-formed XML with every placeholder filled', () => {
  for (const profile of [
    identity.resolveProfile(identity.loadIdentityConfig(), 'scratch'),
    identity.resolveProfile(filledConfig(), 'store'),
  ]) {
    const xml = identity.renderManifest(template, profile);
    assert.doesNotMatch(xml, /\{\{|\}\}|REPLACE_WITH_/);
    const root = identity.parseXml(xml);
    assert.equal(root.name, 'Package');
    const id = element(root, 'Identity');
    assert.deepEqual({ ...id.attributes }, {
      Name: profile.name,
      Publisher: profile.publisher,
      Version: profile.version,
      ProcessorArchitecture: 'x64',
    });
    assert.equal(element(root, 'DisplayName').text, profile.displayName);
    assert.equal(element(root, 'PublisherDisplayName').text, profile.publisherDisplayName);
    const application = element(root, 'Application');
    assert.equal(application.attributes.Id, profile.applicationId);
    assert.equal(application.attributes.Executable, `${profile.executable}.exe`);
    assert.equal(application.attributes.EntryPoint, 'Windows.FullTrustApplication');
    assert.equal(element(root, 'uap:VisualElements').attributes.DisplayName, profile.displayName);
    assert.equal(element(root, 'TargetDeviceFamily').attributes.Name, 'Windows.Desktop');
    assert.deepEqual(elements(root, 'rescap:Capability').map((node) => node.attributes.Name), ['runFullTrust']);
    assert.ok(xml.includes(`<!-- Start AUMID ${profile.aumid} -->`));

    const referenced = new Set();
    for (const node of [element(root, 'Logo'), element(root, 'uap:VisualElements'), element(root, 'uap:DefaultTile')]) {
      if (node.text) referenced.add(node.text);
      for (const value of Object.values(node.attributes)) if (/^Assets\\/.test(value)) referenced.add(value);
    }
    assert.deepEqual([...referenced].sort(), TILES.map((tile) => `Assets\\${tile.file}`).sort());
  }
});

test('template placeholders and rendered values are strict', () => {
  const profile = identity.resolveProfile(filledConfig({ displayName: 'Brush & <Floss> "Daily"' }), 'store');
  const xml = identity.renderManifest(template, profile);
  assert.equal(element(identity.parseXml(xml), 'DisplayName').text, 'Brush & <Floss> "Daily"');
  assert.ok(xml.includes('Brush &amp; &lt;Floss&gt; &quot;Daily&quot;'));
  assert.throws(() => identity.renderManifest(template + '<!-- {{UNKNOWN}} -->', profile), /UNKNOWN/);
  for (const placeholder of identity.PLACEHOLDERS) {
    assert.ok(template.includes(`{{${placeholder}}}`), placeholder);
  }
});

test('the scratch and Store profiles never collide', () => {
  const config = filledConfig();
  assert.doesNotThrow(() => identity.assertProfilesDistinct(config));
  const scratch = identity.resolveProfile(config, 'scratch');
  const store = identity.resolveProfile(config, 'store');
  for (const key of ['name', 'publisher', 'packageFamilyName', 'aumid', 'displayName']) {
    assert.notEqual(scratch[key].toLowerCase(), store[key].toLowerCase(), key);
  }
  assert.throws(() => identity.assertProfilesDistinct(filledConfig({ name: scratch.name.toUpperCase() })), /name/);
  assert.throws(() => identity.assertProfilesDistinct(filledConfig({ publisher: scratch.publisher })), /publisher/);
  assert.throws(() => identity.assertProfilesDistinct(filledConfig({ displayName: scratch.displayName })), /displayName/);
  assert.doesNotThrow(() => identity.assertProfilesDistinct(identity.loadIdentityConfig()));
});

test('the XML checker rejects malformed documents', () => {
  for (const bad of [
    '<a>', '<a></b>', '<a b=c/>', '<a b="1" b="2"/>', '<a>&bogus;</a>', '<a/><b/>', '<a><!-- x -- y --></a>',
    '<a b="<"/>', 'text<a/>', '<a>{{X}}</a>&', '<1a/>',
  ]) {
    assert.throws(() => identity.parseXml(bad), Error, bad);
  }
  const root = identity.parseXml('<?xml version="1.0" encoding="utf-8"?>\n<!-- c --><a x="&amp;"><b>t&lt;</b></a>');
  assert.equal(root.attributes.x, '&');
  assert.equal(root.children[0].text, 't<');
});
