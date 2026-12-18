// C8: Per-frame hot-path allocation counter (active under TEST_HOOKS only; tree-shaken from shipping builds).
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';

let active = false;
let total = 0;
const bySite: Record<string, number> = Object.create(null);

export interface AllocProbeResult {
  readonly frames: number;
  readonly total: number;
  readonly bySite: Record<string, number>;
}

/** Records one heap allocation at an instrumented hot-loop site while the probe is active. */
export function countAlloc(name: string): void {
  if (!TEST_HOOKS || !active) return;
  total++;
  bySite[name] = (bySite[name] ?? 0) + 1;
}

export function startAllocProbe(): void {
  if (!TEST_HOOKS) return;
  total = 0;
  for (const key of Object.keys(bySite)) delete bySite[key];
  active = true;
}

export function stopAllocProbe(frames: number): AllocProbeResult {
  active = false;
  return { frames, total, bySite: { ...bySite } };
}
