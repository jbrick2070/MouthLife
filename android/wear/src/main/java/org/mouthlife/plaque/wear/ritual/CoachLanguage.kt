package org.mouthlife.plaque.wear.ritual

/**
 * The coach's ten languages (twin of Swift `CoachLanguage`). The watch speaks and writes the one
 * chosen on the phone, which may differ from the watch's own locale (docs/wearos-plan.md §1).
 *
 * Chinese comes three ways: `zh` is Simplified, `zh-Hant` is Traditional as written in Taiwan,
 * `zh-HK` is Traditional as written in Hong Kong and Macau (spoken in Cantonese), and reads
 * Taiwan's words wherever it has none of its own ([copyFallback]).
 */
enum class CoachLanguage(val code: String) {
    ENGLISH("en"),
    SPANISH("es"),
    FRENCH("fr"),
    JAPANESE("ja"),
    CHINESE("zh"),
    ZH_HANT("zh-Hant"),
    ZH_HK("zh-HK"),
    KOREAN("ko"),
    PORTUGUESE("pt"),
    GERMAN("de");

    /** Where a copy table without this language's word reads instead (Swift `copyFallback`). */
    val copyFallback: CoachLanguage?
        get() = if (this == ZH_HK) ZH_HANT else null

    companion object {
        fun fromCode(code: String?): CoachLanguage? = entries.firstOrNull { it.code == code }

        /**
         * Which Chinese a language tag asks for (Swift `chineseVariant(forTag:)`): the script decides
         * first (Hans or Hant), then the region (Hong Kong and Macau: zh-HK; Taiwan: zh-Hant;
         * anywhere else: Simplified). Cantonese (`yue`) is zh-HK. `null` for a tag that is not Chinese.
         */
        fun chineseVariant(tag: String): CoachLanguage? {
            val parts = tag.lowercase().replace('_', '-').split('-').filter { it.isNotEmpty() }
            val primary = parts.firstOrNull() ?: return null
            if (primary !in setOf("zh", "yue", "cmn")) return null
            val rest = parts.drop(1)
            val script = rest.firstOrNull { it.length == 4 }
            val region = rest.firstOrNull { it.length == 2 || (it.length == 3 && it.all(Char::isDigit)) }
            if (script == "hans") return CHINESE
            if (primary == "yue" || region == "hk" || region == "mo") return ZH_HK
            if (script == "hant" || region == "tw") return ZH_HANT
            return CHINESE
        }

        /** The first preferred language the coach speaks, else English (Swift `detectSystemDefault`). */
        fun detectSystemDefault(preferredLanguages: List<String>): CoachLanguage {
            for (tag in preferredLanguages) {
                chineseVariant(tag)?.let { return it }
                when (tag.lowercase().replace('_', '-').split('-').firstOrNull { it.isNotEmpty() }) {
                    "es" -> return SPANISH
                    "fr" -> return FRENCH
                    "ja" -> return JAPANESE
                    "ko" -> return KOREAN
                    "pt" -> return PORTUGUESE
                    "de" -> return GERMAN
                    "en" -> return ENGLISH
                }
            }
            return ENGLISH
        }
    }
}
