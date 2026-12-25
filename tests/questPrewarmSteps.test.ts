import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AwayDeadline, PrewarmAssets } from '../src/quest/stage/prewarmSteps';

const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

/** The warm-up's shape: one step per asset, run again from the top whenever one ends. */
function chain(assets: PrewarmAssets<'mouth' | 'props'>, loads: Record<'mouth' | 'props', () => Promise<boolean>>) {
  const have = { mouth: false, props: false };
  const log = { compiled: 0, errors: 0, asked: { mouth: 0, props: 0 } };
  const run = (fresh: boolean): void => {
    if (fresh) assets.retry();
    for (const name of ['mouth', 'props'] as const) {
      if (have[name] || assets.isFallback(name)) continue;
      log.asked[name]++;
      assets.wait(name, loads[name](), (value) => {
        if (value) have[name] = true;
        run(false);
      }, () => log.errors++);
      return;
    }
    log.compiled++;
  };
  return { run, have, log };
}

describe('warm-up assets (E1)', () => {
  it('a file that fails leaves its fallback and the later steps still run, without asking again', async () => {
    const assets = new PrewarmAssets<'mouth' | 'props'>();
    const c = chain(assets, { mouth: () => Promise.reject(new Error('offline')), props: () => Promise.resolve(true) });
    c.run(true);
    await settle();
    expect(c.have).toEqual({ mouth: false, props: true });
    expect(c.log).toEqual({ compiled: 1, errors: 1, asked: { mouth: 1, props: 1 } });
    expect(assets.anyFallback).toBe(true);
  });

  it('a retry asks for the fallen file once more', async () => {
    const assets = new PrewarmAssets<'mouth' | 'props'>();
    let online = false;
    const c = chain(assets, { mouth: () => (online ? Promise.resolve(true) : Promise.reject(new Error('offline'))), props: () => Promise.resolve(true) });
    c.run(true);
    await settle();
    online = true;
    c.run(true);
    await settle();
    expect(c.have).toEqual({ mouth: true, props: true });
    expect(c.log.asked).toEqual({ mouth: 2, props: 1 });
    expect(assets.anyFallback).toBe(false);
  });

  it('a load the last warm-up gave up on cannot fail the next one', async () => {
    const assets = new PrewarmAssets<'mouth' | 'props'>();
    let failLate = (_: Error): void => {};
    const late = new Promise<boolean>((_, reject) => { failLate = reject; });
    const mouth = [Promise.reject<boolean>(new Error('offline')), Promise.resolve(true)];
    const props = [late, Promise.resolve(true)];
    const c = chain(assets, { mouth: () => mouth.shift()!, props: () => props.shift()! });
    c.run(true);
    await settle(); // the mouth fell back, the props are still on their way
    c.run(true);
    failLate(new Error('offline'));
    await settle();
    expect(c.have).toEqual({ mouth: true, props: true });
    expect(c.log.errors).toBe(1);
    expect(assets.anyFallback).toBe(false);
  });
});

describe('warm-up time limit (E1)', () => {
  let now = 0;
  const pass = (ms: number) => {
    now += ms;
    vi.advanceTimersByTime(ms);
  };
  beforeEach(() => {
    now = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not count the time the player is away', () => {
    const expired = vi.fn();
    const limit = new AwayDeadline(12_000, () => now);
    limit.arm(true, expired);
    pass(5000);
    limit.setAway(true);
    pass(60_000);
    limit.setAway(false);
    pass(6999);
    expect(expired).not.toHaveBeenCalled();
    pass(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('keeps what is left when the chain arms it again, and gives it all back for a new warm-up', () => {
    const expired = vi.fn();
    const limit = new AwayDeadline(12_000, () => now);
    limit.arm(true, expired);
    pass(9000);
    limit.arm(false, expired);
    pass(2999);
    expect(expired).not.toHaveBeenCalled();
    limit.arm(true, expired);
    pass(11_999);
    expect(expired).not.toHaveBeenCalled();
    pass(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('does not start while away, and cancel stops it', () => {
    const expired = vi.fn();
    const limit = new AwayDeadline(1000, () => now);
    limit.setAway(true);
    limit.arm(true, expired);
    pass(5000);
    expect(expired).not.toHaveBeenCalled();
    limit.setAway(false);
    limit.cancel();
    pass(5000);
    expect(expired).not.toHaveBeenCalled();
  });
});
