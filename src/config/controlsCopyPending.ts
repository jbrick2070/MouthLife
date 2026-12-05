/**
 * Controls copy that is final (design §2.15) but has no caller yet.
 *
 * The string extractor (scripts/i18n-extract.mjs) only lists text that appears in scanned source, so
 * these literals let the English and its 7 translations land before the Ship 2 slices that show them.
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
  // 2.6: hold options and the toggle's pill and toasts
  'controls.floss.tap': 'Tap',
  'controls.floss.repeat': 'Hold to repeat',
  'controls.floss.help': 'Hold to keep flossing without tapping.',
  'controls.surge.press': 'Press',
  'controls.surge.autoFire': 'Fire when full',
  'controls.surge.help': 'Fires by itself as soon as the meter fills.',
  'controls.scrub.togglePill': 'Scrub on',
  'controls.toast.autoOn': 'Auto-scrub on. {0} turns it off.',
  'controls.toast.autoOff': 'Auto-scrub off. {0} turns it on.',

  // 2.7 / 2.8: remap rows, capture, conflicts, refusals, resets and the options they add
  'controls.rowHint': 'Double-tap to change',
  'controls.change': 'Change controls',
  'controls.layoutNamesFill': 'Key names fill in as you press them.',
  'controls.compact.more': 'All controls',
  'controls.remap.add': 'Add',
  'controls.remap.remove': 'Remove {0} from {1}',
  'controls.remap.slot': '{0}, slot {1}, {2}',
  'controls.remap.change': 'Change',
  'controls.capture.prompt': 'Press a key, mouse button or controller button for {0}…',
  'controls.capture.chooseList': 'Choose from a list…',
  'controls.capture.done': '{0} is now {1}.',
  'controls.list.title': 'Choose for {0}',
  'controls.list.use': 'Use {0}',
  'controls.conflict.already': '{0} is already {1}.',
  'controls.conflict.swap': 'Swap',
  'controls.conflict.replace': 'Replace',
  'controls.refuse.cantUse': "{0} can't be used.",
  'controls.refuse.cantUseGlobal': "{0} can't be used for Mute or Full screen.",
  'controls.refuse.needsKey': '{0} needs at least one key.',
  'controls.refuse.needsButton': '{0} needs at least one button.',
  'controls.preset.custom': 'Custom',
  'controls.reset.row': 'Reset this row',
  'controls.reset.input': 'Reset {0}',
  'controls.reset.input.confirm': 'Reset all {0} controls to the default?',
  'controls.reset.input.done': '{0} controls are back to the default.',
  'controls.resetAll': 'Reset all controls',
  'controls.resetAll.confirm': 'Reset every control and control option to the default? Your other settings stay.',
  'controls.resetAll.done': 'All controls are back to the default.',
  'controls.option.swapSticks': 'Swap sticks',
  'controls.option.buttonNames': 'Button names',
  'controls.glyphs.generic': 'Generic',

  // 2.9: the controller-source note (F9)
  'controls.note.padSource': 'Your controller settings in System Settings are not used while you have custom controller buttons here.',

  // The layout notice (A33, dormant until 2.12) and the controller toast that 2.12 turns on
  'controls.notice.layout':
    'Controls changed: {0}, {1} and {2} now Floss, Surge and Scan ({3}, {4} and {5} still work). Controller: {6} Floss, {7} Scan, {8} turns Auto-scrub on and off.',
  'controls.notice.ok': 'OK',
  'controls.toast.padView': 'Controller connected. Press {0} to see the controls.',
};
