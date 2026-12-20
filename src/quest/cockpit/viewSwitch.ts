// The map room switch (docs/quest-cockpit.md §4): Y fades the view out over MAP_FADE_SEC, swaps the
// cab for the table (or back) while it is fully closed, and fades it in again. The run is never
// touched: the sim keeps stepping through the fade in both directions. Pure, so vitest can drive it.

import type { View } from '../input/QuestInput';

/** The fade out (and in again) around a view switch, seconds (0.34 s round-trip stays under 3 Hz). */
export const MAP_FADE_SEC = 0.17;

/** The view a city starts in: the cab, or the table under Reduce Motion or in passthrough (until Q6). */
export function startView(reducedMotion: boolean, passthrough: boolean): View {
  return reducedMotion || passthrough ? 'table' : 'cab';
}

export class ViewSwitch {
  view: View;
  private target: View | null = null;
  phase: 'idle' | 'out' | 'in' = 'idle';
  level = 0;
  private closedShown = false;

  constructor(view: View = 'cab') {
    this.view = view;
  }

  get switching(): boolean {
    return this.phase !== 'idle';
  }

  /** Starts a switch to the other view; ignored while one is already under way. */
  press(): boolean {
    if (this.phase !== 'idle') return false;
    this.target = this.view === 'cab' ? 'table' : 'cab';
    this.phase = 'out';
    return true;
  }

  /** Puts a view in place at once, with no fade (a new city). */
  set(view: View): void {
    this.view = view;
    this.target = null;
    this.phase = 'idle';
    this.level = 0;
    this.closedShown = false;
  }

  /**
   * One render frame. Returns the view to switch to on the frame after a fully closed frame was
   * shown (still fully closed), else null.
   */
  frame(dt: number): View | null {
    let switched: View | null = null;
    if (this.phase === 'out') {
      this.level = Math.min(1, this.level + dt / MAP_FADE_SEC);
      if (this.closedShown && this.target) {
        this.view = switched = this.target;
        this.target = null;
        this.phase = 'in';
      }
    } else if (this.phase === 'in') {
      this.level = Math.max(0, this.level - dt / MAP_FADE_SEC);
      if (this.level <= 0) this.phase = 'idle';
    }
    this.closedShown = this.level >= 1;
    return switched;
  }
}
