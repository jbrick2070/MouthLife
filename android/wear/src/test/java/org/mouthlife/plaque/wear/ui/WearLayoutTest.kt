package org.mouthlife.plaque.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.BrushQuadrant

/**
 * The §2 layout rules and §7's touch targets, on every screen and text size the screenshot tests
 * draw (small round 192 dp, large round 227 dp, square), checked as numbers: a capture cannot show
 * a target that is 2 dp too small, or a status line that shrank.
 */
class WearLayoutTest {
    /** Wear OS's font scales: the usual size and the largest the system offers. */
    private val scales = listOf(1.0f, LARGEST_FONT_SCALE)

    @Test
    fun theRoundScreenKnowsItsCorners() {
        val s = WearScreen.SMALL_ROUND
        assertTrue(s.contains(DpBox(40f, 40f, 152f, 152f)))
        assertFalse("a corner is outside the circle", s.contains(DpBox(0f, 0f, 30f, 30f)))
        assertFalse("square corners there are outside", s.contains(DpBox(36f, 146f, 156f, 178f)))
        assertTrue("rounded corners fit", s.contains(DpBox(36f, 146f, 156f, 178f, corner = 16f)))
        assertTrue(WearScreen.SQUARE.contains(DpBox(0f, 0f, 180f, 180f)))
    }

    @Test
    fun theGlassIsNarrowestAtTheBandsEndFarthestFromTheMiddle() {
        val s = WearScreen.SMALL_ROUND
        assertEquals("across the middle", 192f, s.glassWidth(96f, 96f), 0.01f)
        assertEquals("a band across the middle: its far end", s.glassWidth(150f, 150f), s.glassWidth(80f, 150f), 0.01f)
        assertEquals("48 dp below the middle", 2 * kotlin.math.sqrt(96f * 96f - 48f * 48f), s.glassWidth(130f, 144f), 0.01f)
        assertEquals("kept from the edge", 2 * kotlin.math.sqrt(90f * 90f - 48f * 48f), s.glassWidth(130f, 144f, inset = 6f), 0.01f)
        assertEquals("off the glass", 0f, s.glassWidth(150f, 195f), 0.01f)
        assertEquals("square: the width", 170f, WearScreen.SQUARE.glassWidth(170f, 180f, inset = 5f), 0.01f)
        // a box as wide as the glass across its band is on the glass
        for (top in listOf(30f, 100f, 140f)) {
            val g = s.glassWidth(top, top + 20f)
            assertTrue("$top", s.contains(DpBox(96f - g / 2, top, 96f + g / 2, top + 20f)))
        }
    }

    @Test
    fun theRunningFacesTargetsAreBigEnoughAndOnTheScreen() {
        for (screen in WearScreen.ALL) {
            val l = ActiveLayout.of(screen)
            for (box in listOf(l.word, l.more)) {
                assertTrue("$screen $box: 48 dp high", box.height >= 48f)
                assertTrue("$screen $box: on the screen", screen.contains(box))
            }
            assertTrue("$screen more: 48 dp wide", l.more.width >= 48f)
            assertTrue("$screen: the timer below the clock", l.timer.top >= l.clockRow)
            assertTrue("$screen: timer on screen", screen.contains(l.timer))
            assertTrue("$screen: the mouth under the timer", l.mouth.top >= l.timer.bottom - 0.5f)
            assertTrue("$screen: the bar under the mouth", l.bar.top >= l.mouth.bottom - 0.5f)
            assertTrue("$screen: the row under the bar", l.word.top >= l.bar.bottom - 0.5f)
            assertTrue("$screen: the mouth is the biggest thing", l.mouth.height >= 0.3f * screen.heightDp)
            // Ready's Start along the bottom edge
            val start = edgeButton(screen)
            assertTrue("$screen start", start.height >= 48f && start.width >= 0.6f * screen.unit)
            assertEquals("$screen start at the bottom", screen.heightDp, start.bottom, 0.01f)
        }
    }

