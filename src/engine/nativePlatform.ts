import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { WatchErasedArgs, WatchJournalPort, WatchJournalSnapshot } from './persistence/watchImport';

interface GamepadWindowFocus {
  focused: boolean;
  revision: number;
}

export interface NativeFoldFeature {
  x: number;
  y: number;
  width: number;
  height: number;
  state: 'FLAT' | 'HALF_OPENED';
  orientation: 'VERTICAL' | 'HORIZONTAL';
}

export interface NativeFoldLayout {
  folds: NativeFoldFeature[];
  hingeAngle: number | null;
  revision: number;
}

interface MouthLifeAndroidPlugin {
  getAppVersion(): Promise<{ version: string; build: string }>;
  getGamepadWindowFocus(): Promise<GamepadWindowFocus>;
  getFoldLayout(): Promise<NativeFoldLayout>;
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
  // the watch journal (W5): one JSON string each way, read and written by the Java WatchBridge
  watchJournal(options: { json: string }): Promise<{ json: string }>;
  watchAnswered(options: { json: string }): Promise<{ json: string }>;
  watchErased(options: { json: string }): Promise<{ json: string }>;
  watchBindCapture(options: { json: string }): Promise<{ json: string }>;
  watchPushSettings(options: { json: string }): Promise<{ json: string }>;
  addListener(eventName: 'watchRecords', listenerFunc: () => void): Promise<PluginListenerHandle>;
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
    eventName: 'foldLayout',
    listenerFunc: (event: NativeFoldLayout) => void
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
 * Resolves false only when the native intent could not be started (e.g. restricted profile or no browser).
 */
export function openExternalUrl(href: string): Promise<boolean> {
  const bridge = getNativeBridge();
  if (bridge) {
    return bridge
      .openExternalUrl({ url: href })
      .then(() => true)
      .catch(() => false);
  }
  window.open(href, '_blank', 'noopener,noreferrer');
  return Promise.resolve(true);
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
 * Opens Android's share sheet with plain text (ACTION_SEND through the system chooser), used by the
 * grown-up-gated Share button in Settings and by a test build's diary. `title` heads the sheet and
 * is the subject an email app takes. False outside the Android app or when no sheet opened.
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

export function onNativeBackPressed(listener: () => void, onReady?: (registered: boolean) => void): () => void {
  const bridge = getNativeBridge();
  if (!bridge) {
    onReady?.(false);
    return () => {};
  }
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  void bridge
    .addListener('backPressed', listener)
    .then((h) => {
      if (disposed) {
        void h.remove();
        return;
      }
      handle = h;
      onReady?.(true);
    })
    .catch(() => {
      if (!disposed) onReady?.(false);
    });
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

/**
 * Observes Jetpack WindowManager FoldingFeature + Hinge sensor updates on Android foldables.
 * Subscribes before fetching the initial snapshot so no fold transition is missed at launch.
 */
export function onNativeFoldLayoutChanged(listener: (layout: NativeFoldLayout) => void): () => void {
  const bridge = isNativeAndroid() ? getNativeBridge() : null;
  if (!bridge) return () => {};
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  let revision = -1;
  const apply = (state: NativeFoldLayout) => {
    if (
      disposed ||
      !state ||
      !Array.isArray(state.folds) ||
      !Number.isSafeInteger(state.revision) ||
      state.revision <= revision
    ) {
      return;
    }
    revision = state.revision;
    listener({
      folds: state.folds,
      hingeAngle: typeof state.hingeAngle === 'number' && Number.isFinite(state.hingeAngle) ? state.hingeAngle : null,
      revision: state.revision,
    });
  };
  void bridge
    .addListener('foldLayout', apply)
    .then((h) => {
      if (disposed) {
        void h.remove();
        return;
      }
      handle = h;
      return bridge.getFoldLayout?.().then((state) => {
        if (revision < 0 && state) apply(state);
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

/** The plugin's method names as the native bridge reports them (Capacitor's plugin headers). */
function nativeMethods(): Set<string> {
  const headers = (globalThis as { window?: { Capacitor?: { PluginHeaders?: unknown } } }).window?.Capacitor?.PluginHeaders;
  const names = new Set<string>();
  if (!Array.isArray(headers)) return names;
  for (const h of headers as Array<{ name?: unknown; methods?: unknown }>) {
    if (h?.name !== 'MouthLifeAndroid' || !Array.isArray(h.methods)) continue;
    for (const m of h.methods as Array<{ name?: unknown }>) if (typeof m?.name === 'string') names.add(m.name);
  }
  return names;
}

function hasNativeMethods(...names: string[]): boolean {
  if (!isNativeAndroid()) return false;
  const have = nativeMethods();
  return names.every((n) => have.has(n));
}

const JOURNAL_METHODS = ['watchJournal', 'watchAnswered', 'watchErased', 'watchBindCapture'];

/**
 * The Wear OS watch journal (docs/wearos-plan.md §3.4), the native store the phone's watch
 * settlement reads: the Android app from W5 on, and only when its bridge really has the methods, so
 * an older shell, the web and iOS settle as before (erase identity, kept copies, the phone's note).
 */
export function isNativeWatchJournalAvailable(): boolean {
  return hasNativeMethods(...JOURNAL_METHODS) && getNativeBridge() !== null;
}

function parseJson(reply: { json?: unknown } | null | undefined): unknown {
  if (!reply || typeof reply.json !== 'string') throw new Error('watch journal: no reply');
  return JSON.parse(reply.json) as unknown;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readSnapshot(v: unknown): WatchJournalSnapshot {
  if (
    !isRecord(v) ||
    typeof v.eraseId !== 'string' ||
    !Array.isArray(v.seenEraseIds) ||
    !v.seenEraseIds.every((x) => typeof x === 'string') ||
    typeof v.cutoffMs !== 'number' ||
    !Number.isFinite(v.cutoffMs) ||
    typeof v.lastN !== 'number' ||
    !Array.isArray(v.entries) ||
    !v.entries.every((e) => isRecord(e) && typeof e.id === 'string' && typeof e.n === 'number' && typeof e.receivedAtSec === 'number')
  ) {
    throw new Error('watch journal: a snapshot of the wrong shape');
  }
  return v as unknown as WatchJournalSnapshot;
}

/** The watch journal's port, or null on a build without one (the web, iOS, an Android shell before W5). */
export function nativeWatchJournal(): WatchJournalPort | null {
  if (!isNativeWatchJournalAvailable()) return null;
  const bridge = getNativeBridge()!;
  const send = (args: unknown) => ({ json: JSON.stringify(args) });
  return {
    async snapshot() {
      return readSnapshot(parseJson(await bridge.watchJournal({ json: '{}' })));
    },
    async answered(args) {
      const out = parseJson(await bridge.watchAnswered(send(args)));
      if (!isRecord(out) || typeof out.ok !== 'boolean') throw new Error('watch journal: answered reply unreadable');
      return { ok: out.ok };
    },
    async erased(args: WatchErasedArgs) {
      const out = parseJson(await bridge.watchErased(send(args)));
      const result = isRecord(out) ? out.result : undefined;
      if (result !== 'applied' && result !== 'agreed' && result !== 'superseded') throw new Error('watch journal: erased reply unreadable');
      return result;
    },
    async bindCapture(token: string) {
      const out = parseJson(await bridge.watchBindCapture(send({ token })));
      if (!isRecord(out) || typeof out.eraseId !== 'string') throw new Error('watch journal: bind reply unreadable');
      return out.eraseId;
    },
  };
}

/** Calls [listener] whenever the phone's journal has new records from a watch; returns the unsubscribe. */
export function onNativeWatchRecords(listener: () => void): () => void {
  if (!isNativeWatchJournalAvailable()) return () => {};
  const bridge = getNativeBridge()!;
  let disposed = false;
  let handle: PluginListenerHandle | null = null;
  void bridge
    .addListener('watchRecords', () => listener())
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

/** The settings the watch follows (docs/wearos-plan.md §3.3): no `lang` while the phone has none chosen. */
export interface NativeWatchSettings {
  rinse: boolean;
  rinseSec: number;
  lang: string | null;
  voice: boolean;
}

/** Puts the phone's settings for the watch (latest wins); false when there is no journal or it failed. */
export async function pushNativeWatchSettings(settings: NativeWatchSettings): Promise<boolean> {
  if (!hasNativeMethods('watchPushSettings')) return false;
  const bridge = getNativeBridge();
  if (!bridge) return false;
  const wire: Record<string, unknown> = { rinse: settings.rinse, rinseSec: settings.rinseSec };
  if (settings.lang !== null) wire.lang = settings.lang;
  wire.voice = settings.voice;
  try {
    await bridge.watchPushSettings({ json: JSON.stringify(wire) });
    return true;
  } catch {
    return false;
  }
}
