// Shared pieces of the controls settings' UI: the Settings row, the pause card's toggle and the HUD
// pill. The words are the design's (controls §2.15) and are translated with every other on-screen
// string (src/i18n). The native app shows the same words (ProfileAndSettingsSheet, ArcadeHudView).

/** Settings' row label (Accessibility & Comfort). */
export const AUTO_SCRUB_ROW_LABEL = 'Scrub automatically while moving';

/** The toggle button's words, which say the state it is in. */
export function autoScrubToggleLabel(on: boolean): string {
  return on ? '✓ Scrub automatically: ON' : 'Scrub automatically: OFF';
}

/** The HUD pill shown beside the goal line while auto-scrub is on. */
export function autoScrubPillHtml(on: boolean): string {
  return `<span id="hud-auto-scrub-pill" class="pill-badge hud-auto-scrub-pill"${on ? '' : ' hidden'}>Auto-scrub on</span>`;
}

// ---------------------------------------------------------------- the Full Keyboard Access line (1.4)

/** What `runsOnMac` reads from `navigator`. */
export interface MacProbeNavigator {
  userAgentData?: { platform?: string };
  platform?: string;
  maxTouchPoints?: number;
}

/**
 * True when the browser runs on a Mac (controls §2.12): the platform says macOS and there is at
 * most one touch point. iPadOS Safari reports `MacIntel` with touch points, the same rule as
 * testDiary's iPad check.
 */
export function runsOnMac(nav: MacProbeNavigator | undefined): boolean {
  if (!nav) return false;
  const mac = nav.userAgentData?.platform === 'macOS' || /^Mac/.test(nav.platform ?? '');
  return mac && (nav.maxTouchPoints ?? 0) <= 1;
}

/** The line's words while auto-scrub is off, and while it is on. */
export const FKA_QUESTION = 'Space not scrubbing?';
export const FKA_AUTO_ON = 'Auto-scrub is on. Moving scrubs.';

/** The pause line's words for the current state. */
export function fkaQuestion(on: boolean): string {
  return on ? FKA_AUTO_ON : FKA_QUESTION;
}

/**
 * "Why?" opens this paragraph, the default variant (§2.15). The WASD variant replaces it only if
 * check M3-pre finds Full Keyboard Access takes the arrow keys.
 */
export const FKA_WHY_BODY =
  'On a Mac, Full Keyboard Access uses Space to press the selected item, so Space may not reach the game. Turn on Scrub automatically, and moving will scrub. You can also keep Full Keyboard Access and play with Pass-Through: press Control-Option-Command-P to turn it on and again to turn it off. Or change its Select key in System Settings, Accessibility, Keyboard. MouthLife never changes your system settings.';

/** The pause sheet's permanent line: the question, one toggle that works both ways, and "Why?". */
export function fkaLineHtml(on: boolean): string {
  return `<div id="pause-fka" class="pause-fka">
          <div class="row-wrap" style="gap:6px;align-items:center;">
            <span id="pause-fka-question" class="pause-fka-question">${fkaQuestion(on)}</span>
            <button type="button" id="btn-pause-auto-scrub" aria-pressed="${on ? 'true' : 'false'}" class="btn btn-sm${on ? ' btn-primary' : ''}">${autoScrubToggleLabel(on)}</button>
          </div>
          <details class="pause-fka-why"><summary>Why?</summary><p>${FKA_WHY_BODY}</p></details>
        </div>`;
}
