import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const ROOT = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

describe('Android Phase 1 Capacitor packaging & privacy invariants', () => {
  it('fixes app id, origin scheme/hostname, and dark SystemBars in capacitor.config.ts', () => {
    const cfg = read('capacitor.config.ts');
    expect(cfg).toContain("appId: 'org.mouthlife.plaque'");
    expect(cfg).toContain("androidScheme: 'https'");
    expect(cfg).toContain("hostname: 'localhost'");
    expect(cfg).toContain("style: 'DARK'");
    expect(cfg).toContain("insetsHandling: 'native'");
    expect(cfg).toContain("initialViewportFitValueHint: 'cover'");
  });

  it('targets API 36 and keeps bundled audio uncompressed in APK', () => {
    const vars = read('android/variables.gradle');
    expect(vars).toContain('compileSdkVersion = 36');
    expect(vars).toContain('targetSdkVersion = 36');

    const appGradle = read('android/app/build.gradle');
    expect(appGradle).toContain('noCompress');
    for (const ext of ['m4a', 'mp3', 'ogg']) {
      expect(appGradle).toContain(`'${ext}'`);
    }
  });

  it('removes INTERNET, disables Auto Backup, enables predictive back, and declares TTS queries', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toMatch(/android\.permission\.INTERNET"[^>]*tools:node="remove"/);
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(manifest).toContain('android:fullBackupContent="@xml/backup_rules"');
    expect(manifest).toContain('android:enableOnBackInvokedCallback="true"');
    expect(manifest).toContain('android.intent.action.TTS_SERVICE');
    expect(manifest).toContain('android.intent.action.VIEW');

    const rules = read('android/app/src/main/res/xml/data_extraction_rules.xml');
    expect(rules).toContain('<cloud-backup>');
    expect(rules).toContain('<exclude domain="root" />');
    expect(rules).toContain('<device-transfer>');
  });

  it('guards service worker registration against native Capacitor runs', () => {
    const main = read('src/main.ts');
    expect(main).toMatch(/import\.meta\.env\.PROD\s*&&\s*!isNativeApp\(\)/);
  });

  it('routes external links through openExternalUrl after the grown-up gate', () => {
    const gate = read('src/ui/parentGate.ts');
    expect(gate).toContain('askGrownUp(() => openExternalUrl(href))');
  });

  it('hides blob JSON download in native WebView and names Android in public/privacy.html', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toContain("isNativeApp() ? '' : '<button type=\"button\" id=\"btn-download-json\"");

    const privacy = read('public/privacy.html');
    expect(privacy).toContain('Applies to Web, Windows, iOS & Android builds');
  });

  it('enables media playback without user gesture and Range-safe local music serving in MainActivity', () => {
    const activity = read('android/app/src/main/java/org/mouthlife/plaque/MainActivity.java');
    expect(activity).toContain('registerPlugin(MouthLifePlugin.class)');
    expect(activity).toContain('setMediaPlaybackRequiresUserGesture(false)');
    expect(activity).toContain('Partial Content');
    expect(activity).toContain('skipFully');
  });

  it('keeps native TTS strictly on-device and uses FLAG_KEEP_SCREEN_ON + OnBackPressedCallback(false)', () => {
    const plugin = read('android/app/src/main/java/org/mouthlife/plaque/MouthLifePlugin.java');
    expect(plugin).toContain('isNetworkConnectionRequired()');
    expect(plugin).toContain('KEY_FEATURE_NETWORK_SYNTHESIS, "false"');
    expect(plugin).toContain('FLAG_KEEP_SCREEN_ON');
    expect(plugin).toContain('new OnBackPressedCallback(false)');

    const main = read('src/main.ts');
    const shouldIntercept = main.slice(main.indexOf('const shouldInterceptBack'), main.indexOf('const syncBackIntercept'));
    expect(shouldIntercept).toContain('isGraphicsFailureCardOpen()');
    expect(shouldIntercept).toContain('return false');
    expect(main).toContain('backListenerReady');
  });

  it('pauses a running brush on Android Back rather than exiting to Hub', () => {
    const brush = read('src/ui/BrushAlongOverlay.ts');
    expect(brush).toMatch(/handleBackPress\(\): boolean \{[\s\S]*?this\.togglePause\(\);[\s\S]*?\}/);
  });

  it('starts the bundled soundtrack immediately on native launch without waiting for a tap', () => {
    const main = read('src/main.ts');
    expect(main).toContain('sound.startOnNativeLaunch()');
    expect(main).toContain('sound.toggleMute()');
    expect(main).toContain('nudgeBrushOrbit');
    const sound = read('src/engine/audio/SoundEngine.ts');
    expect(sound).toContain('startOnNativeLaunch(): void');
    expect(sound).toContain('toggleMute(): boolean');
  });

  it('first click on speaker button starts audio instead of muting when browser blocked autoplay', async () => {
    const { SoundEngine } = await import('../src/engine/audio/SoundEngine');
    const storage = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    };
    const sound = new SoundEngine(fakeStorage);
    expect(sound.isMuted()).toBe(false);
    // Simulate first tap on the speaker button before Web Audio is running:
    // toggleMute() starts audio rather than muting and forcing a second tap.
    expect(sound.toggleMute()).toBe(false);
    expect(sound.isMuted()).toBe(false);
    // Once AudioContext is running, the next deliberate click mutes and unmutes cleanly.
    (sound as unknown as { ctx: { state: string } }).ctx = { state: 'running' };
    expect(sound.toggleMute()).toBe(true);
    expect(sound.isMuted()).toBe(true);
    expect(sound.toggleMute()).toBe(false);
    expect(sound.isMuted()).toBe(false);
  });

  it('offers Rate and Share in Android Settings only, strictly behind the grown-up gate and without Play Review SDKs', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toContain("const GOOGLE_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=org.mouthlife.plaque';");
    expect(hub).toMatch(/isNativeAndroid\(\)[\s\S]*?id="btn-rate-app"[\s\S]*?id="btn-share-app"[\s\S]*?id="settings-share-feedback"/);
    expect(hub).toMatch(/#btn-rate-app[\s\S]*?askGrownUp\(\(\) => \{\s*if \(!profileIsCurrent\(\)\) return;\s*void openExternalUrl\(GOOGLE_PLAY_STORE_URL\)\.then/);
    expect(hub).toMatch(/#btn-share-app[\s\S]*?askGrownUp\(\(\) => \{\s*if \(!profileIsCurrent\(\)\) return;[\s\S]*?shareNativeText\(shareText, 'MouthLife'\)[\s\S]*?Link copied to clipboard!/);

    const appGradle = read('android/app/build.gradle');
    expect(appGradle).not.toContain('play:review');
  });

  it('reports native bridge success and failure cleanly from openExternalUrl and shareNativeText', async () => {
    vi.resetModules();
    const openExternalUrlMock = vi.fn<(_: { url: string }) => Promise<void>>();
    const shareTextMock = vi.fn<(_: { text: string; title: string }) => Promise<void>>();
    vi.doMock('@capacitor/core', () => ({
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
      },
      registerPlugin: () => ({
        openExternalUrl: openExternalUrlMock,
        shareText: shareTextMock,
      }),
    }));
    try {
      const { openExternalUrl, shareNativeText } = await import('../src/engine/nativePlatform');
      openExternalUrlMock.mockResolvedValueOnce(undefined);
      await expect(openExternalUrl('https://play.google.com/store/apps/details?id=org.mouthlife.plaque')).resolves.toBe(true);
      openExternalUrlMock.mockRejectedValueOnce(new Error('No browser'));
      await expect(openExternalUrl('https://play.google.com/store/apps/details?id=org.mouthlife.plaque')).resolves.toBe(false);

      shareTextMock.mockResolvedValueOnce(undefined);
      await expect(shareNativeText('Hello', 'MouthLife')).resolves.toBe(true);
      shareTextMock.mockRejectedValueOnce(new Error('Restricted profile'));
      await expect(shareNativeText('Hello', 'MouthLife')).resolves.toBe(false);
    } finally {
      vi.doUnmock('@capacitor/core');
      vi.resetModules();
    }
  });

  it('hardens TTS initialization, external URL launch, music range cleanup, and API 35+ styles', () => {
    const plugin = read('android/app/src/main/java/org/mouthlife/plaque/MouthLifePlugin.java');
    expect(plugin).toContain('TtsInitGate<TextToSpeech>');
    expect(plugin).toMatch(/openExternalUrl\(PluginCall call\)[\s\S]*?if \(getActivity\(\) == null\)[\s\S]*?catch \(RuntimeException ex\)/);

    const activity = read('android/app/src/main/java/org/mouthlife/plaque/MainActivity.java');
    expect(activity).toContain('Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM');
    expect(activity).toMatch(/if \(raw != null\)[\s\S]*?raw\.close\(\);/);

    const stylesV35 = read('android/app/src/main/res/values-v35/styles.xml');
    expect(stylesV35).toContain('AppTheme.NoActionBar');
    expect(stylesV35).not.toContain('statusBarColor');
    expect(stylesV35).not.toContain('navigationBarColor');
  });
});
