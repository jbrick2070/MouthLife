package org.mouthlife.plaque.wear

import org.junit.Assert.assertEquals
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture.list
import org.mouthlife.plaque.wear.Fixture.obj
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchWord
import org.mouthlife.plaque.wear.ritual.WearWord
import org.mouthlife.plaque.wear.session.WatchSpoken

/**
 * The copy table is Swift's (§3.5): fails when WatchCopyTable.kt is stale against the fixture
 * (fix: `node scripts/wear-copy.mjs --write`), and checks every lookup in all eight languages.
 */
class CopyFixtureTest {
    private val copy = obj(Fixture.root["copy"])

    @Test
    fun theLanguagesAreTheCoachsEight() {
        assertEquals(list(copy["languages"]), CoachLanguage.entries.map { it.code })
    }

    @Test
    fun everyWordMatchesSwiftInEveryLanguage() {
        val watch = obj(copy["watchWords"])
        val wear = obj(copy["wearWords"])
        for (lang in CoachLanguage.entries) {
            val w = obj(watch[lang.code])
            assertEquals("${lang.code}: stale WatchCopyTable.kt (node scripts/wear-copy.mjs --write)", w.keys, WatchWord.entries.map { it.raw }.toSet())
            for (word in WatchWord.entries) assertEquals("${lang.code} ${word.raw}", w[word.raw], WatchCopy.word(word, lang))
            val e = obj(wear[lang.code])
            assertEquals("${lang.code}: stale WatchCopyTable.kt (node scripts/wear-copy.mjs --write)", e.keys, WearWord.entries.map { it.raw }.toSet())
            for (word in WearWord.entries) assertEquals("${lang.code} ${word.raw}", e[word.raw], WatchCopy.word(word, lang))
        }
    }

    @Test
    fun headlinesSpokenWordsAndTalkBackLinesMatchSwift() {
        for (lang in CoachLanguage.entries) {
            val l = lang.code
            assertEquals(l, list(obj(copy["quadrantLabels"])[l]), BrushQuadrant.entries.map { WatchCopy.quadrantLabel(it, lang) })
            assertEquals(l, list(obj(copy["spokenQuadrant"])[l]), BrushQuadrant.entries.map { WatchSpoken.Quadrant(it).text(lang) })
            val spoken = obj(obj(copy["spoken"])[l])
            assertEquals("$l brush", spoken["brush"], WatchSpoken.Brush.text(lang))
            assertEquals("$l floss", spoken["floss"], WatchSpoken.Floss.text(lang))
            assertEquals("$l rinse", spoken["rinse"], WatchSpoken.Rinse.text(lang))
            assertEquals("$l done", spoken["done"], WatchSpoken.Done.text(lang))
            val lines = BrushQuadrant.entries.flatMap { q -> BrushSurface.entries.map { WatchCopy.brushingAccessibility(q, it, lang) } }
            assertEquals(l, list(obj(copy["brushingAccessibility"])[l]), lines)
        }
    }

    @Test
    fun thePhonesLanguageFallsBackLikeSwift() {
        for (c in list(copy["systemDefault"]).map(::obj)) {
            @Suppress("UNCHECKED_CAST")
            val preferred = c["preferred"] as List<String>
            assertEquals("$preferred", c["expect"], CoachLanguage.detectSystemDefault(preferred).code)
        }
    }
}
