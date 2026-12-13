package org.mouthlife.plaque.wear.ui

import android.content.res.Configuration
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * W3c: on the first, unscrolled screen of every face, no line of text sits under the round glass's
 * edge, behind Ready's edge button, or half cut by the edge of a scrolling part; (W3d) no text
 * anywhere loses words past its last line; and (WO-V14) the running face's essential words, the
 * stage title, the big word and Start / Resume, are never drawn under 12 dp ([MIN_TEXT_DP]), even
 * shrunk to fit. Every face in English, and the wordiest faces and the brush title in every coach
 * language, at font scale 1.0 and the largest, on the screens the captures are drawn on
 * (docs/wearos-plan.md §6.3). The faces report where each line is
 * drawn through [TextProbe] (the merged lines TalkBack reads hide their own text nodes).
 *
 * Each line is judged by its glyphs' own ink (measured with the font, size and weight it was drawn
 * at), not by its text box: a centred word in a wide box, or a line's spacing above and below it,
 * is not text under the glass.
 */
abstract class FaceSafeAreaTest(private val screen: WearScreen) {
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

    /**
     * The face at [fontScale] as a watch draws it: the density comes from a configuration with that
     * font scale, so large text grows as Android's non-linear font scaling has it (as the captures,
     * drawn through Robolectric's configuration, do), not by a plain factor.
     */
    @Composable
    private fun Scaled(fontScale: Float, content: @Composable () -> Unit) {
        val context = LocalContext.current
        val density = remember(fontScale) {
            val config = Configuration(context.resources.configuration).apply { this.fontScale = fontScale }
            Density(context.createConfigurationContext(config))
        }
        CompositionLocalProvider(LocalDensity provides density) { content() }
    }

    /** The glyphs' own ink of [line] in root pixels, measured with the font it was drawn in. */
    private fun ink(line: TextProbe.Line): Rect {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.DEFAULT, line.weight, false)
            textSize = line.fontSizePx
        }
        val b = android.graphics.Rect()
        paint.getTextBounds(line.text, 0, line.text.length, b)
        return Rect(line.box.left + b.left, line.baseline + b.top, line.box.left + b.right, line.baseline + b.bottom)
    }

    /** What is wrong with each line of the face on screen now, if anything. */
    private fun problems(name: String, state: WatchFaceState, scale: Float): List<String> {
        val density = rule.onRoot().fetchSemanticsNode().layoutInfo.density.density
        fun dp(r: Rect) = DpBox(r.left / density, r.top / density, r.right / density, r.bottom / density)
        val edge = edgeButton(screen)
        val ready = state.face() == WatchFace.READY
        // a square screen's straight bottom edge may show the next line of a scrolling part as the
        // cue to scroll; on a round one that line would sit under the glass
        val scrolls = state.face() == WatchFace.DONE || state.face() == WatchFace.CONTROLS
        val out = mutableListOf<String>()
        val lines = probe.lines
        assertTrue("$name: the probe saw no text", lines.isNotEmpty())
        val essential = essentialWords(state)
        for (line in lines) {
            if (line.text.isBlank()) continue
            // WO-V14: shrinking to fit stops at 12 dp; a longer word wraps instead (checked whole below)
            if (line.source in essential && line.fontSizePx / density < MIN_TEXT_DP - 0.01f) {
                out += "$name ${FaceHarness.name(screen)} font $scale ${state.language.code} \"${line.text}\": ${line.fontSizePx / density} dp, under $MIN_TEXT_DP"
            }
            val inkPx = ink(line)
            // W3d: no words lost anywhere, on the first screen or below it (a line past the last one
            // a text may have, as "+100 F⁻" lost its "F⁻" when the number could shrink no more)
            if (!line.whole) out += "$name ${FaceHarness.name(screen)} font $scale ${state.language.code} \"${line.source}\": words cut off (shows \"${line.text}\")"
            // wholly off the first screen (further down a scrolling part): reached by scrolling
            if (!inkPx.overlaps(line.clip)) continue
            val ink = dp(inkPx)
            val clip = dp(line.clip)
            val where = "$name ${FaceHarness.name(screen)} font $scale ${state.language.code} \"${line.text}\" $ink"
            val cut = clip.left - ink.left > EDGE || ink.right - clip.right > EDGE ||
                clip.top - ink.top > EDGE || ink.bottom - clip.bottom > EDGE
            if (cut && (screen.round || !scrolls)) out += "$where: cut by the edge of $clip"
            if (screen.round && !screen.contains(ink, tolerance = EDGE)) out += "$where: under the round glass"
            if (ready) {
                val inside = ink.left >= edge.left - EDGE && ink.right <= edge.right + EDGE && ink.top >= edge.top - EDGE
                val overlaps = ink.bottom > edge.top + EDGE && ink.top < edge.bottom && ink.right > edge.left && ink.left < edge.right
                if (!inside && overlaps) out += "$where: behind the edge button $edge"
            }
        }
        return out
    }

    /** The running face's essential words as drawn ([ChineseWords] joins a Chinese word's characters). */
    private fun essentialWords(state: WatchFaceState): Set<String> {
        if (state.face() != WatchFace.ACTIVE) return emptySet()
        val m = ActiveModel.of(state)
        val words = listOfNotNull(
            m.titleText,
            when (val b = m.bottom) {
                is ActiveBottom.Word -> b.text
                is ActiveBottom.StartButton -> b.label
                is ActiveBottom.ResumeButton -> b.label
            },
        )
        return words.map { ChineseWords.keepWhole(it, state.language) }.toSet()
    }

    @Test
    fun noTextUnderTheGlassOrBehindTheEdgeButtonOnTheFirstScreen() {
        val all = mutableListOf<String>()
        for (scale in listOf(1f, LARGEST_FONT_SCALE)) {
            for (lang in CoachLanguage.entries) {
                val faces = if (lang == CoachLanguage.ENGLISH) FaceCatalog.all else FaceCatalog.wordy + "brush-start"
                for (name in faces) {
                    val state = FaceCatalog.state(name, lang)
                    show(state, scale)
                    all += problems(name, state, scale)
                }
            }
        }
        assertTrue("${all.size} lines out of place:\n" + all.joinToString("\n"), all.isEmpty())
    }

    private companion object {
        /** How far ink may reach past an edge (dp): anti-aliasing and rounding to whole pixels. */
        const val EDGE = 0.5f
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class FaceSafeAreaRound192Test : FaceSafeAreaTest(WearScreen.SMALL_ROUND)

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w227dp-h227dp-small-round-watch-xhdpi")
class FaceSafeAreaRound227Test : FaceSafeAreaTest(WearScreen.LARGE_ROUND)

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w180dp-h180dp-small-notround-watch-xhdpi")
class FaceSafeAreaSquare180Test : FaceSafeAreaTest(WearScreen.SQUARE)
