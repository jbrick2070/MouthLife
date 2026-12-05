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

// electron-builder 26.18 runs the nsis 1.2.1 toolset on Windows through its makensis.cmd entry point.
// cmd.exe breaks the quoted -X arguments, and makensis stops with "unterminated string parsing line at
// <command line>:36". When ELECTRON_BUILDER_NSIS_DIR names a folder with Bin\makensis.exe,
// electron-builder runs that executable directly with NSISDIR set to the folder. The toolset's
// windows folder has that layout. app-builder-lib is electron-builder's own pinned dependency, and
// getMakeNsisPath is its cache lookup, which downloads and checks the toolset on first use.
const nsisDirVariable = 'ELECTRON_BUILDER_NSIS_DIR';

function loadMakeNsisPath() {
  const builderDir = path.dirname(require.resolve('electron-builder/package.json'));
  const toolsets = require(require.resolve('app-builder-lib/out/toolsets/windows.js', { paths: [builderDir] }));
  if (typeof toolsets.getMakeNsisPath !== 'function') {
    throw new Error('electron-builder no longer exports getMakeNsisPath; review the NSIS toolset lookup in build.cjs.');
  }
  return toolsets.getMakeNsisPath;
}

// Returns the toolset's windows folder on a Windows host when ELECTRON_BUILDER_NSIS_DIR is unset,
// otherwise null.
async function resolveNsisDir({ platform = process.platform, env = process.env, toolset = metadata.build.toolsets.nsis,
  getMakeNsisPath } = {}) {
  if (platform !== 'win32' || (env[nsisDirVariable] ?? '').trim() !== '') return null;
  let entry;
  try {
    ({ path: entry } = await (getMakeNsisPath ?? loadMakeNsisPath())(toolset));
  } catch (error) {
    throw new Error(`electron-builder could not provide the nsis ${toolset} toolset: ${error.message}`, { cause: error });
  }
  if (typeof entry !== 'string' || path.basename(entry).toLowerCase() !== 'makensis.cmd') {
    throw new Error(`electron-builder resolved the nsis ${toolset} toolset to ${entry} instead of its makensis.cmd entry point; ` +
      'review the NSIS toolset lookup in build.cjs.');
  }
  const dir = path.join(path.dirname(entry), 'windows');
  const makensis = path.join(dir, 'Bin', 'makensis.exe');
  if (!existsSync(makensis)) {
    throw new Error(`The nsis ${toolset} toolset has no ${makensis}. Delete ${path.dirname(entry)} so electron-builder ` +
      `downloads it again, or set ${nsisDirVariable} to a folder that has Bin\\makensis.exe.`);
  }
  return dir;
}

// Builds the NSIS target. On Windows ELECTRON_BUILDER_NSIS_DIR is set only while electron-builder runs.
async function buildInstaller(archive, { platform = process.platform, env = process.env, getMakeNsisPath,
  builder = require('electron-builder') } = {}) {
  const nsisDir = await resolveNsisDir({ platform, env, getMakeNsisPath });
  const had = Object.hasOwn(env, nsisDirVariable);
  const previous = env[nsisDirVariable];
  if (nsisDir) {
    env[nsisDirVariable] = nsisDir;
    console.log(`${nsisDirVariable}=${nsisDir} for this build, so electron-builder runs ${path.join(nsisDir, 'Bin', 'makensis.exe')}`);
  }
  try {
    const { Arch, build, Platform } = builder;
    return await build({
      targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
      projectDir: __dirname,
      config: nsisConfig(archive),
      publish: 'never',
    });
  } finally {
    if (nsisDir) {
      if (had) env[nsisDirVariable] = previous;
      else delete env[nsisDirVariable];
    }
  }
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
  const artifacts = await buildInstaller(archive);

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

module.exports = {
  assertNoLeftovers, buildInstaller, electronArchiveSHA256, evidenceSource, loadMakeNsisPath, nsisConfig, resolveNsisDir, sha256,
};
