#!/usr/bin/env node
/**
 * Checks the Wear OS release bundle (`:wear:bundleRelease`) before it is signed or uploaded
 * (docs/wearos-plan.md §4, slice W8). Read-only: it unzips what it needs into a temporary folder
 * and deletes it.
 *
 *   npm run android:check-wear-bundle -- <wear-release.aab> --min-version-code W
 *
 * W is the highest WATCH versionCode Play has already seen (production, tests and drafts alike),
 * or 1000000 before the first watch upload. The watch's codes are their own band, 1000000 + n,
 * above every phone code; the phone check (android-check-bundle.mjs) refuses that band.
 *
 * Fails if:
 *   - the package is not org.mouthlife.plaque (the Data Layer needs the phone's id), or the
 *     manifest names the QA id `wearqa` anywhere (§5);
 *   - versionCode is not in the watch band (1000001 to 1999999), or not above W;
 *   - targetSdk is below 35, Play's floor for Wear OS apps;
 *   - there is no required <uses-feature android.hardware.type.watch>;
 *   - com.google.android.wearable.standalone is not "false" (a companion, §3.1);
 *   - the merged permissions are not exactly those W0b and W5 settled (VIBRATE, FOREGROUND_SERVICE,
 *     WAKE_LOCK, POST_NOTIFICATIONS, and androidx.core's signature permission), INTERNET above all;
 *   - backups are not off: allowBackup="false", data_extraction_rules.xml excluding every domain
 *     from cloud backup and device transfer, backup_rules.xml excluding every domain (API 30);
 *   - the application has no launcher icon or round icon (Wear OS quality WO-V6), or is
 *     debuggable or testOnly;
 *   - the foreground services are not exactly the private BrushRunService as "shortService";
 *   - a QA or debug-only component is declared (the QaPhoneSettingsReceiver of src/debug, the
 *     Compose test host), or the dex carries the QA package;
 *   - a native library has no arm64-v8a copy (Wear OS apps must support 64-bit devices);
 *   - the bundle has base/assets/public (a phone bundle: use android-check-bundle.mjs).
 * Needs `unzip` and `zip`, and aapt2 from the Android SDK's build-tools ($ANDROID_HOME, or
 * ~/Library/Android/sdk). Exit 0: pass; 1: a check failed; 2: bad arguments.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE = 'org.mouthlife.plaque';
export const WEAR_BAND_FLOOR = 1000000;
export const WEAR_BAND_CEILING = 2000000;
/** Play's targetSdk floor for Wear OS apps (read 2026-12-04, docs/wearos-plan.md §13). */
export const WEAR_MIN_TARGET_SDK = 35;
/** The merged release permissions, exactly (W0a, W0b §16; W5 added none to the watch). */
export const WEAR_PERMISSIONS = Object.freeze([
  'android.permission.VIBRATE',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  `${PACKAGE}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`,
]);
const SHORT_SERVICE = `${PACKAGE}.wear.runtime.BrushRunService`;
const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
/** Components only debug builds carry: anything in the QA package, and the Compose test host. */
const DEBUG_ONLY = [/\.qa\./, /\bQa[A-Z]\w*$/, /^androidx\.activity\.ComponentActivity$/];
const DEX_QA = ['org/mouthlife/plaque/wear/qa/', 'QaPhoneSettingsReceiver', `${PACKAGE}.wearqa`];

/**
 * aapt2's `dump xmltree` text as a tree: `E: name (line=N)` opens an element under the nearest
 * element indented less; `A: [namespace:]name[(0xid)]=value [(Raw: "raw")]` is an attribute of
 * the element above it. The Raw form is the value as written when aapt2 shows one.
 */
