// Windows-side step: assemble the MSIX layout from staged inputs and verify it file by file.
// Needs Windows, `npm ci --prefix windows`, the pinned Electron archive and a compiled helper.
// build-msix.ps1 runs it between stage.cjs and MakeAppx.
//
//   node windows/msix/layout.cjs --profile scratch|store --electron-zip <zip> --helper <package-family.exe>
const fs = require('node:fs');
const path = require('node:path');
const identity = require('./identity.cjs');
const { electronArchiveSHA256, findSecretLikeFiles, listFiles, sha256, webPayloadSHA256 } = require('./stage.cjs');

const windowsDir = path.dirname(__dirname);
const webPrefix = 'resources/mouthlife/';
// NSIS and service worker files, plus Electron's default app and version marker. electron-builder
// deletes those two only for archives it downloads itself, not for the pinned electronDist zip.
const electronLeftovers = ['resources/default_app.asar', 'version'];
const leftovers = /(?:^|\/)(?:Uninstall [^/]*\.exe|elevate\.exe|sw\.js)$|^(?:resources\/default_app\.asar|version)$/i;

function removeElectronLeftovers(layoutDir) {
  const removed = electronLeftovers.filter((file) => fs.existsSync(path.join(layoutDir, ...file.split('/'))));
  for (const file of removed) fs.rmSync(path.join(layoutDir, ...file.split('/')));
  return removed;
}

function digestTree(directory) {
  return listFiles(directory).map((file) => {
    const data = fs.readFileSync(path.join(directory, ...file.split('/')));
    return { path: file, size: data.length, sha256: sha256(data) };
  });
}

function verifyLayout({ layoutDir, stageDir, inputs, readAsar, helperSHA256 }) {
  const fail = (message) => { throw new Error(`MSIX layout check failed: ${message}`); };

  // The staged inputs must still match their hash manifest.
  const staged = digestTree(stageDir);
  if (JSON.stringify(staged) !== JSON.stringify(inputs.files) || sha256(JSON.stringify(staged)) !== inputs.inputsSHA256) {
    fail('the staged inputs changed after package-inputs.json was written');
  }
  if (inputs.webSHA256 !== undefined && inputs.webSHA256 !== webPayloadSHA256(staged)) {
    fail('the staged web payload differs from its webSHA256');
  }
  const stagedByPath = new Map(staged.map((file) => [file.path, file]));

  const files = digestTree(layoutDir);
  const byPath = new Map(files.map((file) => [file.path, file]));
  // Electron's own binaries embed PEM parsing strings, so the layout check is by file name. The
  // staged inputs were already checked by name and content.
  const secrets = findSecretLikeFiles(layoutDir, { content: false });
  if (secrets.length) fail(`secret-looking files: ${secrets.join(', ')}`);
  const leftover = files.find((file) => leftovers.test(file.path));
  if (leftover) fail(`unexpected installer, service worker or Electron default file ${leftover.path}`);

  const same = (layoutPath, stagePath = layoutPath) => {
    const actual = byPath.get(layoutPath);
    const expected = stagedByPath.get(stagePath);
    if (!actual || !expected || actual.sha256 !== expected.sha256) fail(`${layoutPath} differs from the staged input`);
  };
  same('AppxManifest.xml');
  for (const file of staged) if (file.path.startsWith('Assets/')) same(file.path);

  const stagedWeb = staged.filter((file) => file.path.startsWith(webPrefix)).map((file) => file.path);
  const layoutWeb = files.filter((file) => file.path.startsWith(webPrefix)).map((file) => file.path);
  if (JSON.stringify(stagedWeb) !== JSON.stringify(layoutWeb)) fail('the packaged game files differ from the staged payload');
  for (const file of stagedWeb) same(file);

  const manifest = identity.parseXml(fs.readFileSync(path.join(layoutDir, 'AppxManifest.xml'), 'utf8'));
  const find = (name) => {
    const stack = [manifest];
    while (stack.length) {
      const node = stack.shift();
      if (node.name === name) return node;
      stack.push(...node.children);
    }
    return fail(`AppxManifest has no ${name}`);
  };
  const id = find('Identity').attributes;
  const application = find('Application').attributes;
  if (id.Name !== inputs.identity.name || id.Publisher !== inputs.identity.publisher ||
      id.Version !== inputs.identity.version || application.Id !== inputs.identity.applicationId ||
      application.Executable !== inputs.identity.executable ||
      identity.packageFamilyName(id.Name, id.Publisher) !== inputs.identity.packageFamilyName) {
    fail('AppxManifest identity differs from package-inputs.json');
  }
  if (!byPath.has(inputs.identity.executable)) fail(`missing host executable ${inputs.identity.executable}`);
  if (!byPath.has('resources/app.asar')) fail('missing resources/app.asar');
  const helper = byPath.get('resources/package-family.exe');
  if (!helper || helper.sha256 !== helperSHA256) fail('resources/package-family.exe differs from the compiled helper');

  // The packaged host must be the staged host, with the profile's family injected.
  for (const file of ['main.cjs', 'assets.cjs', 'outbound.json']) {
    const packed = readAsar(file);
    if (!packed || sha256(packed) !== stagedByPath.get(`host/${file}`)?.sha256) fail(`app.asar ${file} differs from the staged host`);
  }
  let packedMetadata;
  try {
    packedMetadata = JSON.parse(readAsar('package.json').toString('utf8'));
  } catch {
    fail('app.asar package.json is unreadable');
  }
  const extraMetadata = JSON.parse(fs.readFileSync(path.join(stageDir, 'host', 'extra-metadata.json'), 'utf8'));
  for (const [key, value] of Object.entries(extraMetadata)) {
    if (packedMetadata[key] !== value) fail(`app.asar package.json ${key} is not ${value}`);
  }
  if (extraMetadata.msixPackageFamilyName !== inputs.identity.packageFamilyName) fail('extra metadata family differs');

  return {
    schema: 1,
    identity: inputs.identity,
    source: inputs.source,
    packagingSource: inputs.packagingSource,
    webSHA256: inputs.webSHA256,
    electron: inputs.electron,
    inputsSHA256: inputs.inputsSHA256,
    helperSHA256,
    files,
    layoutSHA256: sha256(JSON.stringify(files)),
  };
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    const key = { '--profile': 'profile', '--electron-zip': 'electronZip', '--helper': 'helper', '--out': 'outDir' }[flag];
    if (!key || value === undefined || Object.hasOwn(options, key)) {
      throw new Error('Run node windows/msix/layout.cjs --profile scratch|store --electron-zip <zip> --helper <exe> [--out <dir>]');
    }
    options[key] = value;
  }
  if (!options.profile || !options.electronZip || !options.helper) throw new Error('--profile, --electron-zip and --helper are required.');
  return options;
}

