package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.session.WatchSpoken
import org.mouthlife.plaque.wear.ui.FaceAction

/**
 * The one-word voice (docs/wearos-plan.md §3.2): TextToSpeech on the watch, only an installed,
 * offline voice for the phone's coach language, the same words as the Apple Watch in all ten
 * languages, and silence (never a download, never an error) when there is no such voice.
 */
class WatchVoiceTest {
    private class FakeTts(var voiceList: List<VoiceInfo>, override var ready: Boolean = true) : TtsPort {
        val spoken = mutableListOf<Pair<String, VoiceInfo>>()
        var stops = 0
        override fun voices(): List<VoiceInfo> = voiceList
        override fun speak(text: String, voice: VoiceInfo): Boolean {
            spoken += text to voice
            return true
        }
        override fun stop() {
            stops++
        }
    }

    @Test
    fun eachCoachLanguageHasTheAppleWatchsVoiceTag() {
        val want = mapOf(
            CoachLanguage.ENGLISH to "en-US", CoachLanguage.SPANISH to "es-MX", CoachLanguage.FRENCH to "fr-CA",
            CoachLanguage.JAPANESE to "ja-JP", CoachLanguage.CHINESE to "zh-CN", CoachLanguage.ZH_HANT to "zh-TW",
            CoachLanguage.ZH_HK to "zh-HK", CoachLanguage.KOREAN to "ko-KR", CoachLanguage.PORTUGUESE to "pt-BR",
            CoachLanguage.GERMAN to "de-DE",
        )
        assertEquals(CoachLanguage.entries.toSet(), want.keys)
        for ((lang, tag) in want) assertEquals(tag, WatchVoiceMatch.voiceTag(lang))
    }

    @Test
    fun voicesRankAsSwiftsCoachVoiceMatchRanksThem() {
        // the cases of Swift's ChineseLocaleTests.testVoiceTierPrefersRegionThenSpeech
        fun tier(v: String, l: CoachLanguage) = WatchVoiceMatch.tier(v, l)
        assertTrue(tier("zh-TW", CoachLanguage.ZH_HANT) > tier("zh-CN", CoachLanguage.ZH_HANT))
        assertTrue(tier("zh-CN", CoachLanguage.ZH_HANT) > tier("zh-HK", CoachLanguage.ZH_HANT))
        assertTrue(tier("zh-HK", CoachLanguage.ZH_HANT) > 0)
        assertTrue(tier("zh-CN", CoachLanguage.CHINESE) > tier("zh-TW", CoachLanguage.CHINESE))
        assertTrue(tier("zh-TW", CoachLanguage.CHINESE) > tier("zh-HK", CoachLanguage.CHINESE))
        assertTrue(tier("zh-HK", CoachLanguage.ZH_HK) > tier("yue-HK", CoachLanguage.ZH_HK))
        assertTrue(tier("yue-HK", CoachLanguage.ZH_HK) > tier("zh-TW", CoachLanguage.ZH_HK))
        assertTrue(tier("zh-TW", CoachLanguage.ZH_HK) > tier("zh-CN", CoachLanguage.ZH_HK))
        assertTrue(tier("zh-CN", CoachLanguage.ZH_HK) > 0)
        assertTrue(tier("en-US", CoachLanguage.ENGLISH) > tier("en-GB", CoachLanguage.ENGLISH))
        assertTrue(tier("en-GB", CoachLanguage.ENGLISH) > 0)
        assertEquals(0, tier("ja-JP", CoachLanguage.CHINESE))
        assertEquals(0, tier("zh-CN", CoachLanguage.JAPANESE))
        // Android writes tags with underscores and in any case
        assertEquals(5, tier("EN_us", CoachLanguage.ENGLISH))
        // testBestVoiceRanksTierBeforeQuality
        val voices = listOf("yue-HK" to 3, "zh-CN" to 1, "zh-TW" to 1)
        assertEquals(1, WatchVoiceMatch.bestIndex(voices, CoachLanguage.CHINESE))
        assertEquals(2, WatchVoiceMatch.bestIndex(voices, CoachLanguage.ZH_HANT))
        assertEquals(0, WatchVoiceMatch.bestIndex(voices, CoachLanguage.ZH_HK))
        assertEquals(1, WatchVoiceMatch.bestIndex(listOf("zh-TW" to 1, "zh-TW" to 3), CoachLanguage.ZH_HANT))
        assertNull(WatchVoiceMatch.bestIndex(listOf("ja-JP" to 3), CoachLanguage.CHINESE))
    }

    @Test
    fun theExactInstalledVoiceIsUsedInEveryLanguage() {
        val all = CoachLanguage.entries.map { VoiceInfo(WatchVoiceMatch.voiceTag(it), quality = 300, local = true) }
        // a better network voice for every language is never used
        val network = CoachLanguage.entries.map { VoiceInfo(WatchVoiceMatch.voiceTag(it), quality = 500, local = false) }
        val tts = FakeTts(network + all)
        val voice = WatchVoice(tts)
        for (lang in CoachLanguage.entries) {
            voice.say("word", lang)
            val (_, used) = tts.spoken.last()
            assertEquals(WatchVoiceMatch.voiceTag(lang), used.tag)
            assertTrue(used.local)
        }
        assertEquals(CoachLanguage.entries.size, tts.spoken.size)
    }

