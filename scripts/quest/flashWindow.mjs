/**
 * Pure sliding-window flash reversal counter (W3C XAUR: strictly fewer than 3 reversals in any 1 s window).
 * Uses `minDelta = 12` (~4.7% luminance swing, >2x stricter than WCAG 2.3.1's 10% flash threshold)
 * over true box-averaged 8x8 region means.
 * Requires >= 12 samples spanning >= 0.95 s, median consecutive spacing <= 0.165 s, and max gap <= 0.35 s.
 */
export function maxReversalsInWindow(samples, timesSec, windowSec = 1, minDelta = 12, maxStepSec = 0.165, maxGapSec = 0.35) {
  let worstRev = 0;
  const cells = samples[0]?.length ?? 0;
  for (let cell = 0; cell < cells; cell++) {
    let dir = 0;
    let prev = samples[0]?.[cell] ?? 0;
    const revTimes = [];
    for (let i = 1; i < samples.length; i++) {
      const delta = samples[i][cell] - prev;
      if (Math.abs(delta) < minDelta) {
        if ((dir > 0 && samples[i][cell] > prev) || (dir < 0 && samples[i][cell] < prev)) prev = samples[i][cell];
        continue;
      }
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
  const steps = [];
  for (let i = 1; i < timesSec.length; i++) steps.push(timesSec[i] - timesSec[i - 1]);
  const sortedSteps = [...steps].sort((a, b) => a - b);
  const medianStep = sortedSteps.length ? sortedSteps[Math.floor(sortedSteps.length / 2)] : Infinity;
  const spanSec = timesSec.length >= 2 ? timesSec[timesSec.length - 1] - timesSec[0] : 0;
  const adequateSampling =
    samples.length >= 12 &&
    timesSec.length === samples.length &&
    steps.every((d) => d > 0 && d <= maxGapSec) &&
    medianStep <= maxStepSec &&
    spanSec >= 0.95;
  return { worstRev, adequateSampling };
}
