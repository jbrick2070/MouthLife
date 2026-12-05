// The web's printed key labels (DESIGN §2.9, slice 2.3c): `navigator.keyboard.getLayoutMap()` where
// the browser has it (Chromium, Edge, Electron), asked again whenever the window gets focus;
// otherwise the US table plus labels learned from `event.key` (F17, `learnKeyLabel`). Main thread
// only, in memory. Special keys keep their names (`keyLabel` puts them first), so only printable keys
// come from here.

import { hidFromCode, hidToken } from './controlBindings';
import { learnKeyLabel } from './controlLegend';

/** `KeyboardLayoutMap`: physical `code` → the character the key types without modifiers. */
export interface LayoutMapLike {
  forEach(cb: (value: string, code: string) => void): void;
}

export interface KeyboardNavigatorLike {
  keyboard?: { getLayoutMap?: () => Promise<LayoutMapLike> };
}

export interface KeyEventLike {
  code: string;
  key: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  getModifierState?: (key: string) => boolean;
}

/** Token → label for every key the layout map names, by the learning rule (so "a" shows as "A"). */
export function labelsFromLayoutMap(map: LayoutMapLike): Record<string, string> {
  const out: Record<string, string> = {};
  map.forEach((value, code) => {
    const hid = hidFromCode(code);
    if (hid === null) return;
    const label = learnKeyLabel(value, { shift: false, alt: false, altGraph: false });
    if (label !== null) out[hidToken(hid)] = label;
  });
  return out;
}

function sameLabels(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

export class WebKeyLabels {
  private learned: Record<string, string> = {};
  private layout: Record<string, string> = {};
  private merged: Readonly<Record<string, string>> = {};
  private changes = 0;
  private readonly listeners = new Set<() => void>();

  /** Token → printed label for printable keys: the layout map's, else the learned one. */
  labels(): Readonly<Record<string, string>> {
    return this.merged;
  }

  /** Goes up whenever a label changes, so a screen can tell when to redraw. */
  version(): number {
    return this.changes;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Learns the label a key press shows (F17). True when a label changed. */
  learn(e: KeyEventLike): boolean {
    if (e.ctrlKey || e.metaKey || typeof e.key !== 'string' || typeof e.code !== 'string') return false;
    const hid = hidFromCode(e.code);
    if (hid === null) return false;
    const mod = (m: string) => Boolean(e.getModifierState?.(m));
    const label = learnKeyLabel(e.key, { shift: Boolean(e.shiftKey) || mod('Shift'), alt: Boolean(e.altKey) || mod('Alt'), altGraph: mod('AltGraph') });
    const token = hidToken(hid);
    if (label === null || this.learned[token] === label) return false;
    this.learned = { ...this.learned, [token]: label };
    return this.update();
  }

  /** Asks the browser for the layout. True when a label changed; no API or a refusal changes nothing. */
  async refresh(page: object | undefined): Promise<boolean> {
    const nav = page as KeyboardNavigatorLike | undefined;
    const get = nav?.keyboard?.getLayoutMap;
    if (typeof get !== 'function') return false;
    let map: LayoutMapLike;
    try {
      map = await get.call(nav?.keyboard);
    } catch {
      return false;
    }
    const next = labelsFromLayoutMap(map);
    if (sameLabels(next, this.layout)) return false;
    this.layout = next;
    return this.update();
  }

  /** Forgets everything (tests). */
  reset(): void {
    this.learned = {};
    this.layout = {};
    this.merged = {};
    this.changes = 0;
    this.listeners.clear();
  }

  private update(): boolean {
    const next = { ...this.learned, ...this.layout };
    if (sameLabels(next, this.merged)) return false;
    this.merged = next;
    this.changes++;
    for (const fn of [...this.listeners]) fn();
    return true;
  }
}

/** The page's one provider. */
export const webKeyLabels = new WebKeyLabels();