    @Test
    fun doneFillsTheScreenAsSection2Asks() {
        for (screen in WearScreen.ALL) {
            val w = minOf(screen.widthDp, screen.heightDp)
            for (s in scales) {
                val l = DoneLayout.of(screen, s)
                // the smile at about 70% of the width, at least 1.4 times the first Apple build's 50%
                assertTrue("$screen $s smile ${l.smileWidth}", l.smileWidth >= 0.7f * w - 0.01f)
                // on a round screen it may shrink, no further than the first Apple build's 50% (W3c)
                assertTrue("$screen $s smallest smile ${l.smileMinWidth}", l.smileMinWidth >= 0.5f * w - 0.01f && l.smileMinWidth <= l.smileWidth)
                if (!screen.round) assertEquals("$screen: a square smile never shrinks", l.smileWidth, l.smileMinWidth, 0.001f)
                // the reward the largest text after the smile, about w * 0.18, not growing further
                assertEquals("$screen $s reward", 0.18f * w, l.rewardSize, 0.01f)
                assertTrue("$screen $s reward above title", l.rewardSize >= l.titleSize)
                assertTrue("$screen $s reward above status", l.rewardSize >= l.statusSize)
                // the status line never below w * 0.10, and it grows with the text size
                assertTrue("$screen $s status ${l.statusSize}", l.statusSize >= 0.10f * w - 0.01f)
                // OK: a full-width button, last, big enough for a wet finger, and on the glass once
                // the column is scrolled to its end
                assertTrue("$screen $s ok", l.okHeight >= 48f)
                assertTrue("$screen $s ok width", l.okWidth >= 0.6f * w)
                assertTrue("$screen $s ok on the glass ${l.okAtEnd}", screen.contains(l.okAtEnd))
                // keep scrolling below the clock: the scrolling column starts under the clock's row
                assertTrue("$screen $s viewport", l.viewport.top >= l.clockRow)
                assertEquals("$screen $s to the bottom", screen.heightDp, l.viewport.bottom, 0.01f)
            }
            val normal = DoneLayout.of(screen, 1f)
            val largest = DoneLayout.of(screen, LARGEST_FONT_SCALE)
            assertTrue("$screen: status grows", largest.statusSize > normal.statusSize)
            assertTrue("$screen: title grows", largest.titleSize > normal.titleSize)
            assertEquals("$screen: reward stays", normal.rewardSize, largest.rewardSize, 0.001f)
        }
    }

    // ---- The mirror (AGENTS invariant 2): screen-right is the wearer's right

    @Test
    fun theMouthIsDrawnAsInAMirror() {
        val (w, h) = 200.0 to 120.0
        for (q in BrushQuadrant.entries) {
            val teeth = MouthGeometry.teeth(q, w, h)
            assertEquals(7, teeth.size)
            for (t in teeth) {
                if (q.isPatientRight) assertTrue("$q on screen-right", t.edge.x > w / 2) else assertTrue("$q on screen-left", t.edge.x < w / 2)
                if (q.isUpper) assertTrue("$q above", t.edge.y < h / 2) else assertTrue("$q below", t.edge.y > h / 2)
            }
            // front teeth first, back molars last
            assertTrue(kotlin.math.abs(teeth.first().edge.x - w / 2) < kotlin.math.abs(teeth.last().edge.x - w / 2))
        }
    }

    @Test
    fun flossGoesFromTheBackRightToTheBackLeft() {
        val (w, h) = 200.0 to 120.0
        for (upper in listOf(true, false)) {
            val gaps = MouthGeometry.flossGapsInOrder(upper, w, h)
            assertEquals(13, gaps.size)
            assertTrue("starts on screen-right", gaps.first().outer.x > w * 0.8)
            assertEquals("the middle gap", w / 2, gaps[6].outer.x, 1.0)
            assertTrue("ends on screen-left", gaps.last().outer.x < w * 0.2)
            for (i in 1 until gaps.size) assertTrue("in order", gaps[i].outer.x < gaps[i - 1].outer.x)
        }
    }
}
