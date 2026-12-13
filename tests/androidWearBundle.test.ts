import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain Node script, no type declarations
import * as wear from '../scripts/android-check-wear-bundle.mjs';

/**
 * The watch bundle's release check (docs/wearos-plan.md §4, slice W8). The fixtures under
 * tests/fixtures/wearBundle are aapt2's own dumps: the release manifest and the two backup rule
 * files of a real `:wear:bundleRelease`, and the manifest of a `wearqa` debug build (the QA
 * identity of §5), which must fail. The command itself runs for real on a hand-made .aab with a
 * fake aapt2 that replays those dumps.
 */
const ROOT = join(__dirname, '..');
const FIX = join(ROOT, 'tests', 'fixtures', 'wearBundle');
const fixture = (name: string): string => readFileSync(join(FIX, name), 'utf8');
const hasTool = (cmd: string): boolean => spawnSync(cmd, ['-v'], { stdio: 'ignore' }).error === undefined;
const canZip = hasTool('zip') && hasTool('unzip');

type Input = {
  manifest: string;
  backupRules: string;
  extractionRules: string;
  minCode: number;
  entries: string[];
  dexText: string;
};
const release = (over: Partial<Input> = {}): Input => ({
  manifest: fixture('release-manifest.txt'),
  backupRules: fixture('backup_rules.txt'),
  extractionRules: fixture('data_extraction_rules.txt'),
  minCode: 1000000,
  entries: ['base/manifest/AndroidManifest.xml', 'base/resources.pb', 'base/dex/classes.dex',
    'base/res/xml/backup_rules.xml', 'base/res/xml/data_extraction_rules.xml'],
  dexText: 'Lorg/mouthlife/plaque/wear/MainActivity;',
  ...over,
});
const failuresOf = (input: Input): string[] => wear.checkWearBundle(input).failures;
/** The release manifest with one line replaced (the fixture must contain `from` exactly once). */
const edited = (from: string, to: string): string => {
  const m = fixture('release-manifest.txt');
  expect(m.split(from).length - 1, from).toBe(1);
  return m.replace(from, to);
};
const ANDROID = 'http://schemas.android.com/apk/res/android';
const attr = (name: string, id: string, value: string): string => `A: ${ANDROID}:${name}(${id})="${value}" (Raw: "${value}")`;

describe('the watch version band (§4)', () => {
  it('is 1000001 to 1999999, and the phone keeps everything below it', () => {
    expect(wear.WEAR_BAND_FLOOR).toBe(1000000);
    expect(wear.WEAR_BAND_CEILING).toBe(2000000);
  });

  it(':wear has a versionCode inside the band, with the versionName of the phone release it ships with', () => {
    const gradle = readFileSync(join(ROOT, 'android/wear/build.gradle'), 'utf8');
    const code = Number(gradle.match(/^\s*versionCode (\d+)$/m)?.[1]);
    expect(code).toBeGreaterThan(1000000);
    expect(code).toBeLessThan(wear.WEAR_BAND_CEILING);
    const phone = readFileSync(join(ROOT, 'android/app/build.gradle'), 'utf8');
    const version = /^\s*versionName "(\d+\.\d+\.\d+)"$/m;
    expect(phone).toMatch(version);
    expect(gradle.match(version)?.[1]).toBe(phone.match(version)?.[1]);
  });
});

describe('aapt2 xmltree reading', () => {
  it('reads elements, nesting and attributes, with the Raw value when there is one', () => {
    const root = wear.parseXmlTree(fixture('release-manifest.txt'));
    expect(root.name).toBe('manifest');
    expect(root.attrs.package).toBe('org.mouthlife.plaque');
    expect(root.attrs.versionCode).toBe('1000001');
    const app = root.children.find((c: { name: string }) => c.name === 'application');
    expect(app.attrs.allowBackup).toBe('false');
    expect(app.attrs.theme).toBe('@android:style/Theme.DeviceDefault');
    const main = app.children.find((c: { attrs: Record<string, string> }) => c.attrs.name === 'org.mouthlife.plaque.wear.MainActivity');
    expect(main.name).toBe('activity');
    expect(main.attrs.taskAffinity).toBe('');
  });

  it('reads a binary manifest, whose values may have no Raw form', () => {
    const root = wear.parseXmlTree(fixture('wearqa-debug-manifest.txt'));
    const app = root.children.find((c: { name: string }) => c.name === 'application');
    expect(app.attrs.debuggable).toBe('true');
  });
});

