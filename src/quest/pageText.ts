// Table of every piece of static English copy in `quest.html` (Sprint B5 + C4 4-tab settings parity).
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
  { selector: '#quest-title', kind: 'text', english: 'MouthLife VR' },
  { selector: '#quest-victory', kind: 'aria-label', english: 'Mission summary' },
  { selector: '#quest-victory-primary', kind: 'text', english: 'Next City' },
  { selector: '#quest-victory-secondary', kind: 'text', english: 'Replay' },
  // Play
  { selector: '#quest-city-label', kind: 'leadingText', english: 'City' },
  { selector: '#quest-hand-label', kind: 'leadingText', english: 'Hand' },
  { selector: '#quest-hand option[value="right"]', kind: 'text', english: 'Right' },
  { selector: '#quest-hand option[value="left"]', kind: 'text', english: 'Left' },
  { selector: '#quest-one-handed', kind: 'text', english: 'One-handed: Off' },
  { selector: '#quest-full-speed-label', kind: 'leadingText', english: 'Full speed' },
  { selector: '#quest-full-speed option[value="hold"]', kind: 'text', english: 'Hold' },
  { selector: '#quest-full-speed option[value="toggle"]', kind: 'text', english: 'Toggle' },
  { selector: '#quest-speed-label', kind: 'leadingText', english: 'Drive speed' },
  { selector: '#quest-speed option[value="gentle"]', kind: 'text', english: 'Gentle' },
  { selector: '#quest-speed option[value="cruise"]', kind: 'text', english: 'Cruise' },
  { selector: '#quest-quality-label', kind: 'leadingText', english: 'Quality' },
  { selector: '#quest-quality option[value="standard"]', kind: 'text', english: 'Standard (scale next VR)' },
  { selector: '#quest-quality option[value="high"]', kind: 'text', english: 'High (scale next VR)' },
  { selector: '#quest-look', kind: 'text', english: 'City look: Classic' },
  // Comfort
  { selector: '#quest-turn-label', kind: 'leadingText', english: 'Turning' },
  { selector: '#quest-turn option[value="snap30"]', kind: 'text', english: 'Snap 30°' },
  { selector: '#quest-turn option[value="snap45"]', kind: 'text', english: 'Snap 45°' },
  { selector: '#quest-turn option[value="smooth"]', kind: 'text', english: 'Smooth' },
  { selector: '#quest-vignette-label', kind: 'leadingText', english: 'Comfort edge' },
  { selector: '#quest-vignette option[value="off"]', kind: 'text', english: 'Off' },
  { selector: '#quest-vignette option[value="normal"]', kind: 'text', english: 'Normal' },
  { selector: '#quest-vignette option[value="strong"]', kind: 'text', english: 'Strong' },
  { selector: '#quest-glass-label', kind: 'leadingText', english: 'Glass' },
  { selector: '#quest-glass option[value="canopy"]', kind: 'text', english: 'Canopy' },
  { selector: '#quest-glass option[value="porthole"]', kind: 'text', english: 'Porthole' },
  { selector: '#quest-ending-label', kind: 'leadingText', english: 'Ending' },
  { selector: '#quest-ending option[value="ride"]', kind: 'text', english: 'Flight' },
  { selector: '#quest-ending option[value="lookouts"]', kind: 'text', english: 'Still views' },
  { selector: '#quest-seat-height-label', kind: 'leadingText', english: 'Seat height' },
  // Sound
  { selector: '#quest-sound', kind: 'aria-label', english: 'Sound settings' },
  { selector: '#quest-sound-mute', kind: 'text', english: 'Sound: On' },
  { selector: 'label[for="quest-music-vol"]', kind: 'leadingText', english: 'Music' },
  { selector: 'label[for="quest-sfx-vol"]', kind: 'leadingText', english: 'Effects' },
  { selector: '#quest-music-source', kind: 'text', english: 'Music: built-in (offline)' },
  { selector: '#quest-mono', kind: 'text', english: 'Mono: Off' },
  { selector: '#quest-haptics', kind: 'text', english: 'Vibration: On' },
  // Access
  { selector: '#quest-text-size-label', kind: 'leadingText', english: 'Text size' },
  { selector: '#quest-text-size option[value="1"]', kind: 'text', english: 'Standard (100%)' },
  { selector: '#quest-text-size option[value="1.2"]', kind: 'text', english: 'Medium (120%)' },
  { selector: '#quest-text-size option[value="1.4"]', kind: 'text', english: 'Large (140%)' },
  { selector: '#quest-high-contrast', kind: 'text', english: 'High contrast: Off' },
  { selector: '#quest-captions', kind: 'text', english: 'Captions: On' },
  { selector: '#quest-language-label', kind: 'leadingText', english: 'Language' },
  { selector: '#quest-language option[value="auto"]', kind: 'text', english: 'Auto' },
  // Save & session actions
  { selector: '#quest-options', kind: 'text', english: 'Options' },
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
