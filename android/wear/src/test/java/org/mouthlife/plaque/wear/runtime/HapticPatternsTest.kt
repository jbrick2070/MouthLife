package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.WatchCue
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.session.WatchHaptic
import org.mouthlife.plaque.wear.session.WatchSession

/**
 * The wrist taps (docs/wearos-plan.md §3.2 and §7): one fixed pattern per WatchKit tap the Apple
 * Watch plays, told apart by how many pulses and how long, never by strength alone.
 */
class HapticPatternsTest {
    @Test
    fun everyTapHasAPatternThatStartsAtOnce() {
        for (h in WatchHaptic.entries) {
            val p = HapticPatterns.of(h)
            assertTrue("$h has pulses", p.pulsesMs.isNotEmpty())
            assertEquals("$h gaps sit between pulses", p.pulsesMs.size - 1, p.gapsMs.size)
            val wave = p.waveform()
            assertEquals("$h starts without a delay", 0L, wave[0])
            assertEquals(1 + p.pulsesMs.size + p.gapsMs.size, wave.size)
            assertTrue("$h is short enough not to blur into the next cue", p.totalMs <= 1_000)
            for (ms in p.pulsesMs) assertTrue("$h pulse $ms ms can be felt", ms >= 20)
        }
    }

    @Test
    fun patternsDifferByCountOrLengthNotStrength() {
        val seen = mutableMapOf<Pair<Int, Long>, WatchHaptic>()
        for (h in WatchHaptic.entries) {
            val p = HapticPatterns.of(h)
            val felt = p.pulsesMs.size to p.pulsesMs.sum()
            val other = seen.put(felt, h)
            assertTrue("$h feels the same as $other ($felt)", other == null)
        }
    }

    @Test
    fun theCuesTheWearerMustNotMissAreTheLongerOnes() {
        val click = HapticPatterns.of(WatchHaptic.CLICK).totalMs
        // a Start card waiting, a quarter change and Done are each longer than a surface click
        for (h in listOf(WatchHaptic.NOTIFICATION, WatchHaptic.DIRECTION_UP, WatchHaptic.SUCCESS, WatchHaptic.START)) {
            assertTrue("$h", HapticPatterns.of(h).totalMs > click)
        }
        // the Start card's tap is repeated, so it is not taken for a stage start
        assertTrue(HapticPatterns.of(WatchHaptic.NOTIFICATION).pulsesMs.size >= 3)
    }

    @Test
    fun everyCueMapsToATapAsOnTheAppleWatch() {
        val cues = listOf(
            WatchCue.StageStart(WatchRitualStage.BRUSHING), WatchCue.AwaitStart(WatchRitualStage.FLOSS),
            WatchCue.Surface, WatchCue.Quadrant, WatchCue.Countdown(2), WatchCue.FlossHalfway,
            WatchCue.RinseStep, WatchCue.Done(true), WatchCue.Pause, WatchCue.Resume,
        )
        for (cue in cues) HapticPatterns.of(WatchSession.haptic(cue))
        assertEquals(WatchHaptic.NOTIFICATION, WatchSession.haptic(WatchCue.AwaitStart(WatchRitualStage.RINSE)))
    }
}
