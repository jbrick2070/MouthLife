/**
 * Controls copy that is final (design §2.15) but has no caller yet.
 *
 * The string extractor (scripts/i18n-extract.mjs) only lists text that appears in scanned source, so
 * these literals let the English and its 9 translations land before the Ship 2 slices that show them.
 * Nothing imports this module except the A31 test (tests/controlStrings.test.ts), so it adds nothing
 * to the bundle and needs no Xcode project entry.
 *
 * Rules:
 * - A slice that adds a caller writes exactly the same English at the caller and deletes the entry
 *   here, in the same commit. `npm run i18n:extract -- --check` and A31 then prove the caller's text
 *   matches the translated text.
 * - Other lanes only delete their own slice's entries. New or changed English goes through lane L.
 * - This module must be empty at the release upload (MOUTHLIFE_RELEASE=1 npm test checks it).
 *
 * Brand names (Xbox, PlayStation, Nintendo) stay untranslated and are not listed. Patterns with no
 * letters ("{0}: {1}", "{0}, {1}") cannot be translated by the catalog matcher, so they are built in
 * code and are not listed either.
 */
export const CONTROLS_COPY_PENDING: Readonly<Record<string, string>> = {
  // The controller toast that 2.12 turns on
  'controls.toast.padView': 'Controller connected. Press {0} to see the controls.',
  // 2.12 (DESIGN-212 §6, §7). Lane F4: the native pause card's templated keys line and the Mac pointer hint
  'pause.keysLine': 'Press {0} to Floss, {1} for Surge, {2} to Scan, or {3} to pause or resume.',
  'pause.pointerHint': 'Click a tooth and drag to steer and scrub. {0} to Floss, or drag the Floss ring to aim.',
  // Lane P: the swapped stick rows and the How to Play move keycap with Swap sticks on
  'controls.fixed.rightStickMove': 'Right stick: move',
  'controls.fixed.leftStickAim': 'Left stick: aim',
  'tutorial.moveStickRight': 'R-Stick',
  // Lane P: the Right-hand preset row, its confirm and its announcement
  'controls.preset.row': 'Right-hand keys',
  'controls.preset.help': 'Floss, Surge and Scan, left to right.',
  'controls.preset.confirm': 'This replaces your own Floss, Surge and Scan keys. Switch?',
  'controls.preset.switch': 'Switch',
  'controls.preset.done': 'Floss, Surge and Scan are now {0}, {1} and {2}.',
  // Lane P: the remap warnings for Space (Mac only) and Enter
  'controls.warn.space': 'With Full Keyboard Access on, a Mac uses Space to press the selected item, so Space may not reach the game.',
  'controls.warn.enter': 'Enter also presses the button that has focus.',
};