    @Test
    fun withoutAnInstalledVoiceTheWatchIsSilent() {
        val tts = FakeTts(listOf(VoiceInfo("de-DE", 400, local = false), VoiceInfo("en-US", 300, local = true)))
        val voice = WatchVoice(tts)
        assertFalse(voice.speak("Putzen", CoachLanguage.GERMAN))
        assertTrue(tts.spoken.isEmpty())
        // English is not read out in place of German either
        assertFalse(voice.speak("Putzen", CoachLanguage.GERMAN))
        // not ready yet: silent too
        tts.ready = false
        assertFalse(voice.speak("Brush", CoachLanguage.ENGLISH))
        assertTrue(tts.spoken.isEmpty())
        tts.ready = true
        assertTrue(voice.speak("Brush", CoachLanguage.ENGLISH))
    }

    @Test
    fun cantoneseFallsBackToTaiwanMandarinBeforeMainland() {
        val tts = FakeTts(listOf(VoiceInfo("zh-CN", 400, true), VoiceInfo("zh-TW", 200, true)))
        WatchVoice(tts).say("搞掂。", CoachLanguage.ZH_HK)
        assertEquals("zh-TW", tts.spoken.single().second.tag)
    }

    @Test
    fun aRitualSpeaksTheAppleWatchsWordsInEachOfTheTenLanguages() {
        val copy = Fixture.obj(Fixture.root["copy"])
        val watchWords = Fixture.obj(copy["watchWords"])
        val spoken = Fixture.obj(copy["spoken"])
        val quarters = Fixture.obj(copy["spokenQuadrant"])
        for (lang in CoachLanguage.entries) {
            val rig = Rig()
            rig.runtime.received(WatchPhoneSettings(includeRinse = true, rinseSec = 30.0, language = lang, revision = 1.0))
            rig.runtime.handle(FaceAction.START)
            rig.scheduler.advance(121.0)
            rig.runtime.handle(FaceAction.TAP_START)
            rig.scheduler.advance(46.0)
            rig.runtime.handle(FaceAction.TAP_START)
            rig.scheduler.advance(31.0)
            val q = Fixture.list(quarters[lang.code]).map { it as String }
            val s = Fixture.obj(spoken[lang.code])
            val want = listOf(
                Fixture.obj(watchWords[lang.code])["brush"] as String, q[1], q[2], q[3],
                s["floss"] as String, s["rinse"] as String, s["done"] as String,
            )
            assertEquals("$lang", want, rig.out.said.map { it.first })
            assertTrue("$lang", rig.out.said.all { it.second == lang })
        }
    }

    @Test
    fun theDiaryNamesTheVoiceUsedOrWhyTheWatchStayedSilent() {
        // the emulator half (W4e) reads which languages have an offline voice on an image, and
        // what the fallback did, from these lines
        val lines = mutableListOf<String>()
        val tts = FakeTts(
            listOf(
                VoiceInfo("en-US", 400, local = true, name = "en-us-x-tpf-local"),
                VoiceInfo("de-DE", 400, local = false, name = "de-de-x-nfh-network"),
                VoiceInfo("fr-FR", 300, local = true, name = "fr-fr-x-frc-local"),
            ),
        )
        val voice = WatchVoice(tts) { lines += it }
        voice.say("Brush", CoachLanguage.ENGLISH)
        assertEquals("voice en: \"Brush\" with en-us-x-tpf-local (en-US)", lines.last())
        voice.say("Putzen", CoachLanguage.GERMAN)
        // the network voice is not offered; the offline ones the image has are listed
        assertEquals("voice de: silent, no installed voice (offline: en-US, fr-FR)", lines.last())
        tts.ready = false
        voice.say("Brush", CoachLanguage.ENGLISH)
        assertEquals("voice en: silent, engine not ready", lines.last())
        assertEquals(1, tts.spoken.size)
        // without a diary nothing is written and nothing changes
        assertFalse(WatchVoice(FakeTts(emptyList())).speak("Brush", CoachLanguage.ENGLISH))
    }

    @Test
    fun withTalkBackOnEachCueIsSpokenOnce() {
        val every = listOf(WatchSpoken.Brush, WatchSpoken.Floss, WatchSpoken.Rinse, WatchSpoken.Done) +
            BrushQuadrant.entries.map { WatchSpoken.Quadrant(it) }
        // without a screen reader the coach says every word
        for (word in every) assertTrue("$word", CoachOverScreenReader.speaks(word, screenReaderOn = false))
        // with one, the quarter number is left to TalkBack, which reads the new quarter's place
        // (FaceModelTest: the announcement changes there); the rest have no announcement of their own
        for (q in BrushQuadrant.entries) assertFalse("$q", CoachOverScreenReader.speaks(WatchSpoken.Quadrant(q), screenReaderOn = true))
        for (word in listOf(WatchSpoken.Brush, WatchSpoken.Floss, WatchSpoken.Rinse, WatchSpoken.Done)) {
            assertTrue("$word", CoachOverScreenReader.speaks(word, screenReaderOn = true))
        }
    }

    @Test
    fun aScreenReaderIsExploreByTouchOrASpokenFeedbackService() {
        assertFalse(CoachOverScreenReader.on(touchExploration = false, spokenFeedbackServices = 0))
        assertTrue(CoachOverScreenReader.on(touchExploration = true, spokenFeedbackServices = 0))
        assertTrue(CoachOverScreenReader.on(touchExploration = false, spokenFeedbackServices = 1))
        assertTrue(CoachOverScreenReader.on(touchExploration = true, spokenFeedbackServices = 2))
    }

    @Test
    fun stoppingTheVoiceStopsTheEngine() {
        val tts = FakeTts(emptyList())
        WatchVoice(tts).stop()
        assertEquals(1, tts.stops)
    }
}
