import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tutorialSchemeFor } from '../src/config/tutorial';
import { type GuideEnv, guideOpensOn } from '../src/engine/controls/controlsGuide';
import { shouldShowVirtualThumbPad } from '../src/ui/hudHelpers';

const ROOT = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

/** The body of the first `@media <query> {` block in a stylesheet. */
function mediaBlock(css: string, query: string): string {
  const head = `@media ${query} {`;
  const start = css.indexOf(head);
  expect(start, head).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = start + head.length - 1; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start + head.length, i);
  }
  throw new Error(`unclosed ${head}`);
}

describe('L04 Prologue heading fits every language', () => {
  it('lets the heading wrap instead of cutting it off, and keeps room for Mute and Skip', () => {
    const intro = read('src/ui/CosmicIntroOverlay.ts');
    const span = /<span class="cosmic-title" style="([^"]*)">✦ COSMIC ENAMEL<\/span>/.exec(intro);
    expect(span).not.toBeNull();
    const style = span![1];
    expect(style).not.toMatch(/white-space:\s*nowrap|text-overflow|overflow:\s*hidden/);
    expect(style).toMatch(/min-width:\s*0/);
    // The mute and Skip buttons never shrink, so a long title wraps beside them.
    expect(intro).toMatch(/<div class="row-wrap" style="flex-wrap:nowrap;flex-shrink:0;">\s*<button[^>]*id="btn-cosmic-mute"/);
  });
});

describe('L05 Steer OFF shows the thumbstick on a desktop', () => {
  it('asks for the pad with a mouse when Steer is off', () => {
    expect(shouldShowVirtualThumbPad({ pointerSteerEnabled: false, compactViewport: false, coarsePointer: false })).toBe(true);
    expect(shouldShowVirtualThumbPad({ pointerSteerEnabled: true, compactViewport: false, coarsePointer: false })).toBe(false);
  });

  it('lets the desktop stylesheet show the pad whenever the HUD asks, touch or not', () => {
    const desktop = mediaBlock(read('src/styles/main.css'), '(min-width: 640px) and (pointer: fine) and (hover: hover)');
    expect(desktop).toMatch(/\.thumb-deck:not\(\.pad-hidden\)\s*\{[^}]*display:\s*flex/);
    // Visibility follows the HUD's one decision (pad-hidden), not whether the screen was touched.
    expect(desktop).not.toContain('touch-capable');
    // The desktop button bar already has the actions, so the round touch buttons stay out.
    expect(desktop).toMatch(/\.thumb-deck \.actuator-cluster\s*\{[^}]*display:\s*none/);
  });

  it('keeps the middle of a short desktop window clickable between the stick and the actions', () => {
    const compact = mediaBlock(read('src/styles/main.css'),
      '(min-width: 640px) and (max-height: 520px) and (pointer: fine) and (hover: hover)');
    expect(compact).toMatch(/\.hud-bottom \.desktop-hotkey-bar\s*\{[^}]*background:\s*none[^}]*pointer-events:\s*none/);
    expect(compact).toMatch(/\.desktop-hotkey-bar button\s*\{[^}]*grid-column:\s*2[^}]*pointer-events:\s*auto/);
    expect(compact).toMatch(/\.desktop-hotkey-bar \.pill-badge\s*\{[^}]*grid-column:\s*1/);
    expect(compact).not.toContain('.pad-hidden');
  });

  it('still promises the pad that the stylesheet now shows', () => {
    expect(read('src/ui/TelemetryHudOverlay.ts')).toContain('Thumb Pad ON, steer with the bottom-left pad');
  });
});

