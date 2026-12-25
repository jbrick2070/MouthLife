// Stages every MSIX package input for one identity profile and writes package-inputs.json, a
// content hash manifest. Runs on any build host with Node built-ins. The Windows-side
// build-msix.ps1 then assembles the Electron layout (layout.cjs), packs and signs.
//
//   node windows/msix/stage.cjs --profile scratch|store [--version a.b.c.d] [--web <built dir>]
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const identity = require('./identity.cjs');
const { renderTiles } = require('./tiles.cjs');

const windowsDir = path.dirname(__dirname);
const repository = path.dirname(windowsDir);
const hostFiles = ['main.cjs', 'assets.cjs', 'outbound.json', 'package.json'];
// Pinned in build.cjs as well; the stage tests and layout.cjs check that the two agree.
const electronArchiveSHA256 = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d';

const secretNames = [
  /\.(?:pfx|p12|pvk|snk|spc|pem|key|p8|jks|keystore|mobileprovision|cer|crt|der|csr)$/i,
  /^\.env(?:\..*)?$/i,
  /^\.npmrc$/i,
  /(?:secret|password|passwd|credential|private[-_.]?key)/i,
];
// PEM and PGP private keys. Written so this file never matches itself.
const secretContent = /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/;

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function listFiles(directory) {
  return fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() || entry.isSymbolicLink())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

function findSecretLikeFiles(directory, { content = true } = {}) {
  const found = [];
  for (const file of listFiles(directory)) {
    const full = path.join(directory, file);
    const base = path.posix.basename(file);
    if (secretNames.some((pattern) => pattern.test(base))) {
      found.push(file);
      continue;
    }
    const info = fs.lstatSync(full);
    if (content && info.isFile() && info.size <= 4 * 1024 * 1024 && secretContent.test(fs.readFileSync(full, 'latin1'))) {
      found.push(file);
    }
  }
  return found;
}

function resolveOutputPath(outDir) {
  const resolved = path.resolve(outDir);
  try {
    return fs.realpathSync(resolved);
  } catch (error) {
    if (error.code !== 'ENOENT' || fs.lstatSync(resolved, { throwIfNoEntry: false })) throw error;
    return path.join(resolveOutputPath(path.dirname(resolved)), path.basename(resolved));
  }
}

