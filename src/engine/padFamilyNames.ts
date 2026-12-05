// The controller families' brand names for the Controls screen's "Button names" choice (K10). Brand
// names stay as they are in every language, so they live outside the scanned UI folders and never
// reach the string list (src/i18n) or the translators.

import type { PadGlyphs } from './controls/controlBindings';

export const PAD_BRAND_NAMES: Readonly<Record<Exclude<PadGlyphs, 'auto' | 'generic'>, string>> = {
  xbox: 'Xbox',
  playstation: 'PlayStation',
  nintendo: 'Nintendo',
};
