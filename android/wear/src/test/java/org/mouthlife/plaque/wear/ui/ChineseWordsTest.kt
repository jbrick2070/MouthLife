package org.mouthlife.plaque.wear.ui

import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchCopyTable
import org.mouthlife.plaque.wear.ritual.WatchWord
import org.mouthlife.plaque.wear.ritual.WearWord
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The watch's Chinese languages: Simplified, Traditional (Taiwan) and Traditional (Hong Kong). */
private val chinese = listOf(CoachLanguage.CHINESE, CoachLanguage.ZH_HANT, CoachLanguage.ZH_HK)

/** Every word the watch draws in [lang] (the quarter headlines too, though only TalkBack reads them now). */
private fun drawnCopy(lang: CoachLanguage): List<String> =
    WatchWord.entries.map { WatchCopy.word(it, lang) } +
        WearWord.entries.map { WatchCopy.word(it, lang) } +
        WatchCopy.pick(WatchCopyTable.quadrantLabels, lang)

/** Where a line ending at [end] of [drawn] breaks [original] (the same text without word joiners). */
private fun breakInOriginal(drawn: String, end: Int): Int = drawn.substring(0, end).count { it != ChineseWords.JOIN }

/** Where in [original] the listed word a break at [at] falls inside is, if it falls inside one. */
private fun spanSplitAt(original: String, at: Int): IntRange? = ChineseWords.spans(original).firstOrNull { at > it.first && at <= it.last }

/** The listed word a break at [at] of [original] falls inside, if any. */
private fun wordSplitAt(original: String, at: Int): String? = spanSplitAt(original, at)?.let { original.substring(it.first, it.last + 1) }

/**
 * W3d: in zh, zh-Hant and zh-HK a line of watch text breaks between words, never inside one ("請在
 * 手機上安 / 裝 MouthLife" split 安裝, "install"). Chinese has no spaces, so the faces join the
 * characters of each word with a word joiner ([ChineseWords]).
 */
class ChineseWordsTest {
    @Test
    fun everyChineseWordTheWatchDrawsIsListed() {
        // a run of Chinese characters is listed words and the few one-character words between them;
        // a new word in the copy table fails here until it is listed (or named a one-character word)
        val single = setOf('请', '請', '在', '上', '到', '已', '再')
        val missing = mutableListOf<String>()
        for (lang in chinese) {
            for (text in drawnCopy(lang)) {
                val covered = BooleanArray(text.length)
                for (s in ChineseWords.spans(text)) for (i in s) covered[i] = true
                for (i in text.indices) {
                    val c = text[i]
                    if (Character.UnicodeScript.of(c.code) == Character.UnicodeScript.HAN && !covered[i] && c !in single) {
                        missing += "${lang.code} \"$text\": '$c' at $i"
                    }
                }
            }
        }
        assertTrue("Chinese words not in ChineseWords.words:\n" + missing.joinToString("\n"), missing.isEmpty())
    }

    @Test
    fun theInstallLineIsDrawnWithItsWordsJoined() {
        val j = ChineseWords.JOIN
        assertEquals("請在手${j}機上安${j}裝 MouthLife", ChineseWords.keepWhole("請在手機上安裝 MouthLife", CoachLanguage.ZH_HANT))
        assertEquals("請在手${j}機上安${j}裝 MouthLife", ChineseWords.keepWhole("請在手機上安裝 MouthLife", CoachLanguage.ZH_HK))
        assertEquals("请在手${j}机上安${j}装 MouthLife", ChineseWords.keepWhole("请在手机上安装 MouthLife", CoachLanguage.CHINESE))
        assertEquals("正${j}在傳${j}送", ChineseWords.keepWhole("正在傳送", CoachLanguage.ZH_HANT))
        assertEquals("乾${j}乾${j}淨${j}淨！", ChineseWords.keepWhole("乾乾淨淨！", CoachLanguage.ZH_HANT))
    }

    @Test
    fun otherLanguagesAreDrawnAsWritten() {
        // Japanese keeps its own phrase breaking (and "Watchに保存" as it is); Latin text is untouched
        for (lang in CoachLanguage.entries.filter { it !in chinese }) {
            for (text in drawnCopy(lang)) assertEquals(text, ChineseWords.keepWhole(text, lang))
        }
        assertEquals("請在手機上安裝 MouthLife", ChineseWords.keepWhole("請在手機上安裝 MouthLife", CoachLanguage.JAPANESE))
    }

