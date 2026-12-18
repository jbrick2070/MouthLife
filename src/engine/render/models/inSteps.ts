/**
 * Long work in small pieces, so a running game never stops for it. A job is a generator that yields wherever
 * it may be interrupted; `runInSteps` gives it a couple of milliseconds after each frame, `runNow` does it all
 * at once (tests, or work small enough not to matter).
 */

/** How long a job may hold the main thread between two frames. */
export const STEP_BUDGET_MS = 2;

/** Waits until the next frame has been drawn, so one slice of work is done per frame at most. */
export function afterNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 0);
  });
}

export function runNow<T>(job: Generator<void, T>): T {
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

/**
 * Runs a job over as many frames as it needs. `wanted` is asked after every wait: once it says no, the job is
 * ended (its `finally` blocks run) and the answer is null.
 */
export async function runInSteps<T>(
  job: Generator<void, T>,
  wanted: () => boolean = () => true,
  nextFrame: () => Promise<void> = afterNextFrame
): Promise<T | null> {
  for (;;) {
    await nextFrame();
    if (!wanted()) {
      job.return(undefined as T);
      return null;
    }
    const start = performance.now();
    do {
      const step = job.next();
      if (step.done) return step.value;
    } while (performance.now() - start < STEP_BUDGET_MS);
  }
}