export function parseXmlTree(text) {
  const root = { name: '#root', attrs: {}, children: [], depth: -1 };
  const stack = [root];
  for (const line of text.split('\n')) {
    const depth = line.length - line.trimStart().length;
    const body = line.trim();
    if (body.startsWith('E: ')) {
      while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
      const el = { name: body.slice(3).replace(/\s*\(line=\d+\)$/, ''), attrs: {}, children: [], depth };
      stack[stack.length - 1].children.push(el);
      stack.push(el);
    } else if (body.startsWith('A: ') && stack.length > 1) {
      const eq = body.indexOf('=');
      if (eq < 0) continue;
      const key = body.slice(3, eq).replace(/\(0x[0-9a-f]+\)$/, '').split(':').pop();
      let value = body.slice(eq + 1);
      const raw = /\s\(Raw: "(.*)"\)$/.exec(value);
      if (raw) value = raw[1];
      else if (/^".*"$/.test(value)) value = value.slice(1, -1);
      stack[stack.length - 1].attrs[key] = value;
    }
  }
  return root.children[0] ?? { name: '', attrs: {}, children: [], depth: 0 };
}

const all = (el, name) => [
  ...(el.name === name ? [el] : []),
  ...el.children.flatMap((c) => all(c, name)),
];
const child = (el, name) => el?.children.find((c) => c.name === name);

/** Each named section must exclude all five domains and include nothing. */
function backupFailures(file, text, sections) {
  const out = [];
  const root = parseXmlTree(text);
  if (all(root, 'include').length) out.push(`${file}: includes something (only excludes are allowed)`);
  for (const section of sections) {
    const el = root.name === section ? root : child(root, section);
    const excluded = new Set(el ? el.children.filter((c) => c.name === 'exclude').map((c) => c.attrs.domain) : []);
    const missing = DOMAINS.filter((d) => !excluded.has(d));
    if (missing.length) out.push(`${file}: ${section} does not exclude ${missing.join(', ')}`);
  }
  return out;
}

/**
 * The checks, on what the command read from the bundle: the manifest and the two backup rule
 * files as aapt2 dumps them, the bundle's entry names, and the dex files' text.
 */