    @Test
    fun theWordsMeanWhatTheCopySays() {
        // the joiners draw as nothing: without them the text is the copy table's, letter for letter
        for (lang in chinese) {
            for (text in drawnCopy(lang)) {
                assertEquals(text, ChineseWords.keepWhole(text, lang).filter { it != ChineseWords.JOIN })
            }
        }
    }
}

/** The joined words hold together when Android lays the text out, at every width a face could give it. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class ChineseLineBreakTest {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun noLineBreaksInsideAChineseWordAtAnyWidth() {
        val shown = mutableStateOf("" to 40)
        var layout: TextLayoutResult? = null
        rule.setContent {
            val (text, width) = shown.value
            BasicText(
                text, Modifier.width(width.dp),
                style = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.Black, lineBreak = Lines),
                onTextLayout = { layout = it },
            )
        }
        val bad = mutableListOf<String>()
        for (lang in chinese) {
            for (original in drawnCopy(lang).distinct()) {
                val drawn = ChineseWords.keepWhole(original, lang)
                for (width in 40..160 step 6) {
                    shown.value = drawn to width
                    rule.waitForIdle()
                    val r = requireNotNull(layout)
                    for (line in 0 until r.lineCount - 1) {
                        val at = breakInOriginal(drawn, r.getLineEnd(line))
                        // a word wider than the whole line has to break; one that fits never does
                        val span = spanSplitAt(original, at) ?: continue
                        val word = original.substring(span.first, span.last + 1)
                        // what cannot be split: the word and any "！" or "。" after it (no line
                        // starts with one), each Chinese character about one em wide (20 dp here)
                        val unit = word.length + original.drop(span.last + 1).takeWhile { !it.isLetterOrDigit() && !it.isWhitespace() }.length
                        if (unit * 20 + 2 <= width) bad += "${lang.code} \"$original\" at $width dp: broke inside $word"
                    }
                }
            }
        }
        assertTrue("${bad.size} breaks inside a word:\n" + bad.distinct().joinToString("\n"), bad.isEmpty())
    }
}

/**
 * Every face in zh, zh-Hant and zh-HK, at font 1.0 and the largest, on each screen the captures are
 * drawn on: no line of any text breaks inside a listed word.
 */
abstract class ChineseFaceLineBreakTest(private val screen: WearScreen) {
    @get:Rule
    val rule = createComposeRule()

    private val probe = TextProbe()
    private val shown = mutableStateOf<Pair<WatchFaceState, Float>?>(null)

    private fun show(state: WatchFaceState, fontScale: Float) {
        val first = shown.value == null
        shown.value = state to fontScale
        if (first) {
            rule.setContent {
                val (s, scale) = shown.value ?: return@setContent
                Scaled(scale) {
                    CompositionLocalProvider(LocalTextProbe provides probe) {
                        WatchRoot(s, onAction = {}, timeSource = FaceHarness.fixedTime)
                    }
                }
            }
        }
        rule.waitForIdle()
    }

    @Composable
    private fun Scaled(fontScale: Float, content: @Composable () -> Unit) {
        val context = LocalContext.current
        val density = remember(fontScale) { densityAt(context, fontScale) }
        CompositionLocalProvider(LocalDensity provides density) { content() }
    }

    @Test
    fun noChineseFaceBreaksAWord() {
        val bad = mutableListOf<String>()
        for (scale in listOf(1f, LARGEST_FONT_SCALE)) {
            for (lang in chinese) {
                for (name in FaceCatalog.all) {
                    show(FaceCatalog.state(name, lang), scale)
                    for (line in probe.lines) {
                        if (line.end >= line.source.length) continue
                        val original = line.source.filter { it != ChineseWords.JOIN }
                        val word = wordSplitAt(original, breakInOriginal(line.source, line.end)) ?: continue
                        bad += "$name ${FaceHarness.name(screen)} font $scale ${lang.code} \"$original\": broke inside $word"
                    }
                }
            }
        }
        assertTrue("${bad.size} breaks inside a word:\n" + bad.distinct().joinToString("\n"), bad.isEmpty())
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class ChineseFaceLineBreakRound192Test : ChineseFaceLineBreakTest(WearScreen.SMALL_ROUND)

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w227dp-h227dp-small-round-watch-xhdpi")
class ChineseFaceLineBreakRound227Test : ChineseFaceLineBreakTest(WearScreen.LARGE_ROUND)

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w180dp-h180dp-small-notround-watch-xhdpi")
class ChineseFaceLineBreakSquare180Test : ChineseFaceLineBreakTest(WearScreen.SQUARE)