describe('checkWearBundle on the real release dumps', () => {
  it('passes the release bundle, and names what it read', () => {
    const r = wear.checkWearBundle(release());
    expect(r.failures).toEqual([]);
    expect(r.facts).toMatchObject({
      pkg: 'org.mouthlife.plaque', code: 1000001, name: '1.1.0', minSdk: 30, targetSdk: 36,
    });
    expect(r.facts.permissions).toEqual([
      'android.permission.VIBRATE',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
      'org.mouthlife.plaque.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
    ]);
  });

  it('accepts exactly the permissions W0b and W5 settled, and nothing else', () => {
    expect([...wear.WEAR_PERMISSIONS].sort()).toEqual([
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.VIBRATE',
      'android.permission.WAKE_LOCK',
      'org.mouthlife.plaque.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
    ]);
  });

  it('fails the wearqa debug build on its id, its debug flag and its QA receiver', () => {
    const f = failuresOf(release({ manifest: fixture('wearqa-debug-manifest.txt') }));
    expect(f.some((x) => x.includes('package is org.mouthlife.plaque.wearqa, not org.mouthlife.plaque'))).toBe(true);
    expect(f.some((x) => x.includes('debuggable'))).toBe(true);
    expect(f.some((x) => x.includes('org.mouthlife.plaque.wear.qa.QaPhoneSettingsReceiver'))).toBe(true);
    expect(f.some((x) => x.includes('androidx.activity.ComponentActivity'))).toBe(true);
    expect(f.some((x) => x.includes('wearqa'))).toBe(true);
  });
});

