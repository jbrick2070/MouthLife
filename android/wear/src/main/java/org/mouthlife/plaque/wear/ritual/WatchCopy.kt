package org.mouthlife.plaque.wear.ritual

/**
 * The watch's words in the coach language the phone chose (twin of Swift `WatchCopy`, plus the
 * Wear-only words, quarter headlines and spoken words). The table is generated from Swift.
 */
object WatchCopy {
    /** This language's row, else the row its [CoachLanguage.copyFallback] chain reaches, else English's (Swift `row(in:)`). */
    internal fun <T> pick(table: Map<String, T>, lang: CoachLanguage): T {
        var at: CoachLanguage? = lang
        while (at != null) {
            table[at.code]?.let { return it }
            at = at.copyFallback
        }
        return table.getValue(CoachLanguage.ENGLISH.code)
    }

    /** One word, following the fallback chain word by word, else English's (Swift `value(_:in:)`). */
    internal fun <V> value(table: Map<String, Map<String, V>>, key: String, lang: CoachLanguage): V {
        var at: CoachLanguage? = lang
        while (at != null) {
            table[at.code]?.get(key)?.let { return it }
            at = at.copyFallback
        }
        return table.getValue(CoachLanguage.ENGLISH.code).getValue(key)
    }

    fun word(w: WatchWord, lang: CoachLanguage): String = value(WatchCopyTable.watchWords, w.raw, lang)

    fun word(w: WearWord, lang: CoachLanguage): String = value(WatchCopyTable.wearWords, w.raw, lang)

    /** The surface being brushed, as one word. */
    fun surface(s: BrushSurface, lang: CoachLanguage): String = when (s) {
        BrushSurface.OUTER_CHEEK -> word(WatchWord.OUTSIDE, lang)
        BrushSurface.CHEWING_GROOVES -> word(WatchWord.CHEWING, lang)
        BrushSurface.INNER_TONGUE -> word(WatchWord.INSIDE, lang)
    }

    /** The rinse step (0, 1, 2) as one or two words. */
    fun rinseStep(step: Int, lang: CoachLanguage): String = when (step) {
        0 -> word(WatchWord.SWISH, lang)
        1 -> word(WatchWord.BETWEEN_TEETH, lang)
        else -> word(WatchWord.LAST_SWISH, lang)
    }

    /** The quarter's headline (Swift `BrushCoachCopy.quadrantLabel`). */
    fun quadrantLabel(q: BrushQuadrant, lang: CoachLanguage): String = pick(WatchCopyTable.quadrantLabels, lang)[q.ordinal]

    /** What TalkBack reads for the brushing face, e.g. "TOP RIGHT, Outside. 1 / 4". */
    fun brushingAccessibility(q: BrushQuadrant, s: BrushSurface, lang: CoachLanguage): String =
        "${quadrantLabel(q, lang)}, ${surface(s, lang)}. ${q.ordinal + 1} / 4"

    /** The spoken quarter number ("One" ... "Four"). */
    fun spokenQuadrantNumber(q: BrushQuadrant, lang: CoachLanguage): String = pick(WatchCopyTable.spokenQuadrant, lang)[q.ordinal]

    /** "Brush", "Floss", "Rinse" or "Done", spoken. */
    fun spoken(key: String, lang: CoachLanguage): String = pick(WatchCopyTable.spoken, lang).getValue(key)
}