export function checkWearBundle({ manifest, backupRules, extractionRules, minCode, entries, dexText }) {
  const failures = [];
  const m = parseXmlTree(manifest);
  const app = child(m, 'application') ?? { name: 'application', attrs: {}, children: [] };
  const sdk = child(m, 'uses-sdk')?.attrs ?? {};
  const facts = {
    pkg: m.attrs.package ?? null,
    code: Number(m.attrs.versionCode ?? NaN),
    name: m.attrs.versionName ?? null,
    minSdk: Number(sdk.minSdkVersion ?? NaN),
    targetSdk: Number(sdk.targetSdkVersion ?? NaN),
    permissions: [...all(m, 'uses-permission'), ...all(m, 'uses-permission-sdk-23')].map((p) => p.attrs.name),
  };

  if (facts.pkg !== PACKAGE) failures.push(`package is ${facts.pkg}, not ${PACKAGE}`);
  if (manifest.includes('wearqa')) failures.push('the manifest names the QA id "wearqa"');

  const { code } = facts;
  if (!(code > WEAR_BAND_FLOOR && code < WEAR_BAND_CEILING)) {
    failures.push(`versionCode ${code} is not in the watch band (${WEAR_BAND_FLOOR + 1} to ${WEAR_BAND_CEILING - 1})`);
  } else if (!(code > minCode)) {
    failures.push(`versionCode ${code} is not above ${minCode}, the highest watch versionCode Play has already seen`);
  }
  if (!(facts.targetSdk >= WEAR_MIN_TARGET_SDK)) {
    failures.push(`targetSdk ${facts.targetSdk} is below ${WEAR_MIN_TARGET_SDK}, Play's floor for Wear OS apps`);
  }

  const watch = all(m, 'uses-feature').find((f) => f.attrs.name === 'android.hardware.type.watch');
  if (!watch) failures.push('no <uses-feature android:name="android.hardware.type.watch">');
  else if (watch.attrs.required === 'false') failures.push('the watch feature is marked required="false"');

  const standalone = app.children.find((c) => c.name === 'meta-data' && c.attrs.name === 'com.google.android.wearable.standalone');
  if (standalone?.attrs.value !== 'false') {
    failures.push(`com.google.android.wearable.standalone is ${standalone ? standalone.attrs.value : 'missing'}, not false (a companion, §3.1)`);
  }

  if (facts.permissions.includes('android.permission.INTERNET')) {
    failures.push('asks for android.permission.INTERNET: the watch has no network of its own');
  }
  const extra = facts.permissions.filter((p) => !WEAR_PERMISSIONS.includes(p));
  const missing = WEAR_PERMISSIONS.filter((p) => !facts.permissions.includes(p));
  if (extra.length) failures.push(`permissions not settled by W0b/W5: ${extra.join(', ')}`);
  if (missing.length) failures.push(`permissions missing: ${missing.join(', ')}`);

  if (app.attrs.allowBackup !== 'false') failures.push(`allowBackup is ${app.attrs.allowBackup ?? 'unset'}, not false`);
  if (app.attrs.dataExtractionRules !== '@xml/data_extraction_rules') {
    failures.push(`dataExtractionRules is ${app.attrs.dataExtractionRules ?? 'unset'}, not @xml/data_extraction_rules`);
  }
  if (app.attrs.fullBackupContent !== '@xml/backup_rules') {
    failures.push(`fullBackupContent is ${app.attrs.fullBackupContent ?? 'unset'}, not @xml/backup_rules`);
  }
  failures.push(...backupFailures('data_extraction_rules.xml', extractionRules, ['cloud-backup', 'device-transfer']));
  failures.push(...backupFailures('backup_rules.xml', backupRules, ['full-backup-content']));

  if (!app.attrs.icon) failures.push('the application has no launcher icon (android:icon)');
  if (!app.attrs.roundIcon) failures.push('the application has no round launcher icon (android:roundIcon)');
  if (app.attrs.debuggable === 'true') failures.push('the application is debuggable');
  if (app.attrs.testOnly === 'true') failures.push('the application is testOnly');

  const fgs = all(app, 'service').filter((s) => s.attrs.foregroundServiceType !== undefined);
  const fgsText = fgs.map((s) => `${s.attrs.name} (${s.attrs.foregroundServiceType}${s.attrs.exported === 'true' ? ', exported' : ''})`);
  if (fgsText.length !== 1 || fgsText[0] !== `${SHORT_SERVICE} (shortService)`) {
    failures.push(`foreground services are ${fgsText.join(', ') || 'none'}, not exactly the private ${SHORT_SERVICE} (shortService)`);
  }

  const components = ['activity', 'activity-alias', 'service', 'receiver', 'provider']
    .flatMap((kind) => all(app, kind)).map((c) => c.attrs.name ?? '');
  const debugOnly = components.filter((n) => DEBUG_ONLY.some((re) => re.test(n)));
  if (debugOnly.length) failures.push(`QA or debug-only components: ${debugOnly.join(', ')}`);
  const dexQa = DEX_QA.filter((s) => dexText.includes(s));
  if (dexQa.length) failures.push(`the dex carries QA code: ${dexQa.join(', ')}`);

  // Wear OS apps must support 64-bit devices (from 15 September 2026): each native library the
  // bundle carries must also be there for arm64-v8a.
  const libName = (e) => /^base\/lib\/[^/]+\/([^/]+\.so)$/.exec(e)?.[1];
  const arm64 = new Set(entries.filter((e) => e.startsWith('base/lib/arm64-v8a/')).map(libName));
  const no64 = [...new Set(entries.map(libName).filter((n) => n && !arm64.has(n)))];
  if (no64.length) failures.push(`native libraries without a 64-bit ARM copy (base/lib/arm64-v8a/): ${no64.join(', ')}`);

  if (entries.some((e) => e.startsWith('base/assets/public/'))) {
    failures.push('the bundle has base/assets/public: a phone bundle, check it with android:check-bundle');
  }
  return { failures, facts };
}