describe('checkWearBundle: each rule refuses on its own', () => {
  it('versionCode: in the band and above the floor', () => {
    expect(failuresOf(release({ minCode: 1000001 }))).toEqual([
      'versionCode 1000001 is not above 1000001, the highest watch versionCode Play has already seen',
    ]);
    const phoneCode = edited('versionCode(0x0101021b)=1000001 (Raw: "1000001")', 'versionCode(0x0101021b)=7 (Raw: "7")');
    expect(failuresOf(release({ manifest: phoneCode, minCode: 1000000 }))).toContain(
      'versionCode 7 is not in the watch band (1000001 to 1999999)');
    const tooHigh = edited('versionCode(0x0101021b)=1000001 (Raw: "1000001")', 'versionCode(0x0101021b)=2000000 (Raw: "2000000")');
    expect(failuresOf(release({ manifest: tooHigh }))).toContain(
      'versionCode 2000000 is not in the watch band (1000001 to 1999999)');
  });

  it('package', () => {
    const m = edited('A: package="org.mouthlife.plaque" (Raw: "org.mouthlife.plaque")', 'A: package="org.mouthlife.other" (Raw: "org.mouthlife.other")');
    expect(failuresOf(release({ manifest: m }))).toContain('package is org.mouthlife.other, not org.mouthlife.plaque');
  });

  it('targetSdk below Play\'s Wear OS floor (35)', () => {
    const m = edited('targetSdkVersion(0x01010270)=36 (Raw: "36")', 'targetSdkVersion(0x01010270)=34 (Raw: "34")');
    expect(failuresOf(release({ manifest: m }))).toContain("targetSdk 34 is below 35, Play's floor for Wear OS apps");
  });

  it('the watch feature: present and required', () => {
    const gone = edited(attr('name', '0x01010003', 'android.hardware.type.watch'), attr('name', '0x01010003', 'android.hardware.touchscreen'));
    expect(failuresOf(release({ manifest: gone }))).toContain('no <uses-feature android:name="android.hardware.type.watch">');
    const optional = edited(attr('name', '0x01010003', 'android.hardware.type.watch'),
      `${attr('name', '0x01010003', 'android.hardware.type.watch')}\n        A: ${ANDROID}:required(0x0101028e)=false (Raw: "false")`);
    expect(failuresOf(release({ manifest: optional }))).toContain('the watch feature is marked required="false"');
  });

  it('the standalone meta-data: present and false', () => {
    const tru = edited(`${attr('name', '0x01010003', 'com.google.android.wearable.standalone')}\n            A: ${ANDROID}:value(0x01010024)=false (Raw: "false")`,
      `${attr('name', '0x01010003', 'com.google.android.wearable.standalone')}\n            A: ${ANDROID}:value(0x01010024)=true (Raw: "true")`);
    expect(failuresOf(release({ manifest: tru }))).toContain('com.google.android.wearable.standalone is true, not false (a companion, §3.1)');
    const gone = edited(attr('name', '0x01010003', 'com.google.android.wearable.standalone'), attr('name', '0x01010003', 'com.example.other'));
    expect(failuresOf(release({ manifest: gone }))).toContain('com.google.android.wearable.standalone is missing, not false (a companion, §3.1)');
  });

  it('permissions: INTERNET, a new one, or a missing one', () => {
    const vib = attr('name', '0x01010003', 'android.permission.VIBRATE');
    const internet = edited(vib, `${vib}\n      E: uses-permission (line=15)\n        ${attr('name', '0x01010003', 'android.permission.INTERNET')}`);
    const f = failuresOf(release({ manifest: internet }));
    expect(f).toContain('asks for android.permission.INTERNET: the watch has no network of its own');
    expect(f).toContain('permissions not settled by W0b/W5: android.permission.INTERNET');
    const typed = edited(vib, `${vib}\n      E: uses-permission (line=15)\n        ${attr('name', '0x01010003', 'android.permission.FOREGROUND_SERVICE_HEALTH')}`);
    expect(failuresOf(release({ manifest: typed }))).toEqual(['permissions not settled by W0b/W5: android.permission.FOREGROUND_SERVICE_HEALTH']);
    const noVibrate = edited(vib, attr('name', '0x01010003', 'android.permission.ACCESS_NETWORK_STATE'));
    const g = failuresOf(release({ manifest: noVibrate }));
    expect(g).toContain('permissions not settled by W0b/W5: android.permission.ACCESS_NETWORK_STATE');
    expect(g).toContain('permissions missing: android.permission.VIBRATE');
  });

  it('backups: allowBackup false, both rule files named, and every domain kept on the watch', () => {
    const on = edited('allowBackup(0x01010280)=false (Raw: "false")', 'allowBackup(0x01010280)=true (Raw: "true")');
    expect(failuresOf(release({ manifest: on }))).toContain('allowBackup is true, not false');
    const noRules = edited('dataExtractionRules(0x0101063e)=@xml/data_extraction_rules (Raw: "@xml/data_extraction_rules")',
      'dataExtractionRules(0x0101063e)=@xml/other_rules (Raw: "@xml/other_rules")');
    expect(failuresOf(release({ manifest: noRules }))).toContain('dataExtractionRules is @xml/other_rules, not @xml/data_extraction_rules');
    const noLegacy = edited('fullBackupContent(0x010104eb)=@xml/backup_rules (Raw: "@xml/backup_rules")', 'fullBackupContent(0x010104eb)=true (Raw: "true")');
    expect(failuresOf(release({ manifest: noLegacy }))).toContain('fullBackupContent is true, not @xml/backup_rules');

    const leaky = fixture('data_extraction_rules.txt').replace('E: device-transfer', 'E: device-transfer-off');
    expect(failuresOf(release({ extractionRules: leaky }))).toContain('data_extraction_rules.xml: device-transfer does not exclude root, file, database, sharedpref, external');
    const partial = fixture('data_extraction_rules.txt').replace('A: domain="database" (Raw: "database")', 'A: domain="other" (Raw: "other")');
    expect(failuresOf(release({ extractionRules: partial }))).toContain('data_extraction_rules.xml: cloud-backup does not exclude database');
    const include = fixture('backup_rules.txt').replace('E: exclude (line=5)', 'E: include (line=5)');
    expect(failuresOf(release({ backupRules: include }))).toEqual(expect.arrayContaining([
      'backup_rules.xml: includes something (only excludes are allowed)',
      'backup_rules.xml: full-backup-content does not exclude file',
    ]));
  });

  it('a launcher icon and round icon, as the phone has (Wear OS quality WO-V6, WO-V15)', () => {
    const icon = `A: ${ANDROID}:icon(0x01010002)=@mipmap/ic_launcher (Raw: "@mipmap/ic_launcher")`;
    const round = `A: ${ANDROID}:roundIcon(0x0101052c)=@mipmap/ic_launcher_round (Raw: "@mipmap/ic_launcher_round")`;
    const m = fixture('release-manifest.txt');
    expect(m).toContain(icon);
    expect(m).toContain(round);
    expect(failuresOf(release({ manifest: m.replace(icon, '') }))).toContain('the application has no launcher icon (android:icon)');
    expect(failuresOf(release({ manifest: m.replace(round, '') }))).toContain('the application has no round launcher icon (android:roundIcon)');
    // the watch's icon is the phone's, so the listing, the phone and the watch launcher match
    for (const f of ['mipmap-anydpi-v26/ic_launcher.xml', 'mipmap-anydpi-v26/ic_launcher_round.xml',
      ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].flatMap((d) => ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground', 'ic_launcher_backdrop']
        .map((n) => `mipmap-${d}/${n}.png`))]) {
      expect(readFileSync(join(ROOT, 'android/wear/src/main/res', f)).equals(readFileSync(join(ROOT, 'android/app/src/main/res', f))), f).toBe(true);
    }
  });

  it('debuggable and testOnly', () => {
    const app = 'allowBackup(0x01010280)=false (Raw: "false")';
    const dbg = edited(app, `${app}\n        A: ${ANDROID}:debuggable(0x0101000f)=true`);
    expect(failuresOf(release({ manifest: dbg }))).toContain('the application is debuggable');
    const test = edited(app, `${app}\n        A: ${ANDROID}:testOnly(0x01010272)=true (Raw: "true")`);
    expect(failuresOf(release({ manifest: test }))).toContain('the application is testOnly');
  });

  it('the one short foreground service, private', () => {
    const typed = edited('foregroundServiceType(0x01010599)=0x00000800 (Raw: "shortService")', 'foregroundServiceType(0x01010599)=0x00000100 (Raw: "health")');
    expect(failuresOf(release({ manifest: typed }))).toContain(
      'foreground services are org.mouthlife.plaque.wear.runtime.BrushRunService (health), not exactly the private org.mouthlife.plaque.wear.runtime.BrushRunService (shortService)');
    const open = edited(`exported(0x01010010)=false (Raw: "false")\n            A: ${ANDROID}:foregroundServiceType`,
      `exported(0x01010010)=true (Raw: "true")\n            A: ${ANDROID}:foregroundServiceType`);
    expect(failuresOf(release({ manifest: open }))).toContain(
      'foreground services are org.mouthlife.plaque.wear.runtime.BrushRunService (shortService, exported), not exactly the private org.mouthlife.plaque.wear.runtime.BrushRunService (shortService)');
  });

  it('native code: every library also in arm64-v8a (Wear OS 64-bit rule, 15 September 2026)', () => {
    const libs = (abis: string[]): string[] => abis.map((a) => `base/lib/${a}/libandroidx.graphics.path.so`);
    // the real bundle carries androidx.graphics.path for four ABIs
    expect(failuresOf(release({ entries: [...release().entries, ...libs(['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'])] }))).toEqual([]);
    expect(failuresOf(release({ entries: [...release().entries, ...libs(['armeabi-v7a', 'x86'])] }))).toEqual([
      'native libraries without a 64-bit ARM copy (base/lib/arm64-v8a/): libandroidx.graphics.path.so',
    ]);
  });

  it('a QA or debug component, the QA id anywhere, or a phone bundle', () => {
    const qa = edited('"org.mouthlife.plaque.wear.MainActivity" (Raw: "org.mouthlife.plaque.wear.MainActivity")',
      '"org.mouthlife.plaque.wear.qa.QaMainActivity" (Raw: "org.mouthlife.plaque.wear.qa.QaMainActivity")');
    expect(failuresOf(release({ manifest: qa }))).toContain('QA or debug-only components: org.mouthlife.plaque.wear.qa.QaMainActivity');
    const id = edited('"org.mouthlife.plaque.androidx-startup" (Raw: "org.mouthlife.plaque.androidx-startup")',
      '"org.mouthlife.plaque.wearqa.androidx-startup" (Raw: "org.mouthlife.plaque.wearqa.androidx-startup")');
    expect(failuresOf(release({ manifest: id }))).toContain('the manifest names the QA id "wearqa"');
    expect(failuresOf(release({ dexText: 'Lorg/mouthlife/plaque/wear/qa/QaPhoneSettingsReceiver;' }))).toContain(
      'the dex carries QA code: org/mouthlife/plaque/wear/qa/, QaPhoneSettingsReceiver');
    expect(failuresOf(release({ entries: [...release().entries, 'base/assets/public/index.html'] }))).toContain(
      'the bundle has base/assets/public: a phone bundle, check it with android:check-bundle');
  });
});

