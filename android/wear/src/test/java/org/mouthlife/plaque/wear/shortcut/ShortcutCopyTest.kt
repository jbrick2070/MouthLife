package org.mouthlife.plaque.wear.shortcut

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.Fixture
import org.mouthlife.plaque.wear.Fixture.obj
import org.mouthlife.plaque.wear.R
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * The Tile's and the complication's words (slice W4b): Swift's "Brush" in the coach language, and
 * the names the system's pickers show, written into Android resources by `scripts/wear-copy.mjs`
 * from the same fixture (no word is written by hand).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ShortcutCopyTest {
    private val watchWords = obj(obj(Fixture.root["copy"])["watchWords"])

    private fun swiftBrush(lang: CoachLanguage): String = obj(watchWords[lang.code])["brush"] as String

    @Test
    fun theLabelIsSwiftsBrushInEveryLanguage() {
        for (lang in CoachLanguage.entries) assertEquals(lang.code, swiftBrush(lang), ShortcutCopy.label(lang))
    }

    @Test
    fun talkBackNamesTheWordAndTheApp() {
        for (lang in CoachLanguage.entries) {
            val d = ShortcutCopy.description(lang)
            assertEquals(lang.code, "${swiftBrush(lang)}, MouthLife", d)
        }
        assertEquals(RuntimeEnvironment.getApplication().getString(R.string.app_name), ShortcutCopy.APP_NAME)
    }

    /**
     * The pickers name the Tile and the complication in the watch's own language, from resources:
     * each watch locale reads the word of the coach language that locale would choose (§1), so a
     * Taiwan watch reads zh-Hant, a Hong Kong or Macau watch zh-HK, and a language the coach does
     * not speak reads English.
     */
    @Test
    fun thePickerNameFollowsTheWatchLocaleLikeTheCoach() {
        val cases = listOf(
            "" to CoachLanguage.ENGLISH,
            "en-rGB" to CoachLanguage.ENGLISH,
            "es" to CoachLanguage.SPANISH,
            "es-rMX" to CoachLanguage.SPANISH,
            "fr-rCA" to CoachLanguage.FRENCH,
            "ja" to CoachLanguage.JAPANESE,
            "zh-rCN" to CoachLanguage.CHINESE,
            "b+zh+Hans+SG" to CoachLanguage.CHINESE,
            "zh-rTW" to CoachLanguage.ZH_HANT,
            "b+zh+Hant" to CoachLanguage.ZH_HANT,
            "zh-rHK" to CoachLanguage.ZH_HK,
            "zh-rMO" to CoachLanguage.ZH_HK,
            "ko" to CoachLanguage.KOREAN,
            "pt-rBR" to CoachLanguage.PORTUGUESE,
            "pt-rPT" to CoachLanguage.PORTUGUESE,
            "de-rAT" to CoachLanguage.GERMAN,
            "it" to CoachLanguage.ENGLISH,
        )
        for ((qualifier, lang) in cases) {
            RuntimeEnvironment.setQualifiers(if (qualifier.isEmpty()) "+" else "+$qualifier")
            val context = RuntimeEnvironment.getApplication()
            assertEquals("watch locale '$qualifier'", swiftBrush(lang), context.getString(R.string.shortcut_brush))
        }
    }

    @Test
    fun theAppNameIsNotTranslated() {
        for (q in listOf("de", "ja", "zh-rTW")) {
            RuntimeEnvironment.setQualifiers("+$q")
            assertEquals("MouthLife", RuntimeEnvironment.getApplication().getString(R.string.app_name))
        }
    }

    @Test
    fun theWordsAreShortEnoughForAShortTextComplication() {
        // Wear OS asks for at most 7 characters in a short-text complication; each language's word is
        // checked here so a longer one is a decision, not a surprise (es "Cepillar" is 8: noted in the plan)
        val long = CoachLanguage.entries.filter { ShortcutCopy.label(it).length > 7 }.map { it.code }
        assertEquals(listOf("es"), long)
        for (lang in CoachLanguage.entries) assertTrue(lang.code, ShortcutCopy.label(lang).isNotBlank())
    }
}
