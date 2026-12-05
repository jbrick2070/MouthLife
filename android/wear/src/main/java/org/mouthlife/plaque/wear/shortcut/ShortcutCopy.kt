package org.mouthlife.plaque.wear.shortcut

import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchWord

/**
 * The words on the "Brush" Tile and complication (docs/wearos-plan.md, slice W4b): Swift's stage
 * word "Brush" in the coach language, from the generated copy table, so no word here is written by
 * hand. The pickers' name is the same word in the watch's own language, from the resources that
 * `scripts/wear-copy.mjs` writes (`R.string.shortcut_brush`).
 */
object ShortcutCopy {
    /** The brand, never translated (`R.string.app_name`). */
    const val APP_NAME = "MouthLife"

    /** "Brush", "Cepillar", "歯磨き" ... : the word on the Tile's button and the short-text complication. */
    fun label(lang: CoachLanguage): String = WatchCopy.word(WatchWord.BRUSH, lang)

    /** What TalkBack reads for the tap target: the word, then the app it opens ("Brush, MouthLife"). */
    fun description(lang: CoachLanguage): String = "${label(lang)}, $APP_NAME"
}