function containsPath(directory, target) {
  const relative = path.relative(directory, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function assertSafeOutput(outDir, source) {
  const resolved = resolveOutputPath(outDir);
  const protectedDirs = [path.parse(resolved).root, os.homedir(), repository, windowsDir, __dirname,
    path.join(repository, 'public'), path.join(repository, 'src')];
  if (protectedDirs.some((dir) => path.relative(fs.realpathSync(dir), resolved) === '') ||
      containsPath(resolved, fs.realpathSync(repository)) ||
      containsPath(resolved, source) || containsPath(source, resolved)) {
    throw new Error(`Refusing to replace the MSIX output directory ${resolved}.`);
  }
  return resolved;
}

function copyWeb(source, target) {
  for (const file of listFiles(source)) {
    // The packaged host serves local files and skips the browser service worker (see build.cjs).
    if (file === 'sw.js') continue;
    const from = path.join(source, file);
    if (!fs.lstatSync(from).isFile()) throw new Error(`The web payload has a link at ${file}.`);
    const to = path.join(target, ...file.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

// Builds the web payload into outDir (a new temporary folder by default). build.cjs uses it for the
// NSIS installer too.
// `version` is the package's, so Settings names the version the Store shows.
function buildWeb(outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mouthlife-msix-web-')), version = undefined) {
  const options = { cwd: repository, stdio: 'inherit' };
  if (version) options.env = { ...process.env, MOUTHLIFE_APP_VERSION: version.split('.').slice(0, 3).join('.') };
  if (process.env.npm_execpath) {
    execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build', '--', '--outDir', outDir, '--emptyOutDir'], options);
  } else {
    // The root "build" script, without a shell, so paths with spaces stay intact.
    execFileSync(process.execPath, [path.join(repository, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit'], options);
    execFileSync(process.execPath, [path.join(repository, 'node_modules', 'vite', 'bin', 'vite.js'), 'build',
      '--outDir', outDir, '--emptyOutDir'], options);
  }
  return outDir;
}

// `git archive` expands this placeholder through export-subst in .gitattributes, so a source archive
// copied to the Windows build machine still names its commit. A checkout keeps the placeholder.
const archiveRevisionFile = '.git-archive-revision';

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function sourceRevision(root = repository) {
  let archived = '';
  try {
    archived = fs.readFileSync(path.join(root, archiveRevisionFile), 'utf8').trim();
  } catch {
    // Older trees have no marker.
  }
  // An archive cannot show local edits, so its working-tree state is unknown rather than clean.
  if (/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(archived)) return { revision: archived, workingTreeDirty: null, from: 'git-archive' };
  try {
    return { revision: git(root, 'rev-parse', 'HEAD'), workingTreeDirty: Boolean(git(root, 'status', '--porcelain')), from: 'git' };
  } catch {
    return { revision: 'unknown', workingTreeDirty: true, from: 'unknown' };
  }
}

// The repository's Windows packaging sources: Git's tracked files, or in a source archive every file
// under windows/ except installed packages and build output.
function packagingFiles(root = repository) {
  try {
    const tracked = git(root, 'ls-files', '--', 'windows').split('\n').filter(Boolean);
    if (tracked.length) return tracked;
  } catch {
    // Not a Git checkout.
  }
  return listFiles(path.join(root, 'windows'))
    .filter((file) => !/(?:^|\/)(?:node_modules|\.build)\//.test(file))
    .map((file) => `windows/${file}`);
}

// What only a test web build carries; keep in step with scripts/android-check-bundle.mjs.
const testBuildMarkers = ['data-share-test-diary', '__MOUTHLIFE_DEBUG__'];
function findTestBuildMarkers(webDir) {
  const scripts = listFiles(webDir).filter((file) => file.endsWith('.js'))
    .map((file) => fs.readFileSync(path.join(webDir, ...file.split('/')), 'utf8'));
  return testBuildMarkers.filter((marker) => scripts.some((text) => text.includes(marker)));
}

// The Store package must come from committed source. `dirty` is null for a `git archive` copy, which
// cannot hold local edits of its own checkout and is the documented route. An external --web folder has
// no `builtFrom`: nothing says which revision it holds.
function assertStoreSource(profile, builtFrom) {
  if (!profile.store) return;
  if (!builtFrom || builtFrom.revision === 'unknown') {
    throw new Error('Refusing to stage a web build of unknown revision for the Store. Run without --web.');
  }
  if (builtFrom.workingTreeDirty === true) {
    throw new Error('Refusing to stage uncommitted changes for the Store. Commit or remove them (untracked files count).');
  }
}

// Use the ordered file manifest, after excluding the service worker, so identity and host
// changes leave the web digest alone. Path, size and content are all part of the digest.
function webPayloadSHA256(files) {
  return sha256(JSON.stringify(files.filter((file) => file.path.startsWith('resources/mouthlife/'))));
}

function writeStage(work, webDir, profile, manifest, tiles, builtFrom) {
  const stage = path.join(work, 'stage');
  fs.mkdirSync(path.join(stage, 'Assets'), { recursive: true });
  fs.writeFileSync(path.join(stage, 'AppxManifest.xml'), manifest);
  for (const tile of tiles) fs.writeFileSync(path.join(stage, 'Assets', tile.file), tile.data);
  copyWeb(webDir, path.join(stage, 'resources', 'mouthlife'));
  fs.mkdirSync(path.join(stage, 'host'));
  for (const file of hostFiles) fs.copyFileSync(path.join(windowsDir, file), path.join(stage, 'host', file));
  fs.writeFileSync(path.join(stage, 'host', 'extra-metadata.json'), JSON.stringify(profile.extraMetadata, null, 2) + '\n');
  fs.mkdirSync(path.join(stage, 'helper'));
  fs.copyFileSync(path.join(__dirname, 'package-family.c'), path.join(stage, 'helper', 'package-family.c'));

  const staged = findSecretLikeFiles(stage);
  if (staged.length) throw new Error(`Refusing to stage secret-looking files: ${staged.join(', ')}`);

  const files = listFiles(stage).map((file) => {
    const data = fs.readFileSync(path.join(stage, ...file.split('/')));
    return { path: file, size: data.length, sha256: sha256(data) };
  });
  const metadata = JSON.parse(fs.readFileSync(path.join(windowsDir, 'package.json'), 'utf8'));
  const packagingSource = sourceRevision();
  if (builtFrom && (builtFrom.revision !== packagingSource.revision || builtFrom.from !== packagingSource.from)) {
    throw new Error('The source revision changed during the web build. Stage the package again.');
  }
  // The host files were copied just now, so look again for edits made since the first check.
  if (builtFrom?.workingTreeDirty === false) assertStoreSource(profile, packagingSource);
  const inputs = {
    schema: 1,
    identity: {
      profile: profile.profile,
      store: profile.store,
      name: profile.name,
      publisher: profile.publisher,
      publisherDisplayName: profile.publisherDisplayName,
      displayName: profile.displayName,
      version: profile.version,
      applicationId: profile.applicationId,
      executable: `${profile.executable}.exe`,
      packageFamilyName: profile.packageFamilyName,
      aumid: profile.aumid,
    },
    // An arbitrary --web directory may predate this checkout. Its contents are verifiable
    // by hash, but the packager cannot attest to their source revision.
    source: builtFrom ?? { revision: 'unknown', workingTreeDirty: null, from: 'external-web' },
    packagingSource,
    webSHA256: webPayloadSHA256(files),
    electron: { version: metadata.build.electronVersion, archiveSHA256: electronArchiveSHA256 },
    files,
    inputsSHA256: sha256(JSON.stringify(files)),
  };
  fs.writeFileSync(path.join(work, 'package-inputs.json'), JSON.stringify(inputs, null, 2) + '\n');
  return inputs;
}

// A caller supplying its own webDir gets the same provenance as the CLI's --web option. `builtFrom` is
// only for a caller that built that folder itself, as main() does; it must match this checkout.
function stageCandidate(options, builtFrom) {
  return stageInputs(options, builtFrom);
}

function stageInputs({ profileName, version, webDir, outDir, config = identity.loadIdentityConfig() }, builtFrom) {
  identity.assertProfilesDistinct(config);
  const profile = identity.resolveProfile(config, profileName, { version });
  if (!webDir) throw new Error('A built web payload directory is required.');
  const source = fs.realpathSync(webDir);
  if (!fs.lstatSync(path.join(source, 'index.html'), { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`${source} is not a built web payload.`);
  }
  const output = assertSafeOutput(outDir ?? path.join(windowsDir, '.build', 'msix', profileName), source);
  const template = fs.readFileSync(path.join(__dirname, 'AppxManifest.template.xml'), 'utf8');
  const manifest = identity.renderManifest(template, profile);
  const tiles = renderTiles(fs.readFileSync(path.join(repository, 'public', 'icon-512.png')));
  const webSecrets = findSecretLikeFiles(source);
  if (webSecrets.length) throw new Error(`Refusing to stage secret-looking files: ${webSecrets.join(', ')}`);
  const testBuild = profile.store ? findTestBuildMarkers(source) : [];
  if (testBuild.length) throw new Error(`Refusing to stage a test web build for the Store: ${testBuild.join(', ')}`);
  assertStoreSource(profile, builtFrom);

  fs.mkdirSync(output, { recursive: true });
  const work = path.join(output, '.msix-staging');
  fs.mkdirSync(work);
  const stage = path.join(output, 'stage');
  const receipt = path.join(output, 'package-inputs.json');
  const previous = path.join(work, 'previous-stage');
  let preservePrevious = false;
  try {
    const hasPrevious = fs.readdirSync(output).some((name) => name !== path.basename(work));
    if (hasPrevious) {
      const receiptFile = fs.lstatSync(receipt, { throwIfNoEntry: false });
      const owner = receiptFile?.isFile() ? JSON.parse(fs.readFileSync(receipt, 'utf8')) : null;
      if (owner?.schema !== 1 || !['scratch', 'store'].includes(owner.identity?.profile) || !Array.isArray(owner.files) ||
          !fs.lstatSync(stage, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(`Refusing to replace unrecognized MSIX output at ${output}.`);
      }
    }
    const inputs = writeStage(work, source, profile, manifest, tiles, builtFrom);
    if (hasPrevious) {
      fs.renameSync(stage, previous);
      preservePrevious = true;
    }
    let installed = false;
    try {
      fs.renameSync(path.join(work, 'stage'), stage);
      installed = true;
      fs.renameSync(path.join(work, 'package-inputs.json'), receipt);
      preservePrevious = false;
    } catch (error) {
      if (installed) fs.renameSync(stage, path.join(work, 'stage'));
      if (hasPrevious) fs.renameSync(previous, stage);
      preservePrevious = false;
      throw error;
    }
    return inputs;
  } finally {
    // Keep the previous stage available if a filesystem error interrupted rollback.
    if (!preservePrevious) fs.rmSync(work, { recursive: true, force: true });
  }
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    const key = { '--profile': 'profileName', '--version': 'version', '--web': 'webDir', '--out': 'outDir' }[flag];
    if (!key || value === undefined || Object.hasOwn(options, key)) {
      throw new Error('Run node windows/msix/stage.cjs --profile scratch|store [--version a.b.c.d] [--web <built dir>] [--out <dir>]');
    }
    options[key] = value;
  }
  if (!options.profileName) throw new Error('--profile is required.');
  return options;
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  // Check the identity before spending time on the web build.
  const config = identity.loadIdentityConfig();
  identity.assertProfilesDistinct(config);
  const profile = identity.resolveProfile(config, options.profileName, { version: options.version });
  const { version } = profile;
  let builtWeb;
  try {
    const builtFrom = options.webDir ? undefined : sourceRevision();
    assertStoreSource(profile, builtFrom);
    if (builtFrom) builtWeb = options.webDir = buildWeb(undefined, version);
    const inputs = stageInputs(options, builtFrom);
    if (!builtFrom) console.log(`External web payload, source revision unverified, SHA-256 ${inputs.webSHA256}`);
    const output = path.resolve(options.outDir ?? path.join(windowsDir, '.build', 'msix', options.profileName));
    console.log(`${inputs.identity.packageFamilyName} ${inputs.identity.version} inputs ${inputs.inputsSHA256}`);
    console.log(path.join(output, 'package-inputs.json'));
  } finally {
    if (builtWeb) fs.rmSync(builtWeb, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { buildWeb, electronArchiveSHA256, findSecretLikeFiles, listFiles, packagingFiles, sha256, sourceRevision, stageCandidate, webPayloadSHA256 };
