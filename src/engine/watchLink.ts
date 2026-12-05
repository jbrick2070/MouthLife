import { mouthwashDurationSec, type CoachLanguage } from '../config/brushCoach';
import { MOUTHWASH_STYLE_KEY, onPacerPrefsChanged, readIncludeRinse } from './persistence/pacerPrefs';

/**
 * How the page joins the phone's watch journal (docs/wearos-plan.md §3.4 item 3, W5): the records
 * listener goes in before the settlement's first snapshot, and each `watchRecords` event and each
 * return to the app drains; and the watch's settings follow the phone's (§3.3: the rinse step, its
 * length, the coach language and the voice switch; one item, latest wins). Builds without the
 * journal (the web, iOS) only start the settlement, as before.
 */

/** The settings the watch follows, as the phone's bridge takes them (`lang` null: the watch's own). */
export interface WatchSettingsWire {
  rinse: boolean;
  rinseSec: number;
  lang: CoachLanguage | null;
  voice: boolean;
}

/** The voice coach as the settings read it. */
export interface WatchSettingsVoice {
  getLanguage(): CoachLanguage;
  isEnabled(): boolean;
}

/** The phone's current settings for the watch. */
export function readWatchSettings(voice: WatchSettingsVoice): WatchSettingsWire {
  let style: string | null = null;
  try {
    style = window.localStorage.getItem(MOUTHWASH_STYLE_KEY);
  } catch {
    // storage blocked: the default length
  }
  return {
    rinse: readIncludeRinse(),
    rinseSec: mouthwashDurationSec(style === 'quick30s' ? 'quick30s' : 'totalCare60s'),
    lang: voice.getLanguage(),
    voice: voice.isEnabled(),
  };
}

/**
 * Pushes the settings when they differ from the last ones the bridge took: once per change, and
 * again after a push that failed. Checks asked for while one runs are folded into it.
 */
export class WatchSettingsPush {
  private sent: string | null = null;
  private running: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly read: () => WatchSettingsWire,
    private readonly push: (settings: WatchSettingsWire) => Promise<boolean>
  ) {}

  check(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    const run = async (): Promise<void> => {
      do {
        this.again = false;
        const settings = this.read();
        const key = JSON.stringify(settings);
        if (key === this.sent) continue;
        if (await this.push(settings)) this.sent = key;
      } while (this.again);
    };
    this.running = run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Resolves once no push is under way. */
  settled(): Promise<void> {
    return this.running ?? Promise.resolve();
  }

  /** Checks again whenever a pacer setting changes on this page; returns the unsubscribe. */
  listen(): () => void {
    return onPacerPrefsChanged(() => void this.check());
  }
}

export interface WatchLinkOptions {
  settlement: { start(): Promise<unknown>; drain(): Promise<unknown> };
  /** The journal's records event (`onNativeWatchRecords`), or null on a build without the journal. */
  onRecords: ((listener: () => void) => () => void) | null;
  /** The app's return to the front (`onNativeLifecycleChanged`). */
  onLifecycle: (listener: (active: boolean) => void) => () => void;
  /** The settings push (only with the journal). */
  settings?: WatchSettingsPush;
}

/** Starts the watch settlement; with the journal, listens first and pushes the settings after. */
export async function startWatchLink(options: WatchLinkOptions): Promise<void> {
  const { settlement, onRecords, onLifecycle, settings } = options;
  if (!onRecords) {
    await settlement.start();
    return;
  }
  onRecords(() => void settlement.drain());
  onLifecycle((active) => {
    if (!active) return;
    void settlement.drain();
    void settings?.check();
  });
  settings?.listen();
  await settlement.start();
  await settings?.check();
}
