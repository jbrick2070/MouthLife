package org.mouthlife.plaque.wear.ui

import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class RinseSkyMotionTest {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun onlyTheVisibleRunningRinseSamplesTheRuntime() {
        val active = WatchFaceState(ritual = Rituals.rinsing(13.0))
        val state = mutableStateOf(active)
        var reads = 0
        rule.mainClock.autoAdvance = false
        rule.setContent {
            RinseSky(state.value, round = true) {
                reads++
                active.ritual
            }
        }
        fun show(face: WatchFaceState) {
            rule.runOnIdle {
                state.value = face
                Snapshot.sendApplyNotifications()
            }
            rule.mainClock.advanceTimeByFrame()
            rule.waitForIdle()
        }
        rule.mainClock.advanceTimeBy(1000L)
        assertTrue("runtime samples per second: $reads", reads in 1..12)
        for (still in listOf(
            active.copy(reduceMotion = true),
            active.copy(dimmed = true),
            active.copy(showControls = true),
            active.copy(ritual = Rituals.rinsing(15.0).also { it.setPaused(true, Rituals.T0 + 15) }),
            active.copy(ritual = Rituals.rinseCard()),
            active.copy(ritual = Rituals.doneFull()),
        )) {
            show(still)
            val before = reads
            rule.mainClock.advanceTimeBy(500L)
            assertEquals("no samples on $still", before, reads)
            show(active)
            rule.mainClock.advanceTimeBy(500L)
            assertTrue("motion should resume after $still", reads > before)
        }
    }
}
