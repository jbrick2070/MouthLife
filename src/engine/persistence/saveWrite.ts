import { isNativeApp } from '../nativePlatform';

/** Held just for a synchronous read, decision and write. Never held for a timer or a UI prompt. */
export const SAVE_WRITE_LOCK = 'mouthlife-save-write';

// Nested synchronous saves (for example, an event listener writing a preference) share
// the active critical section. A later task must acquire the lock again.
let insideWrite = false;

export function webLocks(): LockManager | null {
  if (typeof window === 'undefined' || isNativeApp()) return null;
  try {
    const locks = window.navigator?.locks;
    return typeof locks?.request === 'function' ? locks : null;
  } catch {
    return null;
  }
}

/**
 * Keep single-Activity and legacy hosts synchronous. On those hosts the save also rechecks the
 * original bytes immediately before a wallet write and verifies the result. Never replay a
 * callback if an observer throws after a write, or bypass a refused lock in another tab.
 */
export function withSaveWrite<T>(write: () => T, refused: () => T): T | Promise<T> {
  if (insideWrite) return write();
  const locks = webLocks();
  if (!locks) return write();
  let started = false;
  try {
    return locks.request(SAVE_WRITE_LOCK, { mode: 'exclusive' }, (lock) => {
      if (!lock) return refused();
      started = true;
      insideWrite = true;
      try { return write(); } finally { insideWrite = false; }
    }).catch((error) => {
      if (started) throw error;
      return refused();
    });
  } catch (error) {
    if (started) throw error;
    return refused();
  }
}
