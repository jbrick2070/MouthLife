/**
 * The Windows Store app's note that a newer version is in the Microsoft Store (owner, 2026-12-18):
 * "MouthLife 1.0.6 is in the Microsoft Store", with Update and a close button, in Home's notice spot
 * under the top bar (where the brush reminder shows).
 *
 * Only the Microsoft Store package shows it. Its host (windows/main.cjs) asks the website at most
 * once a day which version is live in the Store and answers the game at its own address,
 * `app://mouthlife/~host/store-update`. Everywhere else the game never asks: the website and the
 * Android app are not on `app://mouthlife`, and the host of the NSIS QA build or a scratch package
 * answers with no version. Update asks the grown-up question first, like every link that leaves the
 * game, then opens the Store page through the host, which allows it from windows/outbound.json in
 * the Store package only. The close button waves that version away on this PC (localStorage, never
 * the save or a Sync Code); a later version shows again. Any error is silent.
 *
 * The Mac app has its own note (StoreUpdateNotice.swift), which compares versions the same way.
 */
import { openExternalUrl } from '../engine/nativePlatform';
import { askGrownUp } from './parentGate';

/** Where the Windows host answers `{ "version": "1.0.6" }` (or `null`). */
export const STORE_UPDATE_HOST_URL = 'app://mouthlife/~host/store-update';
/** The game's page in the Microsoft Store app (MouthLife: Brush & Play, 9PJQC97W6XFQ). */
export const MICROSOFT_STORE_PAGE = 'ms-windows-store://pdp/?productid=9PJQC97W6XFQ';
/** The version waved away, on this PC only. */
export const STORE_UPDATE_DISMISSED_KEY = 'mouthlife.storeUpdate.dismissed';

/** A version's numbers ("1.0.6" -> [1, 0, 6]), or null: one to four numbers of up to five digits. */
export function versionParts(text: unknown): number[] | null {
  return typeof text === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(text) ? text.split('.').map(Number) : null;
}

/** True when `candidate` is higher, number by number; a missing number is 0 (1.0.5 = 1.0.5.0). */
export function isNewerVersion(candidate: unknown, current: unknown): boolean {
  const a = versionParts(candidate);
  const b = versionParts(current);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** True only in the Windows app, whose page the Electron host serves from `app://mouthlife`. */
export function isWindowsAppPage(where: Pick<Location, 'protocol' | 'host'> | undefined = globalThis.location): boolean {
  return where?.protocol === 'app:' && where.host === 'mouthlife';
}

type NoteStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): NoteStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function dismissedVersion(storage: NoteStorage | null): string | null {
  try {
    return storage?.getItem(STORE_UPDATE_DISMISSED_KEY) ?? null;
  } catch {
    return null;
  }
}

/** The version on Home's note, or null. */
let offered: string | null = null;
let asked = false;

export interface StoreUpdateDeps {
  where?: Pick<Location, 'protocol' | 'host'>;
  fetch?: (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>;
  storage?: NoteStorage | null;
}

/**
 * Asks the Windows host once per launch whether the Store has a newer version; `onFound` runs only
 * if it has one that was not waved away. Does nothing outside the Windows app.
 */
export async function findStoreUpdate(onFound: () => void, deps: StoreUpdateDeps = {}): Promise<void> {
  const where = 'where' in deps ? deps.where : globalThis.location;
  const fetchFn = deps.fetch ?? (typeof fetch === 'function' ? fetch : undefined);
  if (asked || !isWindowsAppPage(where) || !fetchFn) return;
  asked = true;
  try {
    const response = await fetchFn(STORE_UPDATE_HOST_URL, { cache: 'no-store' });
    if (!response.ok) return;
    const version: unknown = ((await response.json()) as { version?: unknown } | null)?.version;
    if (typeof version !== 'string' || !versionParts(version)) return;
    const dismissed = dismissedVersion('storage' in deps ? deps.storage ?? null : defaultStorage());
    if (versionParts(dismissed) && !isNewerVersion(version, dismissed)) return;
    offered = version;
    onFound();
  } catch {
    // Offline, an old host, anything: no note.
  }
}

/** Home's note, or '' when there is nothing to say. The version is digits and dots only. */
export function storeUpdateHtml(version: string | null = offered): string {
  if (!version || !versionParts(version)) return '';
  return `<div class="store-update-note ui-interactive">
      <span class="store-update-text">MouthLife ${version} is in the Microsoft Store</span>
      <span class="store-update-actions">
        <button type="button" id="btn-store-update" class="btn btn-sm btn-primary" title="Opens the Microsoft Store.">Update</button>
        <button type="button" id="btn-store-update-dismiss" class="btn btn-sm btn-icon store-update-close" aria-label="Not Now" title="Not Now"><span aria-hidden="true">×</span></button>
      </span>
    </div>`;
}

/** Update: the grown-up question, then the Store page (through the host's allow-list). */
export function openStoreUpdatePage(): void {
  askGrownUp(() => void openExternalUrl(MICROSOFT_STORE_PAGE), 'Opens the Microsoft Store.');
}

/** The close button: this version is not mentioned again on this PC. */
export function dismissStoreUpdate(storage: NoteStorage | null = defaultStorage()): void {
  if (offered) {
    try {
      storage?.setItem(STORE_UPDATE_DISMISSED_KEY, offered);
    } catch {
      // Storage refused: the note still goes for this launch.
    }
  }
  offered = null;
}

/** Tests only: forget what this launch asked and found. */
export function resetStoreUpdateForTests(): void {
  offered = null;
  asked = false;
}
