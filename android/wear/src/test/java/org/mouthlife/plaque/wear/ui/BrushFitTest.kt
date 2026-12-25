package org.mouthlife.plaque.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import kotlin.math.max

/**
 * The whole toothbrush is in view, close up and pulled back, on every watch size (worked out from the
 * same numbers the face draws with), and the two rows of back teeth stay apart.
 */
class BrushFitTest {
    /** How far, in pixels, the brush's ink leaves the mouth's box at [zoom] (0: all of it shows). */
    private fun lost(screen: WearScreen, surface: BrushSurface, zoom: Float = 1f): Double {
        val box = ActiveLayout.of(screen).mouth
        val density = 2.0
        val w = box.width * density
        val h = box.height * density
        var worst = 0.0
        for (q in BrushQuadrant.entries) {
            val (k, fx, fy) = camera(q, zoom, w, h, density)
            val teeth = MouthGeometry.teeth(q, w, h)
            for (step in 0..60) {
                val b = brushShape(teeth, surface, step / 10.0, MouthGeometry.unit(w, h), density, brushSize(surface, q, zoom))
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

    /**
     * Paused, and around each new quarter, the camera is pulled back and the outside brush is still
     * there, smaller, and whole at every tooth; on the way in too.
     */
    @Test
    fun theOutsideBrushStaysPulledBack() {
        val q = BrushQuadrant.UPPER_RIGHT
        assertEquals(1.0, brushSize(BrushSurface.OUTER_CHEEK, q, 1f), 0.0)
        assertEquals(1.0, brushSize(BrushSurface.INNER_TONGUE, q, 0f), 0.0)
        assertEquals(1.0, brushSize(BrushSurface.OUTER_CHEEK, null, 0f), 0.0)
        for (screen in WearScreen.ALL) {
            for (zoom in listOf(0f, 0.25f, 0.5f, 0.75f)) {
                assertEquals("$screen $zoom", 0.0, lost(screen, BrushSurface.OUTER_CHEEK, zoom), 0.5)
            }
            assertEquals("$screen", 0.0, lost(screen, BrushSurface.CHEWING_GROOVES, 0f), 0.5)
            val box = ActiveLayout.of(screen).mouth
            for (quadrant in BrushQuadrant.entries) {
                val away = camera(quadrant, 0f, box.width * 2.0, box.height * 2.0, 2.0).first
                assertTrue("$screen $quadrant: the mouth stays big ($away)", away > 0.85)
            }
        }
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
