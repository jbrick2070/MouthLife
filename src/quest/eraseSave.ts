// The Quest's Erase Save, on the 2D page (docs/quest-plan.md O6). The same steps as the web's Erase
// Save (src/ui/CompanionHubOverlay.ts EraseSaveSteps) and the app's: tap → the grown-up question →
// (right answer) "Tap Again to Erase" → tap → erase. Kept here rather than imported, so the Quest
// bundle does not pull in the web's Home.
//
// What it erases: the Quest save and the copies kept of an unreadable or version-1 save, all under
// QUEST_KEY_PREFIX (SaveSystem.eraseScopedSave through the prefixed storage). Sound settings
// stay, as on the web. The web edition's keys are never touched.

import type { SaveSystem, StorageLike } from '../engine/persistence/SaveSystem';
import { COACH_SUBKEY } from './coach';
import { ACID_RUSH_SUBKEY } from './modes/acidRush';
import { SHELF_SUBKEY } from './places/shelf';
import { prefixedStorage } from './save';

/** Subkeys under `QUEST_KEY_PREFIX` cleared alongside the save by `eraseQuestSave`. */
export const QUEST_ERASED_SUBKEYS: readonly string[] = [COACH_SUBKEY, SHELF_SUBKEY, ACID_RUSH_SUBKEY];

export const QUEST_ERASE_LABEL = 'Erase Save';
export const QUEST_ERASE_CONFIRM_LABEL = 'Tap Again to Erase';
/** "Tap Again to Erase" waits this long for the second tap, then the button goes back. */
export const QUEST_ERASE_CONFIRM_MS = 6000;
/** A tap this soon after the grown-up's answer is the same tap landing on the button, not a second one. */
export const QUEST_ERASE_SETTLE_MS = 600;

/** Returns true once the Quest save, its old copies, and Quest-only subkeys have been erased from storage. */
export function eraseQuestSave(saves: Pick<SaveSystem, 'eraseScopedSave'>, nowMs = Date.now(), storage?: StorageLike | null): boolean {
  const backup: { key: string; value: string }[] = [];
  const store = storage ? prefixedStorage(storage) : null;
  if (store) {
    try {
      for (const key of QUEST_ERASED_SUBKEYS) {
        const value = store.getItem(key);
        if (value === null) continue;
        if (!store.removeItem) return false;
        backup.push({ key, value });
        store.removeItem(key);
        if (store.getItem(key) !== null) throw new Error(`could not remove ${key}`);
      }
    } catch {
      for (const entry of backup) {
        try {
          store.setItem?.(entry.key, entry.value);
        } catch {
          /* best-effort rollback */
        }
      }
      return false;
    }
  }
  const erased = saves.eraseScopedSave(nowMs);
  if (!erased && store) {
    for (const entry of backup) {
      try {
        store.setItem?.(entry.key, entry.value);
      } catch {
        /* best-effort rollback */
      }
    }
  }
  return erased;
}

export class QuestEraseSteps {
  private armed = false;
  private settleUntilMs = 0;
  private expiresAtMs = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly hooks: {
      /** Shows the grown-up question; calls `onPass` only after the right answer. */
      askGrownUp: (onPass: () => void) => void;
      /** Erases the save. Runs on the second tap and never before. */
      erase: () => void;
      /** The words on the button changed. */
      onLabelChanged: () => void;
    },
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** True while the button reads "Tap Again to Erase". */
  isArmed(): boolean {
    return this.armed;
  }

  /** The words on the button right now. */
  label(): string {
    return this.armed ? QUEST_ERASE_CONFIRM_LABEL : QUEST_ERASE_LABEL;
  }

  /** A tap on the button. */
  tap(): void {
    // A suspended tab may receive the tap before the expiry timer runs.
    if (this.armed && this.now() >= this.expiresAtMs) this.putBack();
    if (!this.armed) {
      this.hooks.askGrownUp(() => this.arm());
      return;
    }
    const t = this.now();
    if (t < this.settleUntilMs) {
      this.settleUntilMs = t + QUEST_ERASE_SETTLE_MS;
      return;
    }
    this.putBack();
    this.hooks.erase();
  }

  /** Back to "Erase Save": the wait ran out, a session started, or the erase is starting. */
  putBack(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.armed) return;
    this.armed = false;
    this.hooks.onLabelChanged();
  }

  private arm(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.armed = true;
    const now = this.now();
    this.expiresAtMs = now + QUEST_ERASE_CONFIRM_MS;
    this.settleUntilMs = now + QUEST_ERASE_SETTLE_MS;
    this.timer = setTimeout(() => this.putBack(), QUEST_ERASE_CONFIRM_MS);
    this.hooks.onLabelChanged();
  }
}
