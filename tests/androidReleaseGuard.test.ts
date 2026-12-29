import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * The release guards must not let a web file that Git does not know about reach a Play bundle:
 * android/app/web-assets-guard.gradle (bundleRelease) and scripts/android-check-bundle.mjs (before
 * signing). The Gradle guard needs a full Android build, so it is checked by source here; the
 * bundle check runs for real against a throwaway repository and a hand-made .aab.
 */
const ROOT = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const hasTool = (cmd: string): boolean => spawnSync(cmd, ['-v'], { stdio: 'ignore' }).error === undefined;
const canRun = hasTool('zip') && hasTool('unzip') && spawnSync('git', ['--version']).status === 0;

describe('web-assets-guard.gradle', () => {
  const gradle = read('android/app/web-assets-guard.gradle');

  it('counts untracked web inputs as dirty, and lets Git skip ignored files', () => {
    expect(gradle).toContain("'--untracked-files=all'");
    expect(gradle).not.toContain('--untracked-files=no');
    expect(gradle).not.toContain('--ignored');
  });

  it('lists the same web inputs as android-check-bundle.mjs', () => {
    const list = (text: string, re: RegExp): string[] => [...(re.exec(text)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const inGradle = list(gradle, /def webInputs = \[([^\]]+)\]/);
    const inScript = list(read('scripts/android-check-bundle.mjs'), /const WEB_INPUTS = \[([^\]]+)\]/);
    expect(inGradle.length).toBeGreaterThan(5);
    expect(inScript).toEqual(inGradle);
  });

  it('still runs only for release builds', () => {
    expect(gradle).toContain("if (t.name == 'preReleaseBuild') t.dependsOn(mouthlifeWebAssetsGuard)");
  });
});