async function main() {
  if (process.platform !== 'win32') throw new Error('Assemble the MSIX layout on Windows.');
  const options = parseArguments(process.argv.slice(2));
  const { extractFile } = require('@electron/asar');
  const { Arch, build, Platform } = require('electron-builder');
  const builder = require('../build.cjs');

  const outDir = path.resolve(options.outDir ?? path.join(windowsDir, '.build', 'msix', options.profile));
  const stageDir = path.join(outDir, 'stage');
  const inputs = JSON.parse(fs.readFileSync(path.join(outDir, 'package-inputs.json'), 'utf8'));
  if (inputs.identity.profile !== options.profile) throw new Error('package-inputs.json was staged for another profile.');
  const archive = path.resolve(options.electronZip);
  const archiveSHA256 = await builder.sha256(archive);
  if (archiveSHA256 !== builder.electronArchiveSHA256 || archiveSHA256 !== electronArchiveSHA256 ||
      archiveSHA256 !== inputs.electron.archiveSHA256) {
    throw new Error('Electron archive SHA-256 differs from the reviewed x64 release.');
  }
  const helperPath = path.resolve(options.helper);
  const helperSHA256 = sha256(fs.readFileSync(helperPath));

  // electron-builder's extraResources entry packs windows/.build/web as resources/mouthlife.
  const webBundle = path.join(windowsDir, '.build', 'web');
  fs.rmSync(webBundle, { recursive: true, force: true });
  fs.cpSync(path.join(stageDir, 'resources', 'mouthlife'), webBundle, { recursive: true });
  const extraMetadata = JSON.parse(fs.readFileSync(path.join(stageDir, 'host', 'extra-metadata.json'), 'utf8'));
  const electronOut = path.join(outDir, 'electron');
  fs.rmSync(electronOut, { recursive: true, force: true });
  await build({
    targets: Platform.WINDOWS.createTarget('dir', Arch.x64),
    projectDir: windowsDir,
    config: {
      electronDist: archive,
      productName: extraMetadata.productName,
      executableName: path.parse(inputs.identity.executable).name,
      extraMetadata,
      directories: { output: electronOut },
    },
    publish: 'never',
  });

  const layoutDir = path.join(outDir, 'layout');
  fs.rmSync(layoutDir, { recursive: true, force: true });
  fs.cpSync(path.join(electronOut, 'win-unpacked'), layoutDir, { recursive: true });
  const removed = removeElectronLeftovers(layoutDir);
  if (removed.length) console.log(`Removed Electron leftovers: ${removed.join(', ')}`);
  fs.copyFileSync(helperPath, path.join(layoutDir, 'resources', 'package-family.exe'));
  fs.copyFileSync(path.join(stageDir, 'AppxManifest.xml'), path.join(layoutDir, 'AppxManifest.xml'));
  fs.cpSync(path.join(stageDir, 'Assets'), path.join(layoutDir, 'Assets'), { recursive: true });

  const asar = path.join(layoutDir, 'resources', 'app.asar');
  const report = verifyLayout({
    layoutDir, stageDir, inputs, helperSHA256,
    readAsar: (file) => {
      try {
        return extractFile(asar, file);
      } catch {
        return null;
      }
    },
  });
  fs.writeFileSync(path.join(outDir, 'layout-manifest.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`${inputs.identity.packageFamilyName} layout ${report.layoutSHA256}`);
  console.log(layoutDir);
}

// Exported before main() runs: main() requires build.cjs, which requires this module back.
module.exports = { leftovers, removeElectronLeftovers, verifyLayout };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
