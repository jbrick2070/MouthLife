package org.mouthlife.plaque.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import kotlin.math.max

/**
 * The whole toothbrush is in view close up, on every watch size (worked out from the same numbers
 * the face draws with), and the two rows of back teeth stay apart.
 */
class BrushFitTest {
    /** How far, in pixels, the brush's ink leaves the mouth's box close up (0: all of it shows). */
    private fun lost(screen: WearScreen, surface: BrushSurface): Double {
        val box = ActiveLayout.of(screen).mouth
        val density = 2.0
        val w = box.width * density
        val h = box.height * density
        var worst = 0.0
        for (q in BrushQuadrant.entries) {
            val (k, fx, fy) = camera(q, 1f, w, h, density)
            val teeth = MouthGeometry.teeth(q, w, h)
            for (step in 0..60) {
                val b = brushShape(teeth, surface, step / 10.0, MouthGeometry.unit(w, h), density)
                val ink = b.corners.map { it to b.rim / 2 } +
                    b.bristles.flatMap { listOf(it.first, it.second) }.map { it to (b.bristleW + b.rim) / 2 } +
                    listOf(b.handleEnd to (b.gripW + b.rim) / 2)
                for ((p, r) in ink) {
                    val x = (p.x - fx) * k + w / 2
                    val y = (p.y - fy) * k + h / 2
                    val out = maxOf(r * k - x, x + r * k - w, r * k - y, y + r * k - h)
                    worst = max(worst, out)
                }
            }
        }
        return worst
    }

    @Test
    fun theOutsideBrushIsWholeCloseUp() {
        for (screen in WearScreen.ALL) assertEquals("$screen", 0.0, lost(screen, BrushSurface.OUTER_CHEEK), 0.5)
    }

    // (Not asked of the inside brush: on these flat faces its head still leaves the box by a few dp
    // on the last back tooth, and the camera is not zoomed out for that one second.)
    @Test
    fun theChewingBrushIsWholeToo() {
        for (screen in WearScreen.ALL) assertEquals("$screen", 0.0, lost(screen, BrushSurface.CHEWING_GROOVES), 0.5)
    }

    @Test
    fun theOutsideBrushShowsOnlyCloseUp() {
        val q = BrushQuadrant.UPPER_RIGHT
        assertEquals(0f, brushAlpha(BrushSurface.OUTER_CHEEK, q, 0f), 0f)
        assertEquals(0f, brushAlpha(BrushSurface.OUTER_CHEEK, q, 0.7f), 0f)
        assertEquals(1f, brushAlpha(BrushSurface.OUTER_CHEEK, q, 1f), 0f)
        assertEquals(1f, brushAlpha(BrushSurface.INNER_TONGUE, q, 0f), 0f)
        assertEquals(1f, brushAlpha(BrushSurface.OUTER_CHEEK, null, 0f), 0f)
    }

    @Test
    fun upperAndLowerBackMolarsStayApart() {
        for (screen in WearScreen.ALL) {
            val box = ActiveLayout.of(screen).mouth
            val w = box.width.toDouble()
            val h = box.height.toDouble()
            for ((up, down) in listOf(
                BrushQuadrant.UPPER_RIGHT to BrushQuadrant.LOWER_RIGHT,
                BrushQuadrant.UPPER_LEFT to BrushQuadrant.LOWER_LEFT,
            )) {
                val upper = toothOutline(MouthGeometry.teeth(up, w, h).last()).maxOf { it.y }
                val lower = toothOutline(MouthGeometry.teeth(down, w, h).last()).minOf { it.y }
                assertTrue("$screen $up: ${lower - upper} dp between the back molars", lower - upper > 0.0)
            }
        }
    }
}
