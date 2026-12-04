import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onNativeGamepadWindowFocusChanged } from '../src/engine/nativePlatform';

type FocusState = { focused: boolean; revision: number };
const plugin = vi.hoisted(() => ({
  addListener: vi.fn(),
  getGamepadWindowFocus: vi.fn(),
}));
const platform = vi.hoisted(() => ({ name: 'android' }));
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => platform.name !== 'web',
    getPlatform: () => platform.name,
  },
  registerPlugin: () => plugin,
}));

function subscribe() {
  let receiveEvent!: (state: FocusState) => void;
  let replyToSnapshot!: (state: FocusState) => void;
  const remove = vi.fn(async () => {});
  plugin.addListener.mockImplementation(async (_eventName, listener) => {
    receiveEvent = listener;
    return { remove };
  });
  plugin.getGamepadWindowFocus.mockImplementation(() => new Promise<FocusState>((resolve) => {
    replyToSnapshot = resolve;
  }));
  const changed = vi.fn();
  const stop = onNativeGamepadWindowFocusChanged(changed);
  return {
    changed,
    stop,
    remove,
    event: (focused: boolean, revision: number) => receiveEvent({ focused, revision }),
    snapshot: (focused: boolean, revision: number) => replyToSnapshot({ focused, revision }),
  };
}

beforeEach(() => {
  platform.name = 'android';
  vi.resetAllMocks();
});

describe('Android controller window focus subscription', () => {
  it('registers before reading the snapshot and accepts the first real focus gain', async () => {
    const native = subscribe();
    expect(plugin.addListener).toHaveBeenCalledWith('gamepadWindowFocus', expect.any(Function));
    expect(plugin.getGamepadWindowFocus).not.toHaveBeenCalled();
    await Promise.resolve();
    native.snapshot(false, 0);
    await Promise.resolve();
    native.event(true, 1);
    expect(native.changed.mock.calls).toEqual([[false], [true]]);
  });

  it('ignores a startup snapshot when native edges have started arriving', async () => {
    const native = subscribe();
    await Promise.resolve();
    native.event(true, 5);
    native.snapshot(true, 7);
    await Promise.resolve();
    native.event(false, 6);
    native.event(true, 7);
    native.event(false, 6);
    expect(native.changed.mock.calls).toEqual([[true], [false], [true]]);
  });

  it('ignores older events after a newer startup snapshot', async () => {
    const native = subscribe();
    await Promise.resolve();
    native.snapshot(true, 3);
    await Promise.resolve();
    native.event(false, 2);
    native.event(false, 4);
    expect(native.changed.mock.calls).toEqual([[true], [false]]);
  });

  it('stops delivering data after disposal', async () => {
    const native = subscribe();
    await Promise.resolve();
    native.stop();
    native.snapshot(true, 1);
    native.event(true, 2);
    await Promise.resolve();
    expect(native.remove).toHaveBeenCalledOnce();
    expect(native.changed).not.toHaveBeenCalled();
  });

  it.each(['web', 'ios'])('does not use the bridge on %s', async (name) => {
    platform.name = name;
    const native = subscribe();
    await Promise.resolve();
    expect(plugin.addListener).not.toHaveBeenCalled();
    expect(plugin.getGamepadWindowFocus).not.toHaveBeenCalled();
    expect(native.changed).not.toHaveBeenCalled();
  });
});
