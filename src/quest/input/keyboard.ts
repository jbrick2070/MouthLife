// The preview's keyboard (no headset): the web game's default keys, read by physical position
// (`KeyboardEvent.code`, AGENTS.md §12). WASD or the arrows move (relative to the preview camera's
// bearing to the board at the table, along the cab's heading in the cab); Space scrubs while held; E
// flosses, Q surges (the rinse) and R discloses (Scan), as controlBindings' defaults bind them on the
// web. The cockpit's own keys (no web twin): Shift held drives at Full (the left grip), Z and C snap-turn
// left and right (the right stick), and M goes to the map room and back (Y).

import type { KeyLevels } from './QuestInput';

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const PRESS = { floss: 'KeyE', surge: 'KeyQ', scan: 'KeyR', snapLeft: 'KeyZ', snapRight: 'KeyC', map: 'KeyM' } as const;
const FULL = ['ShiftLeft', 'ShiftRight'];
const GAME_KEYS = new Set([...Object.keys(MOVE), 'Space', ...FULL, ...Object.values(PRESS)]);

/** Keys meant for a form control (the city picker, a button) are left to it. */
function isControl(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && typeof el.tagName === 'string' && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName);
}

export class KeyboardControls {
  private readonly held = new Set<string>();
  /** Keys that went down since the last levels(), so a tap shorter than a frame still counts. */
  private readonly tapped = new Set<string>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (!GAME_KEYS.has(e.code) || isControl(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); // Space and the arrows would otherwise scroll or press a focused button
      if (!e.repeat) this.tapped.add(e.code);
      this.held.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    // Nothing stays held once the window loses the keyboard (AGENTS.md §12).
    target.addEventListener('blur', () => this.releaseAll());
  }

  releaseAll(): void {
    this.held.clear();
    this.tapped.clear();
  }

  /** This frame's levels; clears the taps. */
  levels(): KeyLevels {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const m = MOVE[code];
      if (m) {
        x += m[0];
        y += m[1];
      }
    }
    x = Math.sign(x);
    y = Math.sign(y);
    const len = Math.hypot(x, y) || 1;
    const on = (code: string) => this.held.has(code) || this.tapped.has(code);
    const out: KeyLevels = {
      stickX: x / len,
      stickY: y / len,
      scrub: this.held.has('Space'),
      floss: on(PRESS.floss),
      surge: on(PRESS.surge),
      scan: on(PRESS.scan),
      full: FULL.some((code) => this.held.has(code)),
      snapLeft: on(PRESS.snapLeft),
      snapRight: on(PRESS.snapRight),
      map: on(PRESS.map),
    };
    this.tapped.clear();
    return out;
  }
}
