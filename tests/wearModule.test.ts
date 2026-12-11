import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { COACH_LANGUAGES } from '../src/config/brushCoach';

/**
 * The Wear OS module (docs/wearos-plan.md §3.2, §4, §5; slice W0a). A full Android build needs the
 * SDK and a JDK, so the Gradle files are checked by source here; the build itself is in the run log.
 * The two-artifact comparison (`scripts/android-compare-bundles.mjs`) runs for real on hand-made zips.
 */
const ROOT = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const hasTool = (cmd: string): boolean => spawnSync(cmd, ['-v'], { stdio: 'ignore' }).error === undefined;
const canZip = hasTool('zip') && hasTool('unzip');

describe('the :wear module', () => {
  it('is included beside :app, and the toolchain stays on AGP 8.13 / Gradle 8.14.3', () => {
    expect(read('android/settings.gradle')).toMatch(/^include ':wear'$/m);
    expect(read('android/build.gradle')).toContain("classpath 'com.android.tools.build:gradle:8.13.0'");
    expect(read('android/gradle/wrapper/gradle-wrapper.properties')).toContain('gradle-8.14.3-all.zip');
  });

  it('pins minSdk 30, compileSdk 36, targetSdk 36 and its library versions', () => {
    const vars = read('android/wear/versions.gradle');
    expect(vars).toMatch(/wearMinSdk\s*=\s*30\b/);
    expect(vars).toMatch(/wearCompileSdk\s*=\s*36\b/);
    expect(vars).toMatch(/wearTargetSdk\s*=\s*36\b/);
    // every library version is an exact number: no '+', no 'latest.release', no ranges
    const pinned = [...vars.matchAll(/^\s*(\w+Version)\s*=\s*'([^']+)'/gm)];
    expect(pinned.length).toBeGreaterThanOrEqual(6);
    for (const [, name, v] of pinned) expect(v, name).toMatch(/^\d+(\.\d+)+$/);
    const gradle = read('android/wear/build.gradle');
    expect(gradle).not.toMatch(/['"][^'"]*:\+['"]|latest\.(release|integration)/);
    // the Kotlin and Compose compiler plugins: one exact version, in settings.gradle
    const settings = read('android/settings.gradle');
    const kotlin = /id 'org\.jetbrains\.kotlin\.android' version '(\d+\.\d+\.\d+)'/.exec(settings)?.[1];
    expect(kotlin).toBeDefined();
    expect(settings).toContain(`id 'org.jetbrains.kotlin.plugin.compose' version '${kotlin}'`);
  });

  it("shares the phone's applicationId (the Data Layer needs it) under its own namespace", () => {
    const gradle = read('android/wear/build.gradle');
    expect(gradle).toContain('applicationId "org.mouthlife.plaque"');
    expect(gradle).toContain('namespace = "org.mouthlife.plaque.wear"');
    // the watch's version codes live in their own band (§4)
    expect(gradle).toMatch(/versionCode 1000\d{3}/);
  });

  it('declares a watch companion: watch feature, standalone=false, VIBRATE, no INTERNET, no backups', () => {
    const m = read('android/wear/src/main/AndroidManifest.xml');
    expect(m).toContain('<uses-feature android:name="android.hardware.type.watch"');
    expect(m).toMatch(/com\.google\.android\.wearable\.standalone"\s+android:value="false"/);
    expect(m).toContain('android.permission.VIBRATE');
    expect(m).toMatch(/android\.permission\.INTERNET"[^>]*tools:node="remove"/);
    expect(m).toContain('android:allowBackup="false"');
    expect(m).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(m).not.toMatch(/WebView|INTERNET"\s*\/>/);
    expect(read('android/wear/src/main/res/xml/data_extraction_rules.xml'))
      .toBe(read('android/app/src/main/res/xml/data_extraction_rules.xml'));
  });

  it('applies Kotlin and Compose to :wear only; :app stays Java', () => {
    expect(read('android/wear/build.gradle')).toContain("id 'org.jetbrains.kotlin.android'");
    const app = read('android/app/build.gradle');
    expect(app).not.toMatch(/kotlin/i);
    expect(read('android/build.gradle')).not.toMatch(/kotlin/i);
  });

  it('phone release instructions name the :app module (a plain bundleRelease builds :wear too)', () => {
    const plan = read('docs/android-plan.md');
    expect(plan).toContain('./gradlew :app:bundleRelease');
    expect(plan).not.toMatch(/gradlew\s+(bundleRelease|assembleRelease)\b/);
  });
});

describe('the "Brush" Tile and complication (W4b)', () => {
  const m = () => read('android/wear/src/main/AndroidManifest.xml');
  const service = (name: string): string => {
    const at = m().indexOf(`android:name=".shortcut.${name}"`);
    expect(at, name).toBeGreaterThan(0);
    return m().slice(m().lastIndexOf('<service', at), m().indexOf('</service>', at));
  };

  it('declares the Tile service, bound only by the system, with a preview', () => {
    const s = service('BrushTileService');
    expect(s).toContain('android:exported="true"');
    expect(s).toContain('android:permission="com.google.android.wearable.permission.BIND_TILE_PROVIDER"');
    expect(s).toContain('<action android:name="androidx.wear.tiles.action.BIND_TILE_PROVIDER" />');
    expect(s).toContain('android:label="@string/shortcut_brush"');
    expect(s).toMatch(/androidx\.wear\.tiles\.PREVIEW"\s+android:resource="@drawable\/tile_preview"/);
  });

  it('declares the complication service, bound only by the system, never polling', () => {
    const s = service('BrushComplicationService');
    expect(s).toContain('android:exported="true"');
    expect(s).toContain('android:permission="com.google.android.wearable.permission.BIND_COMPLICATION_PROVIDER"');
    expect(s).toContain('<action android:name="android.support.wearable.complications.ACTION_COMPLICATION_UPDATE_REQUEST" />');
    expect(s).toMatch(/SUPPORTED_TYPES"\s+android:value="SHORT_TEXT,SMALL_IMAGE,ICON"/);
    expect(s).toMatch(/UPDATE_PERIOD_SECONDS"\s+android:value="0"/);
  });

  it('adds no permission of its own (the list is W0b\'s, below)', () => {
    for (const name of ['BrushTileService', 'BrushComplicationService']) {
      expect(service(name)).not.toContain('uses-permission');
    }
  });
});

describe('wrist-down running (W0b, docs/wearos-plan.md §16)', () => {
  const m = () => read('android/wear/src/main/AndroidManifest.xml');

  it('asks for exactly these permissions: two normal ones for the short service, one runtime one', () => {
    const perms = [...m().matchAll(/<uses-permission android:name="([^"]+)"/g)].map((x) => x[1]);
    expect(perms).toEqual([
      'android.permission.INTERNET', // removed (tools:node="remove")
      'android.permission.VIBRATE',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
    ]);
    expect(m()).toMatch(/android\.permission\.INTERNET"[^>]*tools:node="remove"/);
    // no foreground-service type permission: shortService needs none (and no Play declaration)
    expect(m()).not.toMatch(/FOREGROUND_SERVICE_[A-Z_]+/);
  });

  it('declares one private short foreground service', () => {
    const at = m().indexOf('android:name=".runtime.BrushRunService"');
    expect(at).toBeGreaterThan(0);
    const s = m().slice(m().lastIndexOf('<service', at), m().indexOf('/>', at));
    expect(s).toContain('android:exported="false"');
    expect(s).toContain('android:foregroundServiceType="shortService"');
    expect([...m().matchAll(/foregroundServiceType=/g)]).toHaveLength(1);
  });
});

describe('the isolated QA identity (§5)', () => {
  it('is read by both modules', () => {
    expect(read('android/app/build.gradle')).toContain("apply from: '../qa-identity.gradle'");
    expect(read('android/wear/build.gradle')).toContain("apply from: '../qa-identity.gradle'");
  });

  it('adds a suffix to debug builds only, and refuses any release task while it is set', () => {
    const qa = read('android/qa-identity.gradle');
    expect(qa).toContain("findProperty('mouthlifeQaId')");
    expect(qa).toMatch(/debug\s*\{[^}]*applicationIdSuffix/s);
    expect(qa).toMatch(/release/i);
    expect(qa).toContain('GradleException');
    // only a lower-case name ending in "qa", so it can never be the production id
    expect(qa).toContain('[a-z]+qa');
  });
});

describe.skipIf(!canZip)('android-compare-bundles.mjs', () => {
  const dirs: string[] = [];
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

  const makeZip = (files: Record<string, string>): string => {
    const dir = mkdtempSync(join(tmpdir(), 'mouthlife-cmp-'));
    dirs.push(dir);
    const src = join(dir, 'src');
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(join(src, rel, '..'), { recursive: true });
      writeFileSync(join(src, rel), text);
    }
    const out = join(dir, 'b.aab');
    const r = spawnSync('zip', ['-q', '-r', out, '.'], { cwd: src });
    expect(r.status).toBe(0);
    return out;
  };
  const compare = (a: string, b: string) => spawnSync(process.execPath,
    [join(ROOT, 'scripts', 'android-compare-bundles.mjs'), a, b], { encoding: 'utf8' });

  const base = { 'base/dex/classes.dex': 'dex', 'base/manifest/AndroidManifest.xml': 'm', 'base/assets/public/index.html': 'i' };

  it('passes two bundles with the same entries, signatures aside', () => {
    const a = makeZip({ ...base, 'META-INF/UPLOAD.SF': 'one', 'META-INF/UPLOAD.RSA': 'one' });
    const b = makeZip({ ...base, 'META-INF/UPLOAD.SF': 'two', 'META-INF/UPLOAD.RSA': 'two' });
    const r = compare(a, b);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/identical: 3 entries compared/);
  });

  it('fails on a changed, an added or a removed entry, naming each', () => {
    const a = makeZip(base);
    const b = makeZip({ ...base, 'base/dex/classes.dex': 'other', 'base/dex/classes2.dex': 'new' });
    const r = compare(a, b);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('changed: base/dex/classes.dex');
    expect(r.stdout).toContain('only in after: base/dex/classes2.dex');
    const c = compare(b, a);
    expect(c.stdout).toContain('only in before: base/dex/classes2.dex');
  });

  it('exits 2 without two existing files', () => {
    expect(compare('/nonexistent/a.aab', '/nonexistent/b.aab').status).toBe(2);
  });
});

describe('the watch fixture and the Wear OS copy table (§3.5)', () => {
  it('has every section Swift writes', () => {
    const f = JSON.parse(read('tests/fixtures/watchRitual.json'));
    for (const k of ['timings', 'ritual', 'phase', 'session', 'codec', 'copy']) expect(f, k).toHaveProperty(k);
    // the coach's ten languages, in the same order as the web's and Swift's lists
    expect(f.copy.languages).toEqual(['en', 'es', 'fr', 'ja', 'zh', 'zh-Hant', 'zh-HK', 'ko', 'pt', 'de']);
    expect(f.copy.languages).toEqual([...COACH_LANGUAGES]);
  });

  it('WatchCopyTable.kt is what scripts/wear-copy.mjs writes from the fixture', () => {
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'wear-copy.mjs'), '--check'], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it("the Tile's and complication's picker names are the fixture's \"Brush\", one file per watch locale", () => {
    const f = JSON.parse(read('tests/fixtures/watchRitual.json'));
    const dirs: Record<string, string> = {
      en: 'values', es: 'values-es', fr: 'values-fr', ja: 'values-ja', zh: 'values-zh',
      'zh-Hant': 'values-b+zh+Hant', 'zh-HK': 'values-zh-rHK', ko: 'values-ko', pt: 'values-pt', de: 'values-de',
    };
    expect(Object.keys(dirs)).toEqual(f.copy.languages);
    for (const [lang, dir] of Object.entries(dirs)) {
      const xml = read(`android/wear/src/main/res/${dir}/wear_copy.xml`);
      expect(xml, lang).toContain('GENERATED by scripts/wear-copy.mjs');
      expect(xml, lang).toContain(`<string name="shortcut_brush">${f.copy.watchWords[lang].brush}</string>`);
    }
    // the brand is not translated, so the per-locale folders never ask for it
    expect(read('android/wear/src/main/res/values/strings.xml')).toContain('<string name="app_name" translatable="false">MouthLife</string>');
  });

  it('keeps ritual/ and session/ free of Android imports', () => {
    for (const f of ['ritual/WatchRitual.kt', 'ritual/BrushPhase.kt', 'ritual/WatchCodec.kt', 'ritual/WatchCopy.kt',
      'ritual/WatchCopyTable.kt', 'ritual/CoachLanguage.kt', 'ritual/WatchTimings.kt', 'session/WatchSession.kt']) {
      expect(read(`android/wear/src/main/java/org/mouthlife/plaque/wear/${f}`), f).not.toMatch(/^import android/m);
    }
  });
});

describe('the watch transport (W5, docs/wearos-plan.md §3.3 and §3.4)', () => {
  const phone = () => read('android/app/src/main/AndroidManifest.xml');

  it('gives the phone one listener service for brush items and the watch capability, and no permission', () => {
    const p = phone();
    const at = p.indexOf('android:name=".watch.WatchListenerService"');
    expect(at).toBeGreaterThan(0);
    const s = p.slice(p.lastIndexOf('<service', at), p.indexOf('</service>', at));
    expect(s).toContain('com.google.android.gms.wearable.DATA_CHANGED');
    expect(s).toMatch(/android:pathPrefix="\/mouthlife\/brush\/"/);
    expect(s).toContain('com.google.android.gms.wearable.CAPABILITY_CHANGED');
    expect(s).toMatch(/android:path="\/mouthlife_watch"/);
    expect(s).not.toContain('uses-permission');
    expect([...p.matchAll(/<service\b/g)]).toHaveLength(1);
    // the phone's permissions are as before: VIBRATE, and INTERNET removed
    expect([...p.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((x) => x[1])).toEqual([
      'android.permission.INTERNET',
      'android.permission.VIBRATE',
    ]);
  });

  it('has each app advertise its capability to the other', () => {
    expect(read('android/app/src/main/res/values/wear.xml')).toMatch(/android_wear_capabilities[\s\S]*<item>mouthlife_phone<\/item>/);
    expect(read('android/wear/src/main/res/values/wear.xml')).toMatch(/android_wear_capabilities[\s\S]*<item>mouthlife_watch<\/item>/);
  });

  it('pins play-services-wearable at one version for both apps', () => {
    const pin = /playServicesWearableVersion = '([^']+)'/;
    expect(read('android/variables.gradle').match(pin)?.[1]).toBe('20.0.1');
    expect(read('android/wear/versions.gradle').match(pin)?.[1]).toBe('20.0.1');
    expect(read('android/app/build.gradle')).toContain('com.google.android.gms:play-services-wearable:$playServicesWearableVersion');
  });

  it('keeps the shell settings receiver in debug builds only', () => {
    expect(existsSync(join(ROOT, 'android/wear/src/main/java/org/mouthlife/plaque/wear/qa'))).toBe(false);
    expect(existsSync(join(ROOT, 'android/wear/src/debug/java/org/mouthlife/plaque/wear/qa/QaPhoneSettingsReceiver.kt'))).toBe(true);
    expect(read('android/wear/src/main/AndroidManifest.xml')).not.toContain('QaPhoneSettingsReceiver');
    // and the shell's stand-in for the phone's answer (W8, Play screenshots), likewise
    expect(existsSync(join(ROOT, 'android/wear/src/debug/java/org/mouthlife/plaque/wear/qa/QaPhoneAckReceiver.kt'))).toBe(true);
    expect(read('android/wear/src/main/AndroidManifest.xml')).not.toContain('QaPhoneAckReceiver');
    expect(read('android/wear/src/debug/AndroidManifest.xml')).toMatch(/QaPhoneAckReceiver"\s+android:exported="true"\s+android:permission="android\.permission\.DUMP"/);
  });
});
