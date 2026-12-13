package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.session.WatchSpoken

/**
 * A text-to-speech voice: its language tag, quality, whether it is installed and offline, and the
 * engine's own name for it.
 */
data class VoiceInfo(val tag: String, val quality: Int, val local: Boolean, val name: String = tag)

/** The watch's TextToSpeech engine, as the voice needs it (Android side: AndroidTts). */
interface TtsPort {
    /** The engine has started; until then nothing is said. */
    val ready: Boolean
    fun voices(): List<VoiceInfo>
    /** Says [text] with [voice], replacing anything being said; false when the engine refused. */
    fun speak(text: String, voice: VoiceInfo): Boolean
    fun stop()
}

/**
 * How well a voice fits a coach language: twin of Swift `CoachVoiceMatch` and the phone's
 * `VoiceMatch.java`. The exact region is best; for Chinese the kind of speech (Mandarin or
 * Cantonese) comes next; quality only decides inside a tier. 0 = never use it.
 */
object WatchVoiceMatch {
    /** Swift `CoachLanguage.bcp47VoiceCode`. */
    fun voiceTag(lang: CoachLanguage): String = when (lang) {
        CoachLanguage.ENGLISH -> "en-US"
        CoachLanguage.SPANISH -> "es-MX"
        CoachLanguage.FRENCH -> "fr-CA"
        CoachLanguage.JAPANESE -> "ja-JP"
        CoachLanguage.CHINESE -> "zh-CN"
        CoachLanguage.ZH_HANT -> "zh-TW"
        CoachLanguage.ZH_HK -> "zh-HK"
        CoachLanguage.KOREAN -> "ko-KR"
        CoachLanguage.PORTUGUESE -> "pt-BR"
        CoachLanguage.GERMAN -> "de-DE"
    }

    private enum class Speech { MANDARIN, CANTONESE }

    private fun parts(tag: String): List<String> =
        tag.lowercase(java.util.Locale.ROOT).replace('_', '-').split('-').filter { it.isNotEmpty() }

    private fun speech(p: List<String>): Speech? = when (p.firstOrNull()) {
        "yue" -> Speech.CANTONESE
        "cmn" -> Speech.MANDARIN
        "zh" -> if (p.contains("hk") || p.contains("mo") || p.contains("yue")) Speech.CANTONESE else Speech.MANDARIN
        else -> null
    }

    private fun region(p: List<String>): String = p.drop(1).firstOrNull { it.length == 2 } ?: ""

    fun tier(voiceTag: String, lang: CoachLanguage): Int {
        val voice = parts(voiceTag)
        val want = parts(voiceTag(lang))
        if (voice == want) return 5
        val wantSpeech = speech(want)
        if (wantSpeech != null) {
            val voiceSpeech = speech(voice) ?: return 0
            if (voiceSpeech == wantSpeech) return if (region(voice) == region(want)) 4 else 3
            // Cantonese wanted: Taiwan Mandarin reads the same Traditional text, so it comes first
            if (wantSpeech == Speech.CANTONESE) return if (region(voice) == "tw") 2 else 1
            return 1
        }
        return if (voice.firstOrNull() == want.firstOrNull()) 1 else 0
    }

    /** Index of the best of (tag, quality) pairs: the tier first, then the quality; null when none fits. */
    fun bestIndex(voices: List<Pair<String, Int>>, lang: CoachLanguage): Int? {
        var best: Triple<Int, Int, Int>? = null
        for ((i, v) in voices.withIndex()) {
            val t = tier(v.first, lang)
            if (t <= 0) continue
            val b = best
            if (b != null && (b.second > t || (b.second == t && b.third >= v.second))) continue
            best = Triple(i, t, v.second)
        }
        return best?.first
    }
}

/**
 * The coach's word and TalkBack together: each cue is spoken once, never twice over itself.
 *
 * The running face announces where to brush through a polite live region (WatchFaces' mouth,
 * [org.mouthlife.plaque.wear.ui.ActiveModel.cue]); TalkBack reads it whenever it changes. Of the
 * coach's words only the quarter number falls on such a change (the new quarter's place is read),
 * so with a screen reader on that word is left to TalkBack. "Brush", "Floss", "Rinse" and "Done"
 * stay: Floss and Rinse start on a tap on their Start card, whose announcement does not change;
 * Done replaces the running face with one that has no live region; and Brush names the stage as
 * the running face comes up from Ready, which the announcement (a place in the mouth) does not.
 * The taps on the wrist are never changed.
 */
object CoachOverScreenReader {
    /** Whether the coach says [word] aloud, with a screen reader on ([screenReaderOn]) or not. */
    fun speaks(word: WatchSpoken, screenReaderOn: Boolean): Boolean =
        !screenReaderOn || word !is WatchSpoken.Quadrant

    /**
     * Whether a screen reader is on: TalkBack's explore by touch, or any enabled accessibility
     * service that gives spoken feedback (counted in [spokenFeedbackServices]).
     */
    fun on(touchExploration: Boolean, spokenFeedbackServices: Int): Boolean =
        touchExploration || spokenFeedbackServices > 0
}

/**
 * The coach's one word per change on the watch ("Brush", the quarter numbers, "Floss", "Rinse",
 * "Done"), in the phone's coach language. Only an installed, offline voice is used (the phone
 * plugin's rule): with none, silence, never a download and never an error. Each word notes in the
 * debug diary ([note]) the voice it was said with, or why it was not said, with the offline voices
 * the watch has (what the emulator half of W4 reads).
 */
class WatchVoice(private val tts: TtsPort, private val note: (String) -> Unit = {}) : VoicePort {
    /** Says [text]; false when it stayed silent (engine not ready, or no installed voice for [lang]). */
    fun speak(text: String, lang: CoachLanguage): Boolean {
        if (text.isEmpty()) return false
        if (!tts.ready) {
            note("voice ${lang.code}: silent, engine not ready")
            return false
        }
        val local = try {
            tts.voices().filter { it.local }
        } catch (_: RuntimeException) {
            // some engines throw while their data is not installed yet
            note("voice ${lang.code}: silent, the engine could not list its voices")
            return false
        }
        val i = WatchVoiceMatch.bestIndex(local.map { it.tag to it.quality }, lang)
        if (i == null) {
            val offline = local.map { it.tag }.distinct().sorted().joinToString(", ").ifEmpty { "none" }
            note("voice ${lang.code}: silent, no installed voice (offline: $offline)")
            return false
        }
        val v = local[i]
        val said = tts.speak(text, v)
        note("voice ${lang.code}: \"$text\" with ${v.name} (${v.tag})" + if (said) "" else ", refused by the engine")
        return said
    }

    override fun say(text: String, lang: CoachLanguage) {
        speak(text, lang)
    }

    override fun stop() = tts.stop()
}
