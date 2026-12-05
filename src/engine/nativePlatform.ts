import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { WatchJournalPort } from './persistence/watchImport';

interface GamepadWindowFocus {
  focused: boolean;
  revision: number;
}

interface MouthLifeAndroidPlugin {
  getAppVersion(): Promise<{ version: string; build: string }>;
  getGamepadWindowFocus(): Promise<GamepadWindowFocus>;
  ttsGetLocalLanguages(): Promise<{ ready: boolean; languages: string[] }>;
  ttsSpeak(options: {
    text: string;
    lang: string;
    volume: number;
    rate: number;
    pitch: number;
    utteranceId: string;
  }): Promise<{ spoken: boolean }>;
  ttsStop(): Promise<void>;
  setKeepScreenOn(options: { enabled: boolean }): Promise<void>;
  openExternalUrl(options: { url: string }): Promise<void>;
  setBackInterceptEnabled(options: { enabled: boolean }): Promise<void>;
  moveTaskToBack(): Promise<void>;
  hapticImpact(options: { strength01: number; durationMs: number }): Promise<void>;
  shareText(options: { text: string; title: string }): Promise<void>;
  addListener(
    eventName: 'backPressed',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'appLifecycle',
    listenerFunc: (event: { active: boolean }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'gamepadWindowFocus',
    listenerFunc: (event: GamepadWindowFocus) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'ttsReady',
    listenerFunc: (event: { ready: boolean; languages: string[] }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'ttsUtterance',
    listenerFunc: (event: { utteranceId: string; state: 'done' | 'error' | 'stop' }) => void
  ): Promise<PluginListenerHandle>;
}

let cachedBridge: MouthLifeAndroidPlugin | null = null;

function getNativeBridge(): MouthLifeAndroidPlugin | null {
  if (!isNativeApp()) return null;
  if (!cachedBridge) {
    cachedBridge = registerPlugin<MouthLifeAndroidPlugin>('MouthLifeAndroid');
  }
  return cachedBridge;
}

/** True when running inside the Capacitor native shell (Android app), false in web browsers & tests. */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** True when running inside the Capacitor Android app specifically. */
export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

let androidVersion: Promise<{ version: string; build: string } | null> | undefined;

/** Settings uses the installed Android package version, independent of the bundled web app. */
export function readAndroidAppVersion(): Promise<{ version: string; build: string } | null> {
  const bridge = isNativeAndroid() ? getNativeBridge() : null;
  if (!bridge) return Promise.resolve(null);
  return (androidVersion ??= bridge.getAppVersion().catch(() => null));
}

/**
 * Opens an approved outbound URL (only called after the grown-up gate passes).
 * On Android native, hands it to the phone's browser via ACTION_VIEW; on web, uses window.open.
 */
export function openExternalUrl(href: string): void {
  const bridge = getNativeBridge();
  if (bridge) {
    void bridge.openExternalUrl({ url: href }).catch(() => {});
    return;
  }
  window.open(href, '_blank', 'noopener,noreferrer');
}

/** Keeps the screen awake via native FLAG_KEEP_SCREEN_ON during brushing and finales. */
export function setNativeKeepScreenOn(enabled: boolean): void {
  void getNativeBridge()?.setKeepScreenOn({ enabled }).catch(() => {});
}

/** Subtle phone haptics on Android (never runs on web or desktop browsers). */
export function triggerNativeHaptic(strength01: number, durationMs: number): void {
  void getNativeBridge()?.hapticImpact({ strength01, durationMs }).catch(() => {});
}

/**
 * Controls whether Android's OnBackPressedCallback intercepts Back.
 * False on Home with nothing open so Android 16 plays the native predictive back-to-home gesture.
 */
let lastBackIntercept: boolean | null = null;

export function setNativeBackIntercept(enabled: boolean): void {
  // Asked on every change to the page (about ten times a second in a stage); only a change of
  // value crosses to Android (agy review BUG-20).
  if (enabled === lastBackIntercept) return;
  lastBackIntercept = enabled;
  void getNativeBridge()?.setBackInterceptEnabled({ enabled }).catch(() => {
    lastBackIntercept = null; // not delivered: the next call tries again
  });
}

/**
 * Opens Android's share sheet with plain text (ACTION_SEND through the system chooser): a test
 * build's diary, which the tester then sends where they choose. `title` heads the sheet and is the
 * subject an email app takes. False outside the Android app or when no sheet opened.
 */
export function shareNativeText(text: string, title: string): Promise<boolean> {
  const bridge = getNativeBridge();
  if (!bridge) return Promise.resolve(false);
  return bridge
    .shareText({ text, title })
    .then(() => true)
    .catch(() => false);
}

/** Moves the Android app to the background when Back is pressed on Home with nothing left to close. */
export function moveNativeAppToBack(): void {
  void getNativeBridge()?.moveTaskToBack().catch(() => {});
}

export function onNativeBackPressed(listener: () => void): () => void {
  const bridge = getNativeBridge();
  if (!bridge) return () => {};
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  void bridge
    .addListener('backPressed', listener)
    .then((h) => {
      if (disposed) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    disposed = true;
    void handle?.remove();
  };
}

export function onNativeLifecycleChanged(listener: (active: boolean) => void): () => void {
  const bridge = getNativeBridge();
  if (!bridge) return () => {};
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  void bridge
    .addListener('appLifecycle', (ev) => listener(Boolean(ev?.active)))
    .then((h) => {
      if (disposed) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    disposed = true;
    void handle?.remove();
  };
}

/** Listen before requesting the baseline so a startup focus change cannot fall between them. */
export function onNativeGamepadWindowFocusChanged(listener: (focused: boolean) => void): () => void {
  const bridge = isNativeAndroid() ? getNativeBridge() : null;
  if (!bridge) return () => {};
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  let revision = -1;
  const apply = (state: GamepadWindowFocus) => {
    if (disposed || typeof state?.focused !== 'boolean' ||
        !Number.isSafeInteger(state.revision) || state.revision <= revision) return;
    revision = state.revision;
    listener(state.focused);
  };
  void bridge
    .addListener('gamepadWindowFocus', apply)
    .then((h) => {
      if (disposed) {
        void h.remove();
        return;
      }
      handle = h;
      // Once events have started, keep their ordered edges. A snapshot can only initialize them.
      return bridge.getGamepadWindowFocus().then((state) => {
        if (revision < 0) apply(state);
      });
    })
    .catch(() => {});
  return () => {
    disposed = true;
    void handle?.remove();
  };
}

export function getNativeLocalTtsLanguages(): Promise<{ ready: boolean; languages: string[] }> {
  const bridge = getNativeBridge();
  if (!bridge) return Promise.resolve({ ready: false, languages: [] });
  return bridge.ttsGetLocalLanguages().catch(() => ({ ready: false, languages: [] }));
}

export function speakNativeTts(options: {
  text: string;
  lang: string;
  volume: number;
  rate: number;
  pitch: number;
  utteranceId: string;
}): Promise<{ spoken: boolean }> {
  const bridge = getNativeBridge();
  if (!bridge) return Promise.resolve({ spoken: false });
  return bridge.ttsSpeak(options).catch(() => ({ spoken: false }));
}

export function stopNativeTts(): void {
  void getNativeBridge()?.ttsStop().catch(() => {});
}

export function onNativeTtsReady(listener: (languages: string[]) => void): () => void {
  const bridge = getNativeBridge();
  if (!bridge) return () => {};
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  void bridge
    .addListener('ttsReady', (ev) => {
      if (ev?.ready && Array.isArray(ev.languages)) listener(ev.languages);
    })
    .then((h) => {
      if (disposed) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    disposed = true;
    void handle?.remove();
  };
}

export function onNativeTtsUtterance(
  listener: (event: { utteranceId: string; state: 'done' | 'error' | 'stop' }) => void
): () => void {
  const bridge = getNativeBridge();
  if (!bridge) return () => {};
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  void bridge
    .addListener('ttsUtterance', listener)
    .then((h) => {
      if (disposed) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    disposed = true;
    void handle?.remove();
  };
}

/**
 * The Wear OS watch journal (docs/wearos-plan.md §3.4), the native store the phone's watch
 * settlement reads. W5 adds it to the Android plugin and wires it here; until then no build has
 * one, and the settlement runs as on the web (erase identity, kept copies, the phone's note).
 */
export function isNativeWatchJournalAvailable(): boolean {
  return false;
}

/** The watch journal's port, or null on a build without one (every build before W5). */
export function nativeWatchJournal(): WatchJournalPort | null {
  return null;
}
