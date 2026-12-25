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
