package org.mouthlife.plaque.wear.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight

/**
 * Where each line of a face's text was drawn, for the tests that keep words off the round glass's
 * edge and out from behind the edge button (W3c, `FaceSafeAreaTest`). TalkBack's tree cannot say:
 * the reward, the status lines and every button label are read as one merged line, so their own
 * text nodes are not in it. Null in the app, where nothing is recorded.
 */
class TextProbe {
    /**
     * One line of text in root pixels: the line's box as laid out, the part of the screen its text
     * node is clipped to (by a scrolling part's edge, for one), its baseline, and the font size and
     * weight it was drawn at (after any shrinking to fit), so a test can find the glyphs' own ink;
     * and the whole text it is a line of, with where the line starts and ends in it, so a test can
     * tell where a line broke (W3d: never inside a word), and whether all of that text is shown
     * ([whole]: no words lost past the last line it may have, none wider than its box).
     */
    data class Line(
        val text: String,
        val box: Rect,
        val clip: Rect,
        val baseline: Float,
        val fontSizePx: Float,
        val weight: Int,
        val source: String = text,
        val start: Int = 0,
        val end: Int = text.length,
        val whole: Boolean = true,
    )

    private val entries = LinkedHashMap<Any, List<Line>>()

    val lines: List<Line> get() = entries.values.flatten()

    internal fun record(key: Any, layout: TextLayoutResult, at: LayoutCoordinates) {
        if (!at.isAttached) return
        val origin = at.positionInRoot()
        val clip = at.boundsInRoot()
        val input = layout.layoutInput
        val sizePx = with(input.density) { input.style.fontSize.toPx() }
        val weight = (input.style.fontWeight ?: FontWeight.Normal).weight
        val shown = layout.lineCount > 0 && layout.getLineEnd(layout.lineCount - 1) >= input.text.text.trimEnd().length
        val whole = shown && !layout.multiParagraph.didExceedMaxLines && !layout.didOverflowWidth
        entries[key] = (0 until layout.lineCount).map { i ->
            val box = Rect(
                origin.x + layout.getLineLeft(i), origin.y + layout.getLineTop(i),
                origin.x + layout.getLineRight(i), origin.y + layout.getLineBottom(i),
            )
            val source = input.text.text
            val start = layout.getLineStart(i)
            val end = layout.getLineEnd(i)
            Line(source.substring(start, end).trimEnd(), box, clip, origin.y + layout.getLineBaseline(i), sizePx, weight, source, start, end, whole)
        }
    }

    internal fun forget(key: Any) {
        entries.remove(key)
    }
}

/** The probe the faces report their text to; only the tests provide one. */
val LocalTextProbe = staticCompositionLocalOf<TextProbe?> { null }

/** A text's hooks for [LocalTextProbe]: a modifier and an `onTextLayout`, both no-ops in the app. */
internal class ProbeHooks(val modifier: Modifier, val onTextLayout: ((TextLayoutResult) -> Unit)?)

private val NoProbe = ProbeHooks(Modifier, null)

@Composable
internal fun rememberProbeHooks(): ProbeHooks {
    val probe = LocalTextProbe.current ?: return NoProbe
    val key = remember { Any() }
    // the latest layout and position: either may change alone (new words in the same place, the
    // same words moved), so each records with the other's latest
    val layout = remember { arrayOfNulls<TextLayoutResult>(1) }
    val at = remember { arrayOfNulls<LayoutCoordinates>(1) }
    DisposableEffect(probe, key) { onDispose { probe.forget(key) } }
    return remember(probe) {
        ProbeHooks(
            Modifier.onGloballyPositioned { c ->
                at[0] = c
                layout[0]?.let { probe.record(key, it, c) }
            },
        ) { r ->
            layout[0] = r
            at[0]?.let { probe.record(key, r, it) }
        }
    }
}