describe('android-sync.mjs checks the build before replacing phone assets', () => {
  const diary = 'data-share-test-diary';
  const debug = '__MOUTHLIFE_DEBUG__';
  it.each([
    ['production', '', '', false, true],
    ['missing index', '', null, false, false],
    ['closed test', diary, debug, true, true],
    ['release requested for a test build', diary, debug, false, false],
    ['test requested for a release', '', '', true, false],
    ['debug hook alone', debug, '', false, false],
    ['diary alone', diary, '', true, false],
    ['debug hook in the page', '', debug, false, false],
  ] as const)('%s', (_, script, page, testBuild, allowed) => {
    const root = mkdtempSync(join(tmpdir(), 'mouthlife-sync-'));
    try {
      const cli = join(root, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
      const sync = join(root, 'scripts', 'android-sync.mjs');
      for (const dir of [dirname(cli), dirname(sync), join(root, 'dist', 'assets')]) mkdirSync(dir, { recursive: true });
      copyFileSync(join(ROOT, 'scripts', 'android-sync.mjs'), sync);
      if (page !== null) writeFileSync(join(root, 'dist', 'index.html'), page);
      writeFileSync(join(root, 'dist', 'assets', 'index.js'), script);
      writeFileSync(cli, 'console.log("called capacitor", ...process.argv.slice(2))');
      const result = spawnSync(process.execPath, [sync, ...(testBuild ? ['--test'] : [])], { cwd: root, encoding: 'utf8' });
      expect(result.status).toBe(allowed ? 0 : 1);
      expect(result.stdout.includes('called capacitor sync android')).toBe(allowed);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!canRun)('android-check-bundle.mjs and files Git does not know', () => {
  const temps: string[] = [];
  afterEach(() => {
    for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true });
  });

  const put = (file: string, body: string | Buffer): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  };
  /** The host's environment minus every GIT_* variable and the user's Git config, so a GIT_DIR,
   * GIT_INDEX_FILE or global setting on the machine cannot reach the throwaway repositories. */
  const hermetic = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
    return {
      ...env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
      ...extra,
    };
  };
  const git = (repo: string, ...args: string[]): string => {
    const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
      '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { encoding: 'utf8', env: hermetic() });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };

  /** A committed miniature MouthLife: web inputs, the script under test, and a fake aapt2. */
  function makeRepo(): { repo: string; rev: string; sdk: string } {
    const base = mkdtempSync(join(tmpdir(), 'mouthlife-guard-'));
    temps.push(base);
    const repo = join(base, 'repo');
    put(join(repo, '.gitignore'), '.DS_Store\ndist/\nnode_modules/\n');
    put(join(repo, 'index.html'), '<!doctype html><script type="module" src="/src/main.ts"></script>\n');
    put(join(repo, 'package.json'), '{"name":"mini","version":"1.0.2"}\n');
    put(join(repo, 'src', 'main.ts'), 'export const main = 1;\n');
    put(join(repo, 'public', 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    put(join(repo, 'public', 'privacy.html'), '<!doctype html><title>Privacy</title>\n');
    put(join(repo, 'native-apple', 'MouthLifeApp', 'Music', 'cosmic.m4a'), Buffer.from([0, 1, 2, 3, 255]));
    mkdirSync(join(repo, 'scripts'));
    copyFileSync(join(ROOT, 'scripts', 'android-check-bundle.mjs'), join(repo, 'scripts', 'android-check-bundle.mjs'));
    git(repo, 'init', '-q');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'mini');
    const sdk = join(base, 'sdk');
    const aapt2 = join(sdk, 'build-tools', '99.0.0', 'aapt2');
    // versionCode 5 unless the test sets MOUTHLIFE_FAKE_CODE (a watch-band code, say)
    put(aapt2, "#!/bin/sh\necho \"package: name='org.mouthlife.plaque' versionCode='${MOUTHLIFE_FAKE_CODE:-5}' versionName='1.0.2'\"\n");
    chmodSync(aapt2, 0o755);
    return { repo, rev: git(repo, 'rev-parse', '--short=12', 'HEAD'), sdk };
  }

  /** What `npm run build` would make: public/ and the Music folder copied, plus a bundle embedding rev. */
  function build(repo: string, rev: string): void {
    const dist = join(repo, 'dist');
    rmSync(dist, { recursive: true, force: true });
    cpSync(join(repo, 'public'), dist, { recursive: true });
    cpSync(join(repo, 'native-apple', 'MouthLifeApp', 'Music'), join(dist, 'music'), { recursive: true });
    put(join(dist, 'index.html'), '<!doctype html><script type="module" src="./assets/index-Ab12Cd34.js"></script>\n');
    put(join(dist, 'assets', 'index-Ab12Cd34.js'), `const revision="${rev}";export{revision};\n`);
  }

  /** An .aab whose base/assets/public is dist/ as Capacitor syncs it. */
  function bundle(repo: string): string {
    const stage = mkdtempSync(join(tmpdir(), 'mouthlife-aab-stage-'));
    temps.push(stage);
    const pub = join(stage, 'base', 'assets', 'public');
    cpSync(join(repo, 'dist'), pub, { recursive: true });
    put(join(pub, 'cordova.js'), '');
    put(join(pub, 'cordova_plugins.js'), '');
    put(join(stage, 'base', 'manifest', 'AndroidManifest.xml'), 'proto manifest');
    put(join(stage, 'base', 'resources.pb'), 'proto resources');
    const aab = join(stage, 'app-release.aab');
    const z = spawnSync('zip', ['-qr', aab, 'base'], { cwd: stage, encoding: 'utf8' });
    if (z.status !== 0) throw new Error(z.stderr);
    return aab;
  }

  function check(repo: string, sdk: string, ...args: string[]): { code: number | null; out: string; err: string } {
    return checkWith({}, repo, sdk, ...args);
  }
  function checkWith(extra: NodeJS.ProcessEnv, repo: string, sdk: string, ...args: string[]): { code: number | null; out: string; err: string } {
    const env = hermetic({ ANDROID_HOME: sdk, ...extra });
    delete env.MOUTHLIFE_DIST;
    const r = spawnSync(process.execPath, [join(repo, 'scripts', 'android-check-bundle.mjs'), ...args], { encoding: 'utf8', env });
    return { code: r.status, out: r.stdout, err: r.stderr };
  }
  const failures = (err: string): string[] => err.split('\n').filter((l) => l.startsWith('FAIL: '));

  it('keeps its existing pass and fail cases on a clean bundle', () => {
    const { repo, rev, sdk } = makeRepo();
    build(repo, rev);
    const aab = bundle(repo);

    const ok = check(repo, sdk, aab, '--min-version-code', '4');
    expect(ok.err).toBe('');
    expect(ok.code).toBe(0);
    expect(ok.out).toContain(`revision ${rev}`);

    const seen = check(repo, sdk, aab, '--min-version-code', '5');
    expect(seen.code).toBe(1);
    expect(failures(seen.err)).toEqual(['FAIL: versionCode 5 is not above 5, which Play has already seen']);

    expect(check(repo, sdk, aab).code).toBe(2);
    expect(check(repo, sdk, aab, '--min-version-code', 'abc').code).toBe(2);
    expect(check(repo, sdk, '--min-version-code', '4').code).toBe(2);
  }, 30_000);

  it('reads --min-version-code as the highest PHONE code, and refuses any code in the watch band (wearos-plan §4)', () => {
    const { repo, rev, sdk } = makeRepo();
    build(repo, rev);
    const aab = bundle(repo);

    // a watch code (1000000 + n) given as the floor: the question was misread, not a pass or a fail
    const watchFloor = check(repo, sdk, aab, '--min-version-code', '1000001');
    expect(watchFloor.code).toBe(2);
    expect(watchFloor.err).toContain('highest phone versionCode');
    expect(check(repo, sdk, aab, '--test', '--min-version-code', '1000000').code).toBe(2);

    // a phone bundle whose own code is in the watch band: refused, whatever the floor
    const banded = checkWith({ MOUTHLIFE_FAKE_CODE: '1000002' }, repo, sdk, aab, '--min-version-code', '6');
    expect(banded.code).toBe(1);
    expect(failures(banded.err)).toEqual([
      'FAIL: versionCode 1000002 is in the watch band (1000000 and up); the phone keeps its own sequence below it',
    ]);
    const bandedTest = checkWith({ MOUTHLIFE_FAKE_CODE: '1000000' }, repo, sdk, aab, '--test');
    expect(bandedTest.code).toBe(1);
    // (the miniature web build has no test markers, so --test also fails on those)
    expect(failures(bandedTest.err).some((f) => f.includes('versionCode 1000000 is in the watch band'))).toBe(true);

    // phone 7 after watch 1000001 exists: the phone floor is 6, so it passes
    const next = checkWith({ MOUTHLIFE_FAKE_CODE: '7' }, repo, sdk, aab, '--min-version-code', '6');
    expect(next.err).toBe('');
    expect(next.code).toBe(0);
  }, 30_000);

  it('fails a bundle built with an untracked file in public/, naming the file', () => {
    const { repo, rev, sdk } = makeRepo();
    put(join(repo, 'public', 'qa-untracked.txt'), 'qa\n');
    build(repo, rev);
    const aab = bundle(repo);

    const r = check(repo, sdk, aab, '--min-version-code', '4');
    expect(r.code).toBe(1);
    const fails = failures(r.err);
    expect(fails.some((f) => f.includes('public/qa-untracked.txt') && f.includes('untracked'))).toBe(true);
    expect(fails.some((f) => f.includes('qa-untracked.txt') && f.includes(`not committed at ${rev}`))).toBe(true);
  }, 30_000);

  it('still fails once the untracked file is deleted, because the bundle carries it and Git never did', () => {
    const { repo, rev, sdk } = makeRepo();
    put(join(repo, 'public', 'qa-untracked.txt'), 'qa\n');
    put(join(repo, 'native-apple', 'MouthLifeApp', 'Music', 'extra.m4a'), Buffer.from([9, 9, 9]));
    build(repo, rev);
    const aab = bundle(repo);
    rmSync(join(repo, 'public', 'qa-untracked.txt'));
    rmSync(join(repo, 'native-apple', 'MouthLifeApp', 'Music', 'extra.m4a'));
    expect(git(repo, 'status', '--porcelain')).toBe('');

    const r = check(repo, sdk, aab, '--min-version-code', '4');
    expect(r.code).toBe(1);
    const fail = failures(r.err).find((f) => f.includes(`not committed at ${rev}`));
    expect(fail).toContain('qa-untracked.txt (no public/qa-untracked.txt)');
    expect(fail).toContain('music/extra.m4a (no native-apple/MouthLifeApp/Music/extra.m4a)');
  }, 30_000);

  it('fails a bundle whose copy of a committed file differs from Git at its revision', () => {
    const { repo, rev, sdk } = makeRepo();
    put(join(repo, 'public', 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>\n');
    build(repo, rev);
    const aab = bundle(repo);
    git(repo, 'checkout', '--', 'public/icon.svg');

    const r = check(repo, sdk, aab, '--min-version-code', '4');
    expect(r.code).toBe(1);
    expect(failures(r.err).some((f) => f.includes('icon.svg (differs from public/icon.svg)'))).toBe(true);
  }, 30_000);

  it('fails while an untracked source file sits in src/, even if the bundle does not show it', () => {
    const { repo, rev, sdk } = makeRepo();
    build(repo, rev);
    const aab = bundle(repo);
    put(join(repo, 'src', 'x.ts'), 'export const x = 1;\n');

    const r = check(repo, sdk, aab, '--min-version-code', '4');
    expect(r.code).toBe(1);
    expect(failures(r.err)).toHaveLength(1);
    expect(failures(r.err)[0]).toContain('?? src/x.ts');
  }, 30_000);

  it('ignores .gitignored files such as .DS_Store, in the checkout and in the bundle', () => {
    const { repo, rev, sdk } = makeRepo();
    put(join(repo, 'public', '.DS_Store'), 'finder');
    put(join(repo, 'native-apple', 'MouthLifeApp', 'Music', '.DS_Store'), 'finder');
    put(join(repo, 'node_modules', 'x', 'index.js'), '');
    build(repo, rev);
    expect(readFileSync(join(repo, 'dist', 'music', '.DS_Store'), 'utf8')).toBe('finder');
    const aab = bundle(repo);

    const r = check(repo, sdk, aab, '--min-version-code', '4');
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
  }, 30_000);
});
