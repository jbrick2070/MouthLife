package org.mouthlife.plaque.wear.shortcut

import org.junit.Assert.assertEquals
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.CoachLanguage

/**
 * The Tile and the complication are drawn by the system from what the app last gave it, so when the
 * phone's coach language changes the app asks for both again (slice W4b), once per change.
 */
class LanguageWatchTest {
    @Test
    fun asksOncePerChangeAndNotForTheSameLanguage() {
        val asked = mutableListOf<CoachLanguage>()
        val watch = LanguageWatch(CoachLanguage.ENGLISH) { asked += it }
        watch.check(CoachLanguage.ENGLISH)
        watch.check(CoachLanguage.ENGLISH)
        assertEquals(emptyList<CoachLanguage>(), asked)
        watch.check(CoachLanguage.ZH_HK)
        watch.check(CoachLanguage.ZH_HK)
        watch.check(CoachLanguage.ZH_HANT)
        watch.check(CoachLanguage.ENGLISH)
        assertEquals(listOf(CoachLanguage.ZH_HK, CoachLanguage.ZH_HANT, CoachLanguage.ENGLISH), asked)
    }
}
