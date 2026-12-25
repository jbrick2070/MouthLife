// The bookkeeping of the warm-up chain (main.ts startPrewarm): which assets fell back, and the time limit.

/**
 * An asset the warm-up waits for ends one of two ways: loaded, or fallen back. A fallback is remembered,
 * so the chain goes on to its later steps and never asks for the same file again until `retry()`.
 */
export class PrewarmAssets<Name extends string = string> {
  private readonly fallen = new Set<Name>();
  private run = 0;

  isFallback(name: Name): boolean {
    return this.fallen.has(name);
  }

  get anyFallback(): boolean {
    return this.fallen.size > 0;
  }

  /** A new warm-up may ask for the fallen files again. A load the last one still waits for no longer counts. */
  retry(): void {
    this.run++;
    this.fallen.clear();
  }

  /** Calls `resume` when the load ends, either way; a failure is reported and marks the asset first. */
  wait<T>(name: Name, load: Promise<T>, resume: (value: T | null) => void, report: (err: unknown) => void): void {
    const run = this.run;
    void load.then((value) => {
      if (run === this.run) resume(value);
    }, (err: unknown) => {
      if (run !== this.run) return;
      this.fallen.add(name);
      report(err);
      resume(null);
    });
  }
}

/** A time limit that stands still while nobody is there: headset off or in its menu. */
export class AwayDeadline {
  private leftMs = 0;
  private sinceMs = 0;
  private away = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private expire: (() => void) | null = null;

  constructor(private readonly totalMs: number, private readonly now: () => number = () => performance.now()) {}

  /** Runs `onExpire` once the time left is used up. `fresh` gives the whole limit again. */
  arm(fresh: boolean, onExpire: () => void): void {
    this.cancel();
    if (fresh || this.leftMs <= 0) this.leftMs = this.totalMs;
    this.expire = onExpire;
    this.run();
  }

  setAway(away: boolean): void {
    if (away === this.away) return;
    if (away) this.hold();
    this.away = away;
    if (!away) this.run();
  }

  /** Stops the clock; what is left stays for a later `arm(false, …)`. */
  cancel(): void {
    this.hold();
    this.expire = null;
  }

  private run(): void {
    if (this.away || this.expire === null || this.timer !== null) return;
    this.sinceMs = this.now();
    this.timer = setTimeout(() => {
      const expire = this.expire;
      this.timer = null;
      this.expire = null;
      this.leftMs = 0;
      expire?.();
    }, Math.max(1, this.leftMs));
  }

  private hold(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.leftMs = Math.max(1, this.leftMs - (this.now() - this.sinceMs));
  }
}
