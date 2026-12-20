package org.mouthlife.plaque.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ui.Rituals.run
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

class RinseSkyTest {
    @Test
    fun visibleOnlyDuringTheRinse() {
        val active = WatchFaceState(ritual = Rituals.rinsing(12.0))
        assertTrue(active.hasRinseSky())
        assertTrue(active.copy(reduceMotion = true).hasRinseSky())
        assertFalse(active.copy(dimmed = true).hasRinseSky())
        assertFalse(active.copy(showControls = true).hasRinseSky())
        for (r in listOf(null, Rituals.brushing(8.0), Rituals.flossing(5.0), Rituals.rinseCard(), Rituals.doneFull())) {
            assertFalse(WatchFaceState(ritual = r).hasRinseSky())
        }
    }

    @Test
    fun drainUsesSecondsLeftOnEitherTimer() {
        for (seconds in listOf(60f, 30f)) {
            assertEquals(0f, rinseDrain(seconds), 0f)
            assertEquals(0f, rinseDrain(seconds / 3), 0f)
        }
        assertEquals(0f, rinseDrain(4.5f), 0f)
        assertEquals(.5f, rinseDrain(2.25f), 0f)
        assertEquals(1f, rinseDrain(-.1f), 0f)
        val held = Rituals.rinsing(58.0).also { it.setPaused(true, Rituals.T0 + 58.0) }
        val before = rinseDrain(held.remainingSec.toFloat())
        val projected = held.projected(15.0, Rituals.T0 + 73.0)
        assertEquals(before, rinseDrain(projected.remainingSec.toFloat()), 0f)
    }

    @Test
    fun timedOnlyEvenWhenThePhonePaysForDone() {
        val manual = Rituals.rinsing(59.0).also { it.next(Rituals.T0 + 59) }
        assertTrue(manual.rinseOutcome.earnsBonus)
        for (r in listOf(manual, Rituals.doneEarly(), Rituals.doneBrushOnly(), Rituals.rinsing(59.0))) {
            assertEquals(0, WatchFaceState(ritual = r).rinseStars())
        }
        val done = WatchFaceState(ritual = Rituals.doneFull())
        assertEquals(0, done.copy(dimmed = true).rinseStars())
        assertTrue(done.rinseStars() > 0)
        assertEquals(done.rinseStars(), done.copy(reduceMotion = true, ack = Rituals.fullAck).rinseStars())
    }

    @Test
    fun usesTheLocalDayOfCompletionAcrossMidnightAndSummerTime() {
        val zone = ZoneId.of("America/Los_Angeles")
        val expected = listOf(6, 8, 5, 10, 7, 6)
        for ((day, points) in expected.withIndex()) {
            val finish = day * 86_400.0 + 60
            val done = WatchFaceState(ritual = Rituals.rinsing(59.0).run(1.0, finish - 1))
            assertEquals(points, done.rinseStars(ZoneOffset.UTC))
            assertEquals(if (day == 0) 7 else expected[day - 1], done.rinseStars(zone))
        }
        val morning = Instant.parse("2026-03-08T08:30:00Z").epochSecond.toDouble()
        fun pattern(time: Double) = WatchFaceState(ritual = Rituals.rinsing(59.0).run(1.0, time - 1)).rinseStars(zone)
        assertEquals(pattern(morning), pattern(morning + 22 * 3600))
        assertTrue(pattern(morning) != pattern(morning + 23 * 3600))
    }
}