describe('Geyser Reef on a landscape touch tablet', () => {
  const reef = () => mediaBlock(
    read('src/styles/main.css'),
    '(min-width: 701px) and (min-height: 521px) and (orientation: landscape) and (pointer: coarse)'
  );

  it('keeps the ring beside the tools and the stick clear of the banked wings', () => {
    const rules = reef();
    expect(rules).toMatch(/html:not\(\[data-duo-axis\]\) \.reef-stage \.thumb-deck\s*\{[^}]*max-width:\s*none/);
    expect(rules).toMatch(/\.actuator-cluster\s*\{[^}]*flex-direction:\s*row\b[^}]*align-items:\s*flex-end/);
    expect(rules).toMatch(/\.actuator-secondary-row button\s*\{[^}]*min-height:\s*44px/);
    // Let the HUD keep deciding when to show the pad. Its diameter sets the stick travel.
    expect(rules).not.toMatch(/\.pad-hidden|\.virtual-pad|#pad-move|\.desktop-hotkey-bar/);
  });

  it('leaves room for translated Floss labels and shows the short arrival direction', () => {
    const rules = reef();
    const ring = rules.match(/\.floss-ring\s*\{([^}]*)\}/)?.[1] ?? '';
    const width = ring.match(/\bwidth:\s*([^;]+)/)?.[1];
    expect(width).toMatch(/^clamp\(88px, [\d.]+rem, 118px\)$/);
    expect(ring.match(/\bheight:\s*([^;]+)/)?.[1]).toBe(width);
    expect(rules).toMatch(/\.arrival-hint\s*\{[^}]*display:\s*block/);
    expect(rules).toMatch(/\.arrival-detail\s*\{[^}]*display:\s*none/);

    const compact = mediaBlock(
      read('src/styles/main.css'),
      '(min-width: 701px) and (max-width: 999px) and (min-height: 521px) and (max-height: 649px) and (orientation: landscape) and (pointer: coarse)'
    );
    // Hide the redundant percentages only alongside the segmented bar.
    // Rescue uses the same element for its countdown and has no segments.
    expect(compact).toMatch(/\.zone-bar \+ #hud-districts\s*\{[^}]*display:\s*none/);
    expect(compact).not.toMatch(/\.reef-stage #hud-districts|#hud-clean-progress|#hud-timer/);
    // Reserve a fixed camera margin even when the acid message is absent.
    expect(compact).toContain('margin-bottom: var(--reef-advice)');
    expect(compact).toContain('margin-top: calc(2px - var(--reef-advice))');
    expect(compact).toContain('padding-top: max(4px, var(--safe-top))');
    expect(compact).toMatch(/\.reef-action\s*\{[^}]*display:\s*inline/);
    expect(compact).toContain('.hud-top:not(:has(.hud-auto-scrub-pill:not([hidden]))) .hud-objective');
    expect(compact).toMatch(/\.reef-stage \.hud-arrival\s*\{[^}]*grid-template-columns:\s*auto auto minmax\(0, 1fr\)/);
  });
});

describe('L12 How to Play uses the same input the game HUD sees', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('shows touch controls after a touch on a laptop that reports a fine pointer', () => {
    // F5.1: the guide opens on the Controls screen's input (one rule, guideOpensOn).
    const laptop = (o: Partial<GuideEnv>): GuideEnv => ({
      platform: 'web', coarse: false, fine: true, maxTouchPoints: 10, keyboardSeen: false, padName: null,
      lastGameplayInput: null, iosKeyboard: false, iosController: false, ...o,
    });
    const scheme = (o: Partial<GuideEnv>) => tutorialSchemeFor(guideOpensOn(laptop(o)));
    expect(scheme({ touchSeen: true })).toBe('touch');
    expect(scheme({ touchSeen: false })).toBe('keys');
    expect(scheme({ coarse: true, fine: false })).toBe('touch');
    // A controller in use keeps its own instructions.
    expect(scheme({ touchSeen: true, padActive: true, padName: 'Xbox Wireless Controller' })).toBe('pad');
  });

  it('notices the first real touch anywhere on the page, but not a mouse', async () => {
    const listeners = new Map<string, (e: { pointerType: string }) => void>();
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: (e: { pointerType: string }) => void) => listeners.set(type, fn),
    });
    vi.resetModules();
    const { hasSeenTouch } = await import('../src/ui/touchSeen');
    expect(hasSeenTouch()).toBe(false);
    listeners.get('pointerdown')?.({ pointerType: 'mouse' });
    listeners.get('pointerdown')?.({ pointerType: 'pen' });
    expect(hasSeenTouch()).toBe(false);
    listeners.get('pointerdown')?.({ pointerType: 'touch' });
    expect(hasSeenTouch()).toBe(true);
  });

  it('is wired the same way as the HUD (coarse pointer or a touch seen) and the Controls screen (F5.1)', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toContain('tutorialSchemeFor(guideOpensOn(this.guideEnv()))');
    expect(hub).toMatch(/touchSeen: hasSeenTouch\(\)/);
    expect(hub).not.toContain('pickTutorialInputScheme');
    expect(hub).not.toContain('isGamepadConnected');
    const main = read('src/main.ts');
    expect(main).toMatch(/padActive: input\.isGamepadConnected\(\),\s*touchSeen: input\.hasSeenTouch\(\),/);
    expect(main).toContain('getEnv: guideEnv,');
    expect(main).toContain('getGuideEnv: guideEnv,');
    expect(read('src/ui/TelemetryHudOverlay.ts')).toContain('this.input.isCoarsePointer() || this.input.hasSeenTouch()');
  });
});
