#!/usr/bin/env node
/**
 * Checks a built Android App Bundle before it is signed or uploaded. Read-only: it unzips what it
 * needs into a temporary folder and deletes it.
 *
 *   npm run android:check-bundle -- <bundle.aab> --min-version-code N   a production bundle
 *   npm run android:check-bundle -- <bundle.aab> --test [--min-version-code N]   a closed-test bundle
 *
 * N is the highest phone versionCode Play has already seen (production, tests and drafts alike); the
 * bundle's code must be above it. It is required for a production check, so nobody uploads a code
 * Play will reject or skips the question. The Wear OS bundle has its own band of codes,
 * 1000000 + n (docs/wearos-plan.md §4), checked by android-check-wear-bundle.mjs: N is never a
 * watch code (exit 2), and a phone bundle whose code is in that band fails.
 *
 * Fails if:
 *   - base/assets/public differs from dist/ (Capacitor's cordova.js and cordova_plugins.js, and
 *     dotfiles such as .DS_Store, aside);
 *   - a production bundle carries the test diary or the debug hook, or a --test bundle lacks them;
 *   - the embedded revision is neither HEAD nor a commit of this repository whose web inputs are
 *     unchanged up to HEAD (the same rule as android/app/web-assets-guard.gradle);
 *   - a bundle file that vite copies verbatim (from public/, or the native Music folder as music/)
 *     is not committed, byte for byte, at that revision, so an untracked file cannot ship even if
 *     it was deleted after the build;
 *   - a web input has uncommitted changes or untracked files (also as the Gradle guard; Git skips
 *     what .gitignore names, such as .DS_Store);
 *   - the package is not org.mouthlife.plaque, versionCode is in the watch band (1000000 and up),
 *     or versionCode is not above --min-version-code.
 * Needs `unzip` and `zip`, and aapt2 from the Android SDK's build-tools ($ANDROID_HOME, or
 * ~/Library/Android/sdk) for the manifest. Exit 0: pass; 1: a check failed; 2: bad arguments.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const USAGE = 'usage: android-check-bundle.mjs <bundle.aab> (--min-version-code N | --test [--min-version-code N])';
const args = process.argv.slice(2);
const aab = args.find((a) => a.endsWith('.aab'));
const wantTest = args.includes('--test');
const minIdx = args.indexOf('--min-version-code');
const minArg = minIdx >= 0 ? args[minIdx + 1] : undefined;
const minCode = minArg !== undefined && /^\d+$/.test(minArg) ? Number(minArg) : null;
const distDir = process.env.MOUTHLIFE_DIST ?? join(ROOT, 'dist');
const MARKERS = ['data-share-test-diary', '__MOUTHLIFE_DEBUG__'];
// The Wear OS bundle's codes start here (docs/wearos-plan.md §4); the phone stays below.
const WEAR_BAND_FLOOR = 1000000;
const IGNORE = new Set(['cordova.js', 'cordova_plugins.js']);
// Everything that goes into the web build; keep in step with web-assets-guard.gradle.
const WEB_INPUTS = ['src', 'public', 'index.html', 'vite.config.ts', 'package.json', 'package-lock.json',
  'tsconfig.json', 'capacitor.config.ts', 'native-apple/MouthLifeApp/Music'];

const usage = (why) => { console.error(`${why}\n${USAGE}`); process.exit(2); };
if (!aab || !existsSync(aab)) usage('No .aab given, or it does not exist.');
if (minIdx >= 0 && minCode === null) usage('--min-version-code needs a whole number.');
if (!wantTest && minCode === null) {
  usage('A production check needs --min-version-code N: the highest phone versionCode Play has already seen.');
}
if (minCode !== null && minCode >= WEAR_BAND_FLOOR) {
  usage(`--min-version-code ${minCode} is a watch code (${WEAR_BAND_FLOOR} and up). N is the highest phone versionCode ` +
    'Play has already seen; check the Wear OS bundle with android:check-wear-bundle.');
}

// git status can list a whole untracked tree; past this, spawnSync stops with ENOBUFS.
const GIT_MAX_BUFFER = 64 * 1024 * 1024;
const git = (...a) => spawnSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
// Relative path -> SHA-256, leaving out anything under a name that starts with a dot.
const tree = (root) => new Map(walk(root)
  .map((f) => [relative(root, f), f])
  .filter(([rel]) => !rel.split(sep).some((part) => part.startsWith('.')))
  .map(([rel, f]) => [rel.split(sep).join('/'), createHash('sha256').update(readFileSync(f)).digest('hex')]));

const failures = [];
const work = mkdtempSync(join(tmpdir(), 'mouthlife-aab-'));
let summary = '';
try {
  const unzip = spawnSync('unzip', ['-q', aab, 'base/assets/public/*', 'base/manifest/AndroidManifest.xml', 'base/resources.pb', '-d', work], { encoding: 'utf8' });
  const pub = join(work, 'base', 'assets', 'public');
  if (unzip.status !== 0 || !existsSync(pub)) throw new Error(`could not read base/assets/public from ${aab}: ${unzip.stderr.trim()}`);

  const inBundle = tree(pub);
  for (const k of IGNORE) inBundle.delete(k);
  const inDist = tree(distDir);
  const keys = new Set([...inBundle.keys(), ...inDist.keys()]);
  const differ = [...keys].filter((k) => inBundle.get(k) !== inDist.get(k));
  if (differ.length) failures.push(`bundle web files differ from dist/ (${differ.length}): ${differ.slice(0, 5).join(', ')}`);

  const js = [...inBundle.keys()].filter((k) => /\.(js|html)$/.test(k)).map((k) => readFileSync(join(pub, k), 'utf8'));
  const found = MARKERS.filter((m) => js.some((t) => t.includes(m)));
  if (!wantTest && found.length) failures.push(`production bundle carries ${found.join(', ')} (a test web build)`);
  if (wantTest && found.length !== MARKERS.length) failures.push('--test bundle lacks the test diary or the debug hook');

  const headRun = git('rev-parse', '--short=12', 'HEAD');
  const head = headRun.status === 0 ? headRun.stdout.trim() : '';
  if (!/^[0-9a-f]{12}$/.test(head)) throw new Error('could not read the Git revision; run this in the MouthLife checkout');
  // vite.config.ts embeds `git rev-parse --short=12 HEAD` as a quoted string.
  const revs = [...new Set(js.flatMap((t) => [...t.matchAll(/"([0-9a-f]{12})"/g)].map((m) => m[1])))];
  // The commit that names the bundle's web source: HEAD, or an older one with the same web inputs.
  let source = revs.includes(head) ? head : null;
  if (!source) {
    const commits = revs.filter((r) => git('cat-file', '-e', `${r}^{commit}`).status === 0);
    if (!commits.length) {
      failures.push(`bundle embeds ${revs.join(', ') || 'no revision'}, none a commit of this repository; HEAD is ${head}`);
    } else {
      source = commits.find((r) => git('diff', '--quiet', r, 'HEAD', '--', ...WEB_INPUTS).status === 0) ?? null;
      if (!source) failures.push(`bundle embeds ${commits.join(', ')}, and the web sources changed between it and HEAD ${head}`);
    }
  }

  // vite copies public/ to the top of the build and the native Music folder to music/, unchanged;
  // only index.html and assets/ are its own output. Every other bundle file must be in Git at source.
  // Gap: a file put in public/assets/ also lands in assets/, so this rule cannot see it; the git
  // status rule below still fails while that file is in the checkout.
  if (source) {
    const copied = [['music/', 'native-apple/MouthLifeApp/Music/'], ['', 'public/']];
    const listed = git('ls-tree', '-r', '-z', source, '--', 'public', 'native-apple/MouthLifeApp/Music');
    if (listed.status !== 0) throw new Error(`could not list the web files at ${source}: ${listed.stderr.trim()}`);
    // "<mode> blob <sha>\t<path>" -> path: sha
    const blobs = new Map(listed.stdout.split('\0').filter(Boolean).map((l) => {
      const tab = l.indexOf('\t');
      return [l.slice(tab + 1), l.slice(0, tab).split(' ')[2]];
    }));
    const untraced = [];
    for (const rel of inBundle.keys()) {
      if (rel === 'index.html' || rel.startsWith('assets/')) continue;
      const [prefix, dir] = copied.find(([p]) => rel.startsWith(p));
      const repoPath = dir + rel.slice(prefix.length);
      const blob = blobs.get(repoPath);
      if (!blob) untraced.push(`${rel} (no ${repoPath})`);
      else if (git('hash-object', `--path=${repoPath}`, join(pub, rel)).stdout.trim() !== blob) untraced.push(`${rel} (differs from ${repoPath})`);
    }
    if (untraced.length) {
      failures.push(`bundle web files not committed at ${source} (${untraced.length}): ${untraced.slice(0, 5).join(', ')}`);
    }
  }

  // `all` names each untracked file rather than only its new folder; .gitignore'd files stay out.
  const dirty = git('status', '--porcelain', '--untracked-files=all', '--', ...WEB_INPUTS);
  if (dirty.error?.code === 'ENOBUFS') {
    throw new Error(`git status listed more than ${GIT_MAX_BUFFER / 1024 / 1024} MB of uncommitted or untracked ` +
      `web files; look for a large folder copied into public/, src/ or the Music folder (git status -- ${WEB_INPUTS.join(' ')})`);
  }
  if (dirty.error || dirty.status !== 0) throw new Error(`git status failed: ${dirty.error?.message ?? dirty.stderr.trim()}`);
  const changes = dirty.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  if (changes.length) {
    failures.push(`web sources have uncommitted changes or untracked files (?? = untracked), so the bundle ` +
      `cannot be traced to a commit; commit, stash or delete them and rebuild (${changes.length}): ${changes.slice(0, 10).join('; ')}`);
  }

  let code = null;
  let name = null;
  const btDir = join(process.env.ANDROID_HOME ?? join(homedir(), 'Library', 'Android', 'sdk'), 'build-tools');
  // Newest build-tools first, compared number by number ("36.0.0" above "9.0.0").
  const versionKey = (v) => v.split(/[.-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  const newer = (a, b) => {
    const [x, y] = [versionKey(a), versionKey(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (y[i] ?? -1) - (x[i] ?? -1);
      if (d) return d;
    }
    return 0;
  };
  const bt = existsSync(btDir) ? readdirSync(btDir).sort(newer).find((v) => existsSync(join(btDir, v, 'aapt2'))) : null;
  if (bt) {
    const apk = join(work, 'proto.apk');
    copyFileSync(join(work, 'base', 'manifest', 'AndroidManifest.xml'), join(work, 'AndroidManifest.xml'));
    copyFileSync(join(work, 'base', 'resources.pb'), join(work, 'resources.pb'));
    execFileSync('zip', ['-q', apk, 'AndroidManifest.xml', 'resources.pb'], { cwd: work });
    const badging = execFileSync(join(btDir, bt, 'aapt2'), ['dump', 'badging', apk], { encoding: 'utf8' });
    code = Number(/versionCode='(\d+)'/.exec(badging)?.[1] ?? NaN);
    name = /versionName='([^']*)'/.exec(badging)?.[1] ?? null;
    const pkg = /package: name='([^']+)'/.exec(badging)?.[1];
    if (pkg !== 'org.mouthlife.plaque') failures.push(`package is ${pkg}, not org.mouthlife.plaque`);
    if (code >= WEAR_BAND_FLOOR) {
      failures.push(`versionCode ${code} is in the watch band (${WEAR_BAND_FLOOR} and up); the phone keeps its own sequence below it`);
    } else if (minCode !== null && !(code > minCode)) {
      failures.push(`versionCode ${code} is not above ${minCode}, which Play has already seen`);
    }
  } else {
    failures.push(`aapt2 not found under ${btDir}; cannot read the package or versionCode`);
  }

  summary = `${aab}: ${wantTest ? 'TEST' : 'production'} check, versionCode ${code} (${name}), ` +
    `revision ${revs.join(',') || '-'}, ${inBundle.size} web files, markers [${found.join(', ')}]`;
} catch (e) {
  failures.push(e.message);
} finally {
  rmSync(work, { recursive: true, force: true });
}
if (summary) console.log(summary);
if (failures.length) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
console.log('OK');
