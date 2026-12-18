/**
 * Long work in small pieces, so a running game never stops for it. A job is a generator that yields wherever
 * it may be interrupted; `runInSteps` gives it a couple of milliseconds after each frame, `runNow` does it all
 * at once (tests, or work small enough not to matter).
 */

/** How long a job may hold the main thread between two frames. */
export const STEP_BUDGET_MS = 2;

let line: Promise<void> = Promise.resolve();

/**
 * Waits for a frame of its own: resolves just after a frame has been drawn, and never twice after the same
 * one. Everything that waits here (several files being read at once) shares one slice of work per frame.
 */
export function afterNextFrame(): Promise<void> {
  line = line.then(
    () =>
      new Promise((resolve) => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
        else setTimeout(resolve, 0);
      })
  );
  return line;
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
