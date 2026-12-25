// The one time limit for files the game can do without. A request that stalls neither answers nor fails, so
// nothing that must go on may wait for it alone.

/** How long a picture is waited for before what needs it goes on without (ms). */
export const PICTURE_WAIT_MS = 4000;

/**
 * What `load` brings, or null if it is not there within `ms`. A load that fails in time rejects; a later failure
 * is dropped. What still comes afterwards is handed to `late`, which frees it, or keeps it for the next time.
 */
export function inTime<T>(load: Promise<T>, ms: number, late?: (value: T) => void): Promise<T | null> {
  return new Promise((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      resolve(null);
    }, ms);
    load.then(
      (value) => {
        if (over) {
          late?.(value);
          return;
        }
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        if (over) return;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * A thing the game can do without, asked for once and kept whenever it comes: the wait for it ends at the
 * limit, and what comes after that is still here for the next time. One that failed can be asked for again,
 * one still on its way cannot, so nothing is ever loaded twice at the same time.
 */
export class KeptLoad<T> {
  /** The thing, or null before it comes and without it. */
  value: T | null = null;
  /** Whether the wait for it has ended. */
  settled = false;
  private waiting: Promise<void> | null = null;
  private pending = false;

  /** `lateMessage` is reported when the limit passes with the thing still on its way. */
  constructor(private readonly lateMessage: string) {}

  /** `ask` brings the thing or null and never rejects. `first` is waited for outside the limit. */
  load(ask: () => Promise<T | null>, ms: number, first?: () => Promise<unknown>): Promise<void> {
    this.waiting ??= (async () => {
      this.pending = true;
      await first?.();
      await inTime(
        ask().then((value) => {
          this.value = value;
          this.pending = false;
        }),
        ms,
      );
      if (this.pending) console.warn(this.lateMessage);
      this.settled = true;
    })();
    return this.waiting;
  }

  /** True if the last load ended without the thing: the next `load` then asks again. */
  retry(): boolean {
    if (!this.waiting || this.pending || this.value !== null) return false;
    this.waiting = null;
    this.settled = false;
    return true;
  }
}
