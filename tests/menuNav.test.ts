import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAMEPAD_IDLE, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { readMenuGamepad } from '../src/engine/pauseMenuGamepad';

/**
 * Slice 2.8b (K9): the menu commands the web's `readMenuGamepad` and the native navigator's
 * `MenuPadReader` (MenuNavigatorTests.swift) give for the same controller samples, from
 * tests/fixtures/controlBindings.json, menuNav.samples. Repeat timing and entry arming are native
 * only: the web hops once per excursion and baselines in GamepadInput.
 */
interface MenuSample {
  a?: boolean; b?: boolean; lb?: boolean; rb?: boolean; menu?: boolean;
  up?: boolean; down?: boolean; left?: boolean; right?: boolean;
  stickX?: number; stickZ?: number; baseline?: boolean; connected?: boolean;
}
interface MenuVector { name: string; sample: MenuSample; sections: boolean; expect: string | null; nativeOnly?: boolean }

const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as { menuNav: { samples: MenuVector[] } };
const vectors = fixture.menuNav.samples;

function snapshot(s: MenuSample): GamepadSnapshot {
  const up = !!s.up, down = !!s.down, left = !!s.left, right = !!s.right;
  return {
    ...GAMEPAD_IDLE,
    connected: s.connected ?? true,
    baseline: !!s.baseline,
    confirmPressed: !!s.a,
    backPressed: !!s.b,
    lbPressed: !!s.lb,
    rbPressed: !!s.rb,
    dpadX: Number(right) - Number(left),
    dpadZ: Number(down) - Number(up),
    dpadHeld: up || down || left || right,
    dpadCardinal: Number(up) + Number(down) + Number(left) + Number(right) === 1,
    menuStickX: s.stickX ?? 0,
    menuStickZ: s.stickZ ?? 0,
  };
}

/** The web command in the native vocabulary. */
function nativeName(result: ReturnType<typeof readMenuGamepad>): string | null {
  switch (result.command) {
    case null: return null;
    case 'confirm': return 'activate';
    case 'previous': return result.axis === 'horizontal' ? 'left' : 'up';
    case 'next': return result.axis === 'horizontal' ? 'right' : 'down';
    default: return result.command;
  }
}

describe('menu commands shared with the native navigator (menuNav)', () => {
  const shared = vectors.filter((v) => !v.nativeOnly);

  it('has shared samples for every web command', () => {
    const seen = new Set(shared.map((v) => v.expect));
    for (const c of ['activate', 'back', 'up', 'down', 'left', 'right', 'prevSection', 'nextSection', null]) expect(seen).toContain(c);
  });

  it.each(shared.map((v) => [v.name, v] as const))('%s', (_name, v) => {
    const snap = snapshot(v.sample);
    expect(nativeName(readMenuGamepad(false, snap, snap.backPressed, v.sections))).toBe(v.expect);
  });
});
