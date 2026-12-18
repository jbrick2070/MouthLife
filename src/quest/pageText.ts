// Table of every piece of static English copy in `quest.html` (Sprint B5).
// The extractor reads `.ts` files only, while `quest.html` keeps its English markup so the page
// reads before scripts run; `applyPageText` fills the page at start and after every language change.

import { vrT } from './i18n/vrText';

export interface PageTextEntry {
  readonly selector: string;
  /**
   * - `'text'`: sets `el.textContent`
   * - `'leadingText'`: updates only the leading `Text` child node before a nested `<select>` or `<input>`
   * - `'aria-label'`: sets the `aria-label` attribute
   */
  readonly kind: 'text' | 'leadingText' | 'aria-label';
  readonly english: string;
}

export const QUEST_PAGE_TITLE = 'MouthLife VR';

export const QUEST_PAGE_TEXT: readonly PageTextEntry[] = [
  { selector: '#quest-canvas', kind: 'aria-label', english: 'MouthLife VR 3D view' },
  { selector: '#quest-victory', kind: 'aria-label', english: 'Mission summary' },
  { selector: '#quest-victory-primary', kind: 'text', english: 'Next City' },
  { selector: '#quest-victory-secondary', kind: 'text', english: 'Replay' },
  { selector: '#quest-city-label', kind: 'leadingText', english: 'City' },
  { selector: '#quest-look', kind: 'text', english: 'Look: Classic' },
  { selector: '#quest-turn-label', kind: 'leadingText', english: 'Turn' },
  { selector: '#quest-turn option[value="snap30"]', kind: 'text', english: 'Snap 30°' },
  { selector: '#quest-turn option[value="snap45"]', kind: 'text', english: 'Snap 45°' },
  { selector: '#quest-turn option[value="smooth"]', kind: 'text', english: 'Smooth' },
  { selector: '#quest-speed-label', kind: 'leadingText', english: 'Speed' },
  { selector: '#quest-speed option[value="gentle"]', kind: 'text', english: 'Gentle' },
  { selector: '#quest-speed option[value="cruise"]', kind: 'text', english: 'Cruise' },
  { selector: '#quest-haptics', kind: 'text', english: 'Haptics: On' },
  { selector: '#quest-sound', kind: 'aria-label', english: 'Sound settings' },
  { selector: '#quest-sound-mute', kind: 'text', english: 'Sound: On' },
  { selector: 'label[for="quest-music-vol"]', kind: 'leadingText', english: 'Music' },
  { selector: 'label[for="quest-sfx-vol"]', kind: 'leadingText', english: 'Effects' },
  { selector: '#quest-erase', kind: 'text', english: 'Erase Save' },
  { selector: '#quest-enter-vr', kind: 'text', english: 'Enter VR' },
  { selector: '#quest-enter-ar', kind: 'text', english: 'Passthrough' },
];

export interface PageDocumentLike {
  title: string;
  querySelector(selector: string): PageElementLike | null;
}

export interface PageChildNodeLike {
  readonly nodeType: number;
  data?: string;
  textContent: string | null;
}

export interface PageElementLike {
  textContent: string | null;
  readonly childNodes: ArrayLike<PageChildNodeLike>;
  setAttribute(name: string, value: string): void;
}

/** Applies translated copy across `quest.html` without disturbing nested `<select>` or `<input>` controls. */
export function applyPageText(
  doc: PageDocumentLike,
  t: (english: string) => string = vrT,
): void {
  doc.title = t(QUEST_PAGE_TITLE);
  for (const entry of QUEST_PAGE_TEXT) {
    const el = doc.querySelector(entry.selector);
    if (!el) continue;
    const translated = t(entry.english);
    if (entry.kind === 'aria-label') {
      el.setAttribute('aria-label', translated);
    } else if (entry.kind === 'leadingText') {
      for (let i = 0; i < el.childNodes.length; i++) {
        const node = el.childNodes[i];
        if (node.nodeType === 3) {
          if (typeof node.data === 'string') node.data = `${translated} `;
          else node.textContent = `${translated} `;
          break;
        }
      }
    } else {
      el.textContent = translated;
    }
  }
}