describe('npm run android:check-wear-bundle and the runbook', () => {
  it('is wired in package.json', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['android:check-wear-bundle']).toBe('node scripts/android-check-wear-bundle.mjs');
  });

  it('docs/android-plan.md changes the --min-version-code rule with the validator (§4: together)', () => {
    const plan = readFileSync(join(ROOT, 'docs/android-plan.md'), 'utf8').replace(/\s+/g, ' ');
    // booleans, so a failure names the phrase rather than printing the whole plan
    expect(plan.includes('the highest versionCode Play has already seen'), 'old rule still there').toBe(false);
    for (const phrase of ['the highest phone versionCode Play has already seen', './gradlew :wear:bundleRelease',
      'npm run android:check-wear-bundle -- <wear-release.aab> --min-version-code W', 'Wear OS closed testing']) {
      expect(plan.includes(phrase), phrase).toBe(true);
    }
  });

  it('the phone check says what its floor means', () => {
    const script = readFileSync(join(ROOT, 'scripts/android-check-bundle.mjs'), 'utf8');
    expect(script).toContain('highest phone versionCode');
  });
});

describe('the Wear OS listing text (store/google-play/wear.md)', () => {
  const md = (): string => readFileSync(join(ROOT, 'store/google-play/wear.md'), 'utf8');
  const blocks = (): string[] => [...md().matchAll(/```text\n([\s\S]*?)\n```/g)].map((m) => m[1]);

  it('has the listing section and the release notes in the ten Play languages', () => {
    for (const code of ['en-US', 'es-419', 'fr-FR', 'de-DE', 'ja-JP', 'ko-KR', 'pt-BR', 'zh-CN', 'zh-TW', 'zh-HK']) {
      expect(md(), code).toContain(`(\`${code}\`)`);
    }
    expect(blocks()).toHaveLength(20);
  });

  it('has at least four Wear OS screenshots that meet Play\'s rules: 1:1, at least 384 px, 24-bit PNG, no alpha', () => {
    const dir = join(ROOT, 'store/google-play/wear');
    const shots = readdirSync(dir).filter((f) => f.endsWith('.png'));
    expect(shots.length).toBeGreaterThanOrEqual(4);
    expect(shots.length).toBeLessThanOrEqual(8);
    for (const f of shots) {
      const png = readFileSync(join(dir, f));
      expect(png.subarray(12, 16).toString('ascii'), f).toBe('IHDR');
      const [w, h, depth, colour] = [png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]];
      expect(w, f).toBe(h);
      expect(w, f).toBeGreaterThanOrEqual(384);
      expect([depth, colour], f).toEqual([8, 2]); // 8-bit RGB: no alpha channel
      expect(md(), f).toContain(`\`${f}\``);
    }
  });

  it('keeps each release note under Play\'s 500 characters, and every listing names Wear OS', () => {
    blocks().forEach((b, i) => {
      if (i % 2 === 1) expect([...b].length, b.slice(0, 40)).toBeLessThanOrEqual(500);
      else expect(b, b.slice(0, 40)).toContain('Wear OS');
    });
  });
});

