package org.mouthlife.plaque.wear.ritual

/**
 * The coach's eight languages (twin of Swift `CoachLanguage`). The watch speaks and writes the one
 * chosen on the phone, which may differ from the watch's own locale (docs/wearos-plan.md §1).
 */
enum class CoachLanguage(val code: String) {
    ENGLISH("en"),
    SPANISH("es"),
    FRENCH("fr"),
    JAPANESE("ja"),
    CHINESE("zh"),
    KOREAN("ko"),
    PORTUGUESE("pt"),
    GERMAN("de");

    companion object {
        fun fromCode(code: String?): CoachLanguage? = entries.firstOrNull { it.code == code }

        /** The first preferred language the coach speaks, else English (Swift `detectSystemDefault`). */
        fun detectSystemDefault(preferredLanguages: List<String>): CoachLanguage {
            for (tag in preferredLanguages) {
                val lower = tag.lowercase()
                if (lower.startsWith("es")) return SPANISH
                if (lower.startsWith("fr")) return FRENCH
                if (lower.startsWith("ja")) return JAPANESE
                if (lower.startsWith("zh")) return CHINESE
                if (lower.startsWith("ko")) return KOREAN
                if (lower.startsWith("pt")) return PORTUGUESE
                if (lower.startsWith("de")) return GERMAN
                if (lower.startsWith("en")) return ENGLISH
            }
            return ENGLISH
        }
    }
}
