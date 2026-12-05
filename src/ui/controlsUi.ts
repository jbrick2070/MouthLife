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

/** The HUD pill shown beside the goal line while "Tap on, tap off" has scrub on (§2.7). */
export function scrubOnPillHtml(on: boolean): string {
  return `<span id="hud-scrub-on-pill" class="pill-badge hud-auto-scrub-pill"${on ? '' : ' hidden'}>Scrub on</span>`;
}

const AUTO_SCRUB_TOAST_ON = 'Auto-scrub on. {0} turns it off.';
const AUTO_SCRUB_TOAST_OFF = 'Auto-scrub off. {0} turns it on.';

/**
 * The toast after the toggleAutoScrub action, naming the way back with the key or button just pressed
 * (§2.7). The template is translated whole, then filled (A38).
 */
export function autoScrubToastText(on: boolean, label: string, t: (english: string) => string = (s) => s): string {
  return t(on ? AUTO_SCRUB_TOAST_ON : AUTO_SCRUB_TOAST_OFF).replace(/\{0\}/g, () => label);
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

/**
 * The pause sheet's permanent line: the question, the auto-scrub toggle, the Left Shift toggle with
 * its warning (slice 1.5), and "Why?". It shows only on a Mac, so the warning has no Windows
 * sentence.
 */
export function fkaLineHtml(on: boolean, shiftOn = false): string {
  return `<div id="pause-fka" class="pause-fka">
          <div class="row-wrap" style="gap:6px;align-items:center;">
            <span id="pause-fka-question" class="pause-fka-question">${fkaQuestion(on)}</span>
            <button type="button" id="btn-pause-auto-scrub" aria-pressed="${on ? 'true' : 'false'}" class="btn btn-sm${on ? ' btn-primary' : ''}">${autoScrubToggleLabel(on)}</button>
            <button type="button" id="btn-pause-left-shift" aria-pressed="${shiftOn ? 'true' : 'false'}" class="btn btn-sm${shiftOn ? ' btn-primary' : ''}">${leftShiftToggleLabel(shiftOn)}</button>
          </div>
          ${leftShiftWarningHtml('pause', true, false)}
          <details class="pause-fka-why"><summary id="pause-fka-why">Why?</summary><p>${FKA_WHY_BODY}</p></details>
        </div>`;
}

// ---------------------------------------------------------------- Also scrub with Left Shift (1.5)

/** The Left Shift toggle's words, which say the state it is in (pause line and Settings row). */
export function leftShiftToggleLabel(on: boolean): string {
  return on ? '✓ Also scrub with Left Shift: ON' : 'Also scrub with Left Shift: OFF';
}

/** The Shift warning shown before Left Shift is added (§5.2). */
export const SHIFT_WARN =
  'If Sticky Keys is on, or turns on when you press Shift five times, Shift can stay held after you let go. Turn Sticky Keys off if the brush keeps scrubbing.';
/** Its extra sentence on the web, only when the browser is not on a Mac. */
export const SHIFT_WARN_WINDOWS = "In Chrome and Edge on Windows, Shift+Esc opens the browser's Task Manager.";

/**
 * The inline Shift warning with "Use Left Shift" and Cancel, for the pause line (`pause`) or the
 * Settings row (`settings`). Each sentence sits in its own element, so each matches its own
 * translation.
 */
export function leftShiftWarningHtml(prefix: 'pause' | 'settings' | string, onMac: boolean, open: boolean): string {
  return `<div id="${prefix}-shift-warn" class="shift-warn" role="group" aria-labelledby="${prefix}-shift-warn-text"${open ? '' : ' hidden'}>
            <div id="${prefix}-shift-warn-text"><p>${SHIFT_WARN}</p>${onMac ? '' : `<p>${SHIFT_WARN_WINDOWS}</p>`}</div>
            <div class="row-wrap" style="gap:6px;">
              <button type="button" id="btn-${prefix}-shift-confirm" class="btn btn-sm btn-primary">Use Left Shift</button>
              <button type="button" id="btn-${prefix}-shift-cancel" class="btn btn-sm">Cancel</button>
            </div>
          </div>`;
}
