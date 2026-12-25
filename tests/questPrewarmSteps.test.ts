import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AwayDeadline, PictureWait, PrewarmAssets } from '../src/quest/stage/prewarmSteps';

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

describe('the wait for the skies and effect pictures', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** The chain's shape round this step: the pictures are asked for at the start, and it runs again from the top when their wait ends. */
  function warmUp(wait: PictureWait, pictures: () => Promise<unknown>[]) {
    const log = { waits: 0, models: 0 };
    const run = (fresh: boolean): void => {
      if (fresh) wait.start(pictures());
      if (!wait.over) {
        log.waits++;
        wait.wait(() => run(false));
        return;
      }
      log.models++;
    };
    return { log, run };
  }

  it('one that never answers holds the models back for four seconds, once', async () => {
    const hung = new Promise<void>(() => undefined);
    const { log, run } = warmUp(new PictureWait(), () => [Promise.resolve(), hung, Promise.resolve()]);
    run(true);
    await vi.advanceTimersByTimeAsync(3900);
    expect(log).toEqual({ waits: 1, models: 0 });
    await vi.advanceTimersByTimeAsync(200);
    expect(log).toEqual({ waits: 1, models: 1 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(log).toEqual({ waits: 1, models: 1 });
  });

  it('several share the one limit, which runs from the start of the warm-up', async () => {
    const wait = new PictureWait();
    wait.start([new Promise(() => undefined), new Promise(() => undefined), new Promise(() => undefined)]);
    // The teeth and the props take three seconds to load first.
    await vi.advanceTimersByTimeAsync(3000);
    const resume = vi.fn();
    wait.wait(resume);
    await vi.advanceTimersByTimeAsync(900);
    expect(resume).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(wait.over).toBe(true);
  });

  it('pictures that are there cost no time', async () => {
    const { log, run } = warmUp(new PictureWait(), () => [Promise.resolve(), Promise.resolve()]);
    run(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual({ waits: 1, models: 1 });
  });

  it('one that has used up its time holds no later warm-up back, but a new one still gets its own', async () => {
    const wait = new PictureWait();
    const hung = new Promise<void>(() => undefined);
    const resumed = vi.fn();
    const warm = (loads: Promise<unknown>[]) => {
      wait.start(loads);
      wait.wait(resumed);
    };
    warm([hung, Promise.resolve()]);
    await vi.advanceTimersByTimeAsync(4100);
    expect(resumed).toHaveBeenCalledTimes(1);
    // VR is entered, and the next city mounted: the same request is still open.
    warm([hung, Promise.resolve()]);
    await vi.advanceTimersByTimeAsync(0);
    expect(resumed).toHaveBeenCalledTimes(2);
    warm([hung, new Promise((r) => setTimeout(r, 1000))]);
    await vi.advanceTimersByTimeAsync(900);
    expect(resumed).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(200);
    expect(resumed).toHaveBeenCalledTimes(3);
  });

  it('a wait that a newer warm-up has replaced does not end the new one', async () => {
    const wait = new PictureWait();
    wait.start([new Promise(() => undefined)]);
    wait.wait(() => undefined);
    await vi.advanceTimersByTimeAsync(2000);
    wait.start([new Promise(() => undefined)]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(wait.over).toBe(false);
  });
});

describe('the time limits together (main.ts startPrewarm)', () => {
  const read = (file: string) => readFileSync(join(__dirname, '../src/quest', file), 'utf8');

  it('waits for no sky or effect picture but through the one limit', () => {
    const main = read('main.ts');
    const chain = main.slice(main.indexOf('function startPrewarm('), main.indexOf("cityPicker.addEventListener('change'"));
    expect(chain).not.toMatch(/show\([^)]*\)\.then|readyPlaceSky\([^)]*\)\.then|\.load\(\)\]?\)?\.then/);
    expect(chain.match(/prewarmPictures\.wait\(/g)).toHaveLength(1);
  });

  it('a stall in two groups still leaves time before the deadline', () => {
    const ms = (file: string, name: string) => Number(new RegExp(`const ${name} = ([\\d_]+)`).exec(read(file))![1].replace('_', ''));
    const waits = [ms('stage/inTime.ts', 'PICTURE_WAIT_MS'), ms('cockpit/vrCabModels.ts', 'VR_CAB_LOAD_TIMEOUT_MS'), ms('stage/springLook.ts', 'LOAD_TIMEOUT_MS')].sort((a, b) => b - a);
    expect(ms('cockpit/cabBodyModel.ts', 'LOAD_TIMEOUT_MS')).toBeLessThanOrEqual(waits[0]);
    expect(waits[0] + waits[1]).toBeLessThanOrEqual(ms('main.ts', 'PREWARM_DEADLINE_MS') - 3000);
  });
});