function main(argv) {
  const USAGE = 'usage: android-check-wear-bundle.mjs <wear-release.aab> --min-version-code W';
  const usage = (why) => { console.error(`${why}\n${USAGE}`); process.exit(2); };
  const aab = argv.find((a) => a.endsWith('.aab'));
  const minIdx = argv.indexOf('--min-version-code');
  const minArg = minIdx >= 0 ? argv[minIdx + 1] : undefined;
  const minCode = minArg !== undefined && /^\d+$/.test(minArg) ? Number(minArg) : null;
  if (!aab || !existsSync(aab)) usage('No .aab given, or it does not exist.');
  if (minCode === null) {
    usage(`--min-version-code W is required: the highest watch versionCode Play has already seen, or ${WEAR_BAND_FLOOR} before the first.`);
  }
  if (minCode < WEAR_BAND_FLOOR || minCode >= WEAR_BAND_CEILING) {
    usage(`--min-version-code ${minCode} is not a watch code: W is ${WEAR_BAND_FLOOR} or above (the watch band, ` +
      `docs/wearos-plan.md §4), the highest watch versionCode Play has already seen, or ${WEAR_BAND_FLOOR} before the first.`);
  }

  const failures = [];
  let summary = '';
  const work = mkdtempSync(join(tmpdir(), 'mouthlife-wear-aab-'));
  try {
    const list = spawnSync('unzip', ['-Z1', aab], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (list.status !== 0) throw new Error(`could not list ${aab}: ${list.stderr.trim()}`);
    const entries = list.stdout.split('\n').filter(Boolean);
    const want = ['base/manifest/AndroidManifest.xml', 'base/resources.pb', 'base/res/xml/backup_rules.xml', 'base/res/xml/data_extraction_rules.xml'];
    const absent = want.filter((w) => !entries.includes(w));
    if (absent.length) throw new Error(`${aab} lacks ${absent.join(', ')}`);
    const dex = entries.filter((e) => /^base\/dex\/[^/]+\.dex$/.test(e));
    const unzip = spawnSync('unzip', ['-q', aab, ...want, ...dex, '-d', join(work, 'aab')], { encoding: 'utf8' });
    if (unzip.status !== 0) throw new Error(`could not unzip ${aab}: ${unzip.stderr.trim()}`);

    // aapt2 reads a bundle's proto manifest and resources once they sit in an APK-shaped zip.
    const apkDir = join(work, 'apk');
    mkdirSync(join(apkDir, 'res', 'xml'), { recursive: true });
    copyFileSync(join(work, 'aab', 'base', 'manifest', 'AndroidManifest.xml'), join(apkDir, 'AndroidManifest.xml'));
    copyFileSync(join(work, 'aab', 'base', 'resources.pb'), join(apkDir, 'resources.pb'));
    for (const f of ['backup_rules.xml', 'data_extraction_rules.xml']) {
      copyFileSync(join(work, 'aab', 'base', 'res', 'xml', f), join(apkDir, 'res', 'xml', f));
    }
    const apk = join(work, 'proto.apk');
    execFileSync('zip', ['-q', apk, 'AndroidManifest.xml', 'resources.pb', 'res/xml/backup_rules.xml', 'res/xml/data_extraction_rules.xml'], { cwd: apkDir });

    const btDir = join(process.env.ANDROID_HOME ?? join(homedir(), 'Library', 'Android', 'sdk'), 'build-tools');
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
    if (!bt) throw new Error(`aapt2 not found under ${btDir}; cannot read the manifest`);
    const dump = (file) => execFileSync(join(btDir, bt, 'aapt2'), ['dump', 'xmltree', '--file', file, apk], { encoding: 'utf8' });

    const { failures: found, facts } = checkWearBundle({
      manifest: dump('AndroidManifest.xml'),
      backupRules: dump('res/xml/backup_rules.xml'),
      extractionRules: dump('res/xml/data_extraction_rules.xml'),
      minCode,
      entries,
      dexText: dex.map((d) => readFileSync(join(work, 'aab', d)).toString('latin1')).join('\n'),
    });
    failures.push(...found);
    summary = `${aab}: Wear OS check, ${facts.pkg} versionCode ${facts.code} (${facts.name}), min ${facts.minSdk}, ` +
      `target ${facts.targetSdk}, permissions [${facts.permissions.join(', ')}], ${dex.length} dex`;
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
}

// Run as a command (not when a test imports the checks).
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