describe.skipIf(!canZip)('android-check-wear-bundle.mjs on a hand-made bundle', () => {
  const temps: string[] = [];
  afterEach(() => { for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true }); });
  const put = (file: string, body: string): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  };

  /** A fake SDK whose aapt2 answers `dump xmltree --file <path> <apk>` with the fixture for that path. */
  function sdk(manifest = fixture('release-manifest.txt')): string {
    const base = mkdtempSync(join(tmpdir(), 'mouthlife-wear-sdk-'));
    temps.push(base);
    const dumps = join(base, 'dumps');
    put(join(dumps, 'AndroidManifest.xml.txt'), manifest);
    put(join(dumps, 'res_xml_backup_rules.xml.txt'), fixture('backup_rules.txt'));
    put(join(dumps, 'res_xml_data_extraction_rules.xml.txt'), fixture('data_extraction_rules.txt'));
    const aapt2 = join(base, 'sdk', 'build-tools', '99.0.0', 'aapt2');
    put(aapt2, `#!/bin/sh\n[ "$1 $2 $3" = "dump xmltree --file" ] || exit 9\n[ -f "$5" ] || exit 8\n` +
      `f=$(printf %s "$4" | tr / _)\ncat "${dumps}/$f.txt"\n`);
    chmodSync(aapt2, 0o755);
    return join(base, 'sdk');
  }
  function bundle(extra: Record<string, string> = {}): string {
    const stage = mkdtempSync(join(tmpdir(), 'mouthlife-wear-aab-'));
    temps.push(stage);
    const files: Record<string, string> = {
      'base/manifest/AndroidManifest.xml': 'proto manifest',
      'base/resources.pb': 'proto resources',
      'base/res/xml/backup_rules.xml': 'proto xml',
      'base/res/xml/data_extraction_rules.xml': 'proto xml',
      'base/dex/classes.dex': 'dex\0Lorg/mouthlife/plaque/wear/MainActivity;\0',
      ...extra,
    };
    for (const [rel, body] of Object.entries(files)) put(join(stage, rel), body);
    const aab = join(stage, 'wear-release.aab');
    const z = spawnSync('zip', ['-qr', aab, 'base'], { cwd: stage, encoding: 'utf8' });
    if (z.status !== 0) throw new Error(z.stderr);
    return aab;
  }
  const run = (androidHome: string, ...args: string[]) => spawnSync(process.execPath,
    [join(ROOT, 'scripts', 'android-check-wear-bundle.mjs'), ...args],
    { encoding: 'utf8', env: { ...process.env, ANDROID_HOME: androidHome } });

  it('passes the release dumps and prints what it checked', () => {
    const r = run(sdk(), bundle(), '--min-version-code', '1000000');
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('versionCode 1000001 (1.1.0)');
    expect(r.stdout.trim().endsWith('OK')).toBe(true);
  }, 30_000);

  it('exits 1 naming each failure, for the wearqa debug manifest and for QA code in the dex', () => {
    const r = run(sdk(fixture('wearqa-debug-manifest.txt')), bundle(), '--min-version-code', '1000000');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('FAIL: package is org.mouthlife.plaque.wearqa, not org.mouthlife.plaque');
    const d = run(sdk(), bundle({ 'base/dex/classes2.dex': 'dex\0Lorg/mouthlife/plaque/wear/qa/QaPhoneSettingsReceiver;\0' }),
      '--min-version-code', '1000000');
    expect(d.status).toBe(1);
    expect(d.stderr).toContain('FAIL: the dex carries QA code');
  }, 30_000);

  it('exits 1 for a code Play has seen, and 2 for missing or phone-sized floors', () => {
    const s = sdk();
    const aab = bundle();
    const seen = run(s, aab, '--min-version-code', '1000001');
    expect(seen.status).toBe(1);
    expect(seen.stderr).toContain('FAIL: versionCode 1000001 is not above 1000001');
    expect(run(s, aab).status).toBe(2);
    expect(run(s, aab, '--min-version-code', 'x').status).toBe(2);
    // a phone code given as the watch's floor: the question was misread
    const phone = run(s, aab, '--min-version-code', '6');
    expect(phone.status).toBe(2);
    expect(phone.stderr).toContain('1000000');
    expect(run(s, '/nonexistent/wear.aab', '--min-version-code', '1000000').status).toBe(2);
  }, 30_000);
});
