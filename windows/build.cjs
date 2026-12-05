const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createReadStream, existsSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { Arch, build, Platform } = require('electron-builder');
const metadata = require('./package.json');
const web = require('../package.json');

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

  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim();
  const revision = git('rev-parse', 'HEAD');
  const workingTreeDirty = Boolean(git('status', '--porcelain'));
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build', '--',
    '--outDir', webBundle, '--emptyOutDir'], { cwd: repository, stdio: 'inherit' });
  const artifacts = await build({
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    projectDir: __dirname,
    config: { electronDist: archive },
    publish: 'never',
  });

  const installer = artifacts.find((file) => file.endsWith('.exe'));
  if (!installer) throw new Error('The Windows installer artifact was missing.');
  const packedWeb = path.join(output, 'win-unpacked', 'resources', 'mouthlife');
  const sourceFiles = (await fileDigests(webBundle)).filter((file) => file.path !== 'sw.js');
  const packedFiles = await fileDigests(packedWeb);
  if (JSON.stringify(sourceFiles) !== JSON.stringify(packedFiles) ||
      existsSync(path.join(packedWeb, 'sw.js'))) {
    throw new Error('The packaged game files do not match the offline payload.');
  }

  const evidence = {
    revision,
    workingTreeDirty,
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

module.exports = { electronArchiveSHA256, sha256 };
