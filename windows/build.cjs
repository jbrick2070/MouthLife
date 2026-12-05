const { createHash } = require('node:crypto');
const { createReadStream, existsSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const metadata = require('./package.json');
const web = require('../package.json');
// Shared with the MSIX build: the web build, the source revision (Git or a `git archive` marker) and
// the Electron files electron-builder keeps when it unpacks a supplied archive.
const { buildWeb, listFiles, sourceRevision } = require('./msix/stage.cjs');
const { leftovers, removeElectronLeftovers } = require('./msix/layout.cjs');

const repository = path.dirname(__dirname);
const output = path.join(__dirname, '.build', 'output');
const webBundle = path.join(__dirname, '.build', 'web');
const electronVersion = metadata.build.electronVersion;
const electronArchiveSHA256 = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d';

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function fileDigests(directory) {
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .sort();
  return Promise.all(files.map(async (file) => ({
    path: file.split(path.sep).join('/'),
    sha256: await sha256(path.join(directory, file)),
  })));
}

// The commit being packaged, from Git or from the marker `git archive` writes. An archive cannot show
// local edits, so its workingTreeDirty is null.
function evidenceSource(root = repository) {
  const { revision, workingTreeDirty, from } = sourceRevision(root);
  return { revision, workingTreeDirty, revisionFrom: from };
}

// electron-builder runs afterPack on win-unpacked after it copies extraResources and before it builds
// the NSIS target, so the installer never carries Electron's default app or version file.
function nsisConfig(archive) {
  return {
    electronDist: archive,
    afterPack: async ({ appOutDir }) => {
      const removed = removeElectronLeftovers(appOutDir);
      if (removed.length) console.log(`Removed Electron leftovers: ${removed.join(', ')}`);
    },
  };
}

function assertNoLeftovers(appDir) {
  const leftover = listFiles(appDir).find((file) => leftovers.test(file));
  if (leftover) throw new Error(`The unpacked app has an unexpected installer, service worker or Electron default file ${leftover}.`);
}

async function main() {
  const archiveArgument = process.argv[2];
  if (!archiveArgument || process.argv.length !== 3) {
    throw new Error(`Run npm run package:win -- <electron-v${electronVersion}-win32-x64.zip>`);
  }
  const archive = path.resolve(archiveArgument);
  if (await sha256(archive) !== electronArchiveSHA256) {
    throw new Error('Electron archive SHA-256 differs from the reviewed x64 release.');
  }

  const evidencePath = path.join(output, 'build-evidence.json');
  rmSync(evidencePath, { force: true });

  const source = evidenceSource();
  buildWeb(webBundle);
  const { Arch, build, Platform } = require('electron-builder');
  const artifacts = await build({
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    projectDir: __dirname,
    config: nsisConfig(archive),
    publish: 'never',
  });

  const installer = artifacts.find((file) => file.endsWith('.exe'));
  if (!installer) throw new Error('The Windows installer artifact was missing.');
  const unpacked = path.join(output, 'win-unpacked');
  assertNoLeftovers(unpacked);
  const packedWeb = path.join(unpacked, 'resources', 'mouthlife');
  const sourceFiles = (await fileDigests(webBundle)).filter((file) => file.path !== 'sw.js');
  const packedFiles = await fileDigests(packedWeb);
  if (JSON.stringify(sourceFiles) !== JSON.stringify(packedFiles) ||
      existsSync(path.join(packedWeb, 'sw.js'))) {
    throw new Error('The packaged game files do not match the offline payload.');
  }

  const evidence = {
    ...source,
    installerVersion: metadata.version,
    webVersion: web.version,
    electronVersion,
    electronArchiveSHA256,
    electronBuilderVersion: metadata.devDependencies['electron-builder'],
    nsisToolsetVersion: metadata.build.toolsets.nsis,
    signing: 'unsigned by configuration',
    installer: { name: path.basename(installer), sha256: await sha256(installer) },
    webAssets: packedFiles,
  };
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
  console.log(evidencePath);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { assertNoLeftovers, electronArchiveSHA256, evidenceSource, nsisConfig, sha256 };
