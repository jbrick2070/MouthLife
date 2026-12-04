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
