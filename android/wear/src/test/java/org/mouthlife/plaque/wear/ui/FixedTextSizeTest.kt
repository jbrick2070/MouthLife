package org.mouthlife.plaque.wear.ui

import android.content.Context
import android.content.res.Configuration
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** A density as a watch at [fontScale] has it: from a configuration, so with Android's non-linear font scaling. */
fun densityAt(context: Context, fontScale: Float): Density {
    val config = Configuration(context.resources.configuration).apply { this.fontScale = fontScale }
    return Density(context.createConfigurationContext(config))
}

/**
 * W3d: a size the faces give in dp is drawn at exactly that size at every font scale. The layouts
 * apply the font scale themselves where text should grow (WearLayout), and the running face's sizes
 * do not grow at all; Android's own scaling must not be applied on top. On API 34 and later Android
 * scales large text by less than the font scale (non-linear font scaling), so turning a dp size
 * into sp by dividing by the font scale drew it smaller than meant (Done's reward about 0.87x at
 * font 1.24). Checked at 1.0, at the largest Wear OS offers (1.24), and at 2.0, the largest Android
 * offers anywhere.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class FixedTextSizeTest {
    @get:Rule
    val rule = createComposeRule()

    private val scales = listOf(1f, LARGEST_FONT_SCALE, ANDROID_LARGEST_FONT_SCALE)

    @Test
    fun aFixedSizeIsItsDpAtEveryFontScale() {
        val context = RuntimeEnvironment.getApplication()
        for (scale in scales) {
            val d = densityAt(context, scale)
            // the sizes the faces use, from the smallest label to the 3-2-1
            for (sizeDp in listOf(8f, 12f, 16f, 19.2f, 20.16f, 23.04f, 26.88f, 34.56f, 40.86f, 42.24f, 49.94f)) {
                val drawnDp = with(d) { fixed(sizeDp).toPx() } / d.density
                assertEquals("font $scale: $sizeDp dp is drawn at $drawnDp dp", sizeDp, drawnDp, 0.01f)
            }
        }
    }

    @Test
    fun essentialTextNeverShrinksUnder12Dp() {
        // WO-V14 (12 sp; the faces draw sp as dp at every font scale, above): the floor is 0.6 of a
        // size (§7) or 12 dp, whichever is larger, and a size already under 12 dp is left as it is
        assertEquals(12f, textFloor(19.58f), 0.001f)
        assertEquals(13.824f, textFloor(23.04f), 0.001f)
        assertEquals(20f * 0.72f, textFloor(20f, 0.72f), 0.001f)
        assertEquals(8f, textFloor(8f), 0.001f)
        // the running face's stage title, big word and Start / Resume on every screen, the smallest first
        for (screen in WearScreen.ALL) {
            val l = ActiveLayout.of(screen)
            val title = (if (screen.round) screen.unit * 0.75f else screen.unit * 0.85f) * 0.16f
            for ((what, size) in listOf("title" to title, "word" to l.wordSize, "Start / Resume" to l.wordSize * 0.85f)) {
                assertTrue("${FaceHarness.name(screen)} $what floor ${textFloor(size)} dp", textFloor(size) >= MIN_TEXT_DP)
            }
        }
    }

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

    /** The size (dp) the line reading [text] was drawn at. */
    private fun drawnDp(text: String): Float {
        val density = rule.onRoot().fetchSemanticsNode().layoutInfo.density.density
        val line = probe.lines.firstOrNull { it.source == text }
        assertTrue("no line \"$text\" in ${probe.lines.map { it.text }}", line != null)
        return line!!.fontSizePx / density
    }

    @Test
    fun theFacesDrawTheirSizesExactlyAtEveryFontScale() {
        val screen = WearScreen.SMALL_ROUND
        val u = screen.unit
        val bad = mutableListOf<String>()
        fun check(what: String, wantDp: Float, gotDp: Float) {
            if (kotlin.math.abs(wantDp - gotDp) > 0.05f) bad += "$what: $gotDp dp, meant $wantDp dp"
        }
        for (scale in scales) {
            // Ready: "2:00" does not grow with the text size; the install line grows by the font scale
            show(FaceCatalog.state("ready-install", CoachLanguage.ENGLISH), scale)
            check("font $scale ready 2:00", 0.14f * u, drawnDp("2:00"))
            val install = probe.lines.first { it.text.startsWith("Install") }
            check("font $scale install line", 0.085f * u * scale, install.fontSizePx / (rule.onRoot().fetchSemanticsNode().layoutInfo.density.density))
            // the running face: its stage time is fixed
            show(FaceCatalog.state("brush-outside", CoachLanguage.ENGLISH), scale)
            check("font $scale brushing 1:56", ActiveLayout.of(screen).timerSize, drawnDp("1:56"))
            // Done: the status line (never shrinks) and the reward (does not grow past font 1.0)
            val l = DoneLayout.of(screen, scale)
            show(FaceCatalog.state("done-saved", CoachLanguage.ENGLISH), scale)
            check("font $scale done status", l.statusSize, drawnDp(DoneModel.of(FaceCatalog.state("done-saved")).lines.first().text))
            // (at 2.0 the round fold shrinks the number to its 0.8 floor to keep the much larger
            // title and the reward on the first screen: a layout choice, checked in FaceSafeAreaTest)
            if (scale <= LARGEST_FONT_SCALE) {
                show(FaceCatalog.state("done-ions", CoachLanguage.ENGLISH), scale)
                check("font $scale done reward", l.rewardSize, drawnDp("+50 F⁻"))
            }
        }
        assertTrue("${bad.size} sizes drawn wrong:\n" + bad.joinToString("\n"), bad.isEmpty())
    }

    @Test
    fun theRunningFaceIsTheSameAtEveryFontScale() {
        // its sizes do not follow the font scale (WearLayout's ActiveLayout): every word is drawn at
        // the same size in the same place at 1.0, 1.24 and 2.0, even one shrunk to fit on two lines
        val density = { rule.onRoot().fetchSemanticsNode().layoutInfo.density.density }
        fun lines() = probe.lines.map { "\"${it.text}\" ${it.fontSizePx / density()} dp at ${it.box.left / density()},${it.box.top / density()} to ${it.box.right / density()},${it.box.bottom / density()}" }
        val bad = mutableListOf<String>()
        for (name in listOf("brush-outside", "brush-countdown", "paused", "floss-start", "rinse-start", "rinse-between")) {
            for (lang in listOf(CoachLanguage.ENGLISH, CoachLanguage.GERMAN, CoachLanguage.JAPANESE)) {
                show(FaceCatalog.state(name, lang), 1f)
                val atOne = lines()
                for (scale in scales.drop(1)) {
                    show(FaceCatalog.state(name, lang), scale)
                    val at = lines()
                    if (at != atOne) bad += "$name ${lang.code} font $scale: $at, at 1.0 $atOne"
                }
            }
        }
        assertTrue("${bad.size} running faces change with the font scale:\n" + bad.joinToString("\n"), bad.isEmpty())
    }

    private companion object {
        /** Android's largest font scale (phones' accessibility settings; Wear OS stops at 1.24). */
        const val ANDROID_LARGEST_FONT_SCALE = 2f
    }
}
