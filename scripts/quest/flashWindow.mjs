/**
 * Pure sliding-window flash reversal counter (W3C XAUR: strictly fewer than 3 reversals in any 1 s window).
 * Uses `minDelta = 10` (~3.9% luminance swing, >2.5x stricter than WCAG 2.3.1's 10% flash threshold)
 * so tiny single-particle/antialiasing shifts are ignored while real flashes are caught.
 * Rejects coarse or under-sampled captures (at least 12 samples, consecutive spacing <= 0.101 s).
 */
export function maxReversalsInWindow(samples, timesSec, windowSec = 1, minDelta = 10, maxStepSec = 0.101) {
  let worstRev = 0;
  const cells = samples[0]?.length ?? 0;
  for (let cell = 0; cell < cells; cell++) {
    let dir = 0;
    let prev = samples[0]?.[cell] ?? 0;
    const revTimes = [];
    for (let i = 1; i < samples.length; i++) {
      const delta = samples[i][cell] - prev;
      if (Math.abs(delta) < minDelta) continue;
      const nextDir = delta > 0 ? 1 : -1;
      if (dir !== 0 && nextDir !== dir) {
        const t = timesSec[i];
        revTimes.push(t);
        while (revTimes.length && t - revTimes[0] >= windowSec) revTimes.shift();
        if (revTimes.length > worstRev) worstRev = revTimes.length;
      }
      dir = nextDir;
      prev = samples[i][cell];
    }
  }
  const adequateSampling =
    samples.length >= 12 &&
    timesSec.length === samples.length &&
    timesSec.every((t, i) => i === 0 || (t > timesSec[i - 1] && t - timesSec[i - 1] <= maxStepSec));
  return { worstRev, adequateSampling };
}
