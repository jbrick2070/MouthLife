package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchSessionId
import org.mouthlife.plaque.wear.ritual.WatchStageOutcome
import org.mouthlife.plaque.wear.ritual.WatchTimings
import org.mouthlife.plaque.wear.session.WatchArm
import org.mouthlife.plaque.wear.session.WatchHaptic
import org.mouthlife.plaque.wear.ui.FaceAction

/**
 * The watch runtime on the desk (W4a): the clock driving the W1 session, and every effect carried
 * out in order, as `WatchController.swift` carries them out on the Apple Watch. All time is fake.
 */
class WatchRuntimeTest {
    private val rinseOff = WatchPhoneSettings(includeRinse = false, revision = 1.0)
    private val rinseOn = WatchPhoneSettings(includeRinse = true, rinseSec = 30.0, revision = 1.0)

    private fun Rig.startBrush(settings: WatchPhoneSettings = rinseOff): Rig {
        runtime.received(settings)
        runtime.handle(FaceAction.START)
        return this
    }

    private fun Rig.engine(): WatchRitual = runtime.engine!!

    @Test
    fun startNamesTheRitualInApplesFormAndRunsTheClock() {
        val rig = Rig().startBrush()
        val r = rig.engine()
        assertTrue("session id ${r.sessionId}", WatchSessionId.isAppleForm(r.sessionId))
        assertEquals(r.sessionId.uppercase(), r.sessionId)
        assertEquals(listOf(WatchHaptic.START), rig.out.haptics)
        assertEquals(listOf("Brush" to CoachLanguage.ENGLISH), rig.out.said)
        assertTrue(rig.runtime.clockRunning)
        assertEquals(1, rig.scheduler.repeating)
        assertEquals(1, rig.keepAlive.begins)
        // Q8: the screen stays fully on while a stage runs; the Ongoing Activity is up
        assertTrue(rig.out.screenOn)
        assertEquals(WatchRitualStage.BRUSHING, rig.out.ongoing?.stage)
        assertEquals("Brush", rig.out.ongoing?.title)
        assertEquals(rig.engine(), rig.runtime.shown)
        // the phone's settings were kept, then the old checkpoint cleared for the new ritual
        assertEquals(listOf("settings", "clearCheckpoint"), rig.store.ops)
    }

    @Test
    fun theClockTicksTenTimesASecondWithOneCuePerTick() {
        val rig = Rig().startBrush()
        rig.out.haptics.clear()
        var ticksWithCue = 0
        repeat(310) {
            val before = rig.out.haptics.size
            rig.scheduler.advance(0.1)
            val played = rig.out.haptics.size - before
            assertTrue("a tick played $played taps", played <= 1)
            if (played == 1) ticksWithCue++
        }
        val r = rig.engine()
        assertEquals(31.0, r.stageElapsed, 0.05)
        // surface, surface, 3, 2, 1, quadrant: one tap each, each in a tick of its own
        assertEquals(6, ticksWithCue)
        assertEquals(WatchHaptic.DIRECTION_UP, rig.out.haptics.last())
        assertEquals("Two", rig.out.said.last().first)
        // the diary has one line per cue, each naming the tick's single cue
        val cueLines = rig.out.diary.filter { it.startsWith("cue ") }
        assertEquals(6, cueLines.size)
        assertEquals("quadrant", cueLines.last().split(' ')[1])
        // shown once a second, not ten times
        assertTrue(rig.out.followed.size in 30..40)
    }

    @Test
    fun withTalkBackOnTheQuarterNumberIsLeftToItsAnnouncementAndTheTapsStay() {
        val rig = Rig()
        rig.screenReaderOn = true
        rig.startBrush()
        // "Brush" names the stage, which TalkBack's announcement (a place) does not
        assertEquals(listOf("Brush" to CoachLanguage.ENGLISH), rig.out.said)
        rig.out.haptics.clear()
        rig.scheduler.advance(31.0)
        // the new quarter: its tap as ever, the song dipped for TalkBack, the coach quiet
        assertEquals(WatchHaptic.DIRECTION_UP, rig.out.haptics.last())
        assertEquals(listOf("Brush" to CoachLanguage.ENGLISH), rig.out.said)
        assertEquals(2, rig.out.ducks)
        assertEquals("voice en: \"Two\" left to the screen reader", rig.out.diary.last { it.startsWith("voice") })
        // TalkBack turned off mid-brush: the next quarter is said again
        rig.screenReaderOn = false
        rig.scheduler.advance(30.0)
        assertEquals("Three", rig.out.said.last().first)
        // and on again: the floss and Done words stay (no announcement of their own)
        rig.screenReaderOn = true
        rig.scheduler.advance(60.0)
        rig.runtime.handle(FaceAction.TAP_START)
        assertEquals("Floss", rig.out.said.last().first)
        rig.scheduler.advance(45.5)
        assertEquals("Done", rig.out.said.last().first)
        assertEquals(WatchHaptic.SUCCESS, rig.out.haptics.last())
    }

    @Test
    fun withTalkBackOnAndTheWristDownTheCoachSaysTheQuarterItself() {
        // the brush runs on in the background: no face in front, so no announcement to rely on
        val rig = Rig(keepAliveRuns = true)
        rig.screenReaderOn = true
        rig.startBrush()
        rig.runtime.wentBackground()
        rig.scheduler.advance(31.0)
        assertEquals("Two", rig.out.said.last().first)
        // back in front: the quarter is TalkBack's again
        rig.runtime.cameForward()
        rig.scheduler.advance(30.0)
        assertEquals("Two", rig.out.said.last().first)
        assertEquals("voice en: \"Three\" left to the screen reader", rig.out.diary.last { it.startsWith("voice") })
    }

    @Test
    fun aLateTickPlaysOnlyTheNewestCueAndNeverReplaysMissedOnes() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(5.0)
        rig.out.haptics.clear()
        val before = rig.engine().stageElapsed
        // frozen for 40 s: one wake-up, at most 2.5 s counted, at most one cue played
        rig.scheduler.stall(40.0)
        val after = rig.engine().stageElapsed
        assertEquals(2.5, after - before, 1e-6)
        assertTrue(rig.out.haptics.size <= 1)
        assertTrue(rig.out.diary.any { it.startsWith("tick gap") })
    }

    @Test
    fun pauseStopsTheClockAndResumeCarriesOnWhereItStopped() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(12.0)
        val at = rig.engine().stageElapsed
        rig.runtime.handle(FaceAction.TOGGLE_PAUSE)
        assertTrue(rig.engine().paused)
        assertFalse(rig.runtime.clockRunning)
        assertEquals(0, rig.scheduler.repeating)
        assertFalse(rig.out.screenOn)
        assertEquals(WatchHaptic.STOP, rig.out.haptics.last())
        assertTrue(rig.out.voiceStops > 0)
        assertEquals(1, rig.keepAlive.ends)
        assertTrue(rig.store.checkpoint!!.first.paused)
        // the Ongoing Activity stays while the ritual is paused (the way back to it)
        assertTrue(rig.out.ongoing!!.paused)

        rig.scheduler.advance(60.0)
        assertEquals(at, rig.engine().stageElapsed, 1e-9)

        rig.runtime.handle(FaceAction.TOGGLE_PAUSE)
        assertFalse(rig.engine().paused)
        assertTrue(rig.runtime.clockRunning)
        assertTrue(rig.out.screenOn)
        assertEquals(WatchHaptic.START, rig.out.haptics.last())
        rig.scheduler.advance(1.0)
        assertEquals(at + 1.0, rig.engine().stageElapsed, 0.05)
    }

    @Test
    fun flossAndRinseStartOnlyOnATapOnTheStartCard() {
        val rig = Rig().startBrush(rinseOn)
        rig.scheduler.advance(121.0)
        var r = rig.engine()
        assertEquals(WatchRitualStage.FLOSS, r.stage)
        assertTrue(r.awaitingStart)
        assertEquals(WatchHaptic.NOTIFICATION, rig.out.haptics.last())
        assertFalse(rig.runtime.clockRunning)
        assertFalse("no screen held on a Start card", rig.out.screenOn)
        assertTrue(rig.out.ongoing!!.waiting)

        // nothing starts by itself, however long the card waits (short of the 10-minute expiry)
        rig.scheduler.advance(500.0)
        rig.runtime.cameForward()
        r = rig.engine()
        assertTrue(r.awaitingStart)
        assertEquals(0.0, r.stageElapsed, 0.0)

        rig.runtime.handle(FaceAction.TAP_START)
        r = rig.engine()
        assertFalse(r.awaitingStart)
        assertTrue(rig.runtime.clockRunning)
        assertTrue(rig.out.screenOn)
        assertEquals("Floss", rig.out.said.last().first)

        rig.scheduler.advance(46.0)
        r = rig.engine()
        assertEquals(WatchRitualStage.RINSE, r.stage)
        assertTrue(r.awaitingStart)
        rig.scheduler.advance(300.0)
        assertTrue(rig.engine().awaitingStart)
        assertEquals(0.0, rig.engine().stageElapsed, 0.0)
        rig.runtime.handle(FaceAction.TAP_START)
        assertEquals("Rinse", rig.out.said.last().first)
        assertTrue(rig.out.screenOn)
    }

    @Test
    fun aStartCardLeftUpTenMinutesFinishesTheBrushDatedWhenBrushingEnded() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(121.0)
        val brushEnd = rig.engine().stageEndedAt!!
        rig.scheduler.advance(601.0)
        rig.runtime.cameForward()
        val r = rig.engine()
        assertEquals(WatchRitualStage.DONE, r.stage)
        val record = rig.store.outbox!!.single()
        assertEquals(r.sessionId, record.sessionId)
        assertEquals(brushEnd, record.completedAt, 1e-6)
        assertEquals(WatchStageOutcome.SKIPPED, record.floss)
        assertNull(rig.store.checkpoint)
        assertNull("the Ongoing Activity ends with the ritual", rig.out.ongoing)
        assertTrue(rig.out.flushed.isNotEmpty())
    }

    @Test
    fun doneKeepsTheBrushAndLetsTheRuntimeGoAMomentLater() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(121.0)
        rig.runtime.handle(FaceAction.TAP_START)
        // floss ends at 45 s, half a second before this stops
        rig.scheduler.advance(45.5)
        val r = rig.engine()
        assertEquals(WatchRitualStage.DONE, r.stage)
        assertEquals(WatchHaptic.SUCCESS, rig.out.haptics.last())
        assertEquals("Done", rig.out.said.last().first)
        assertFalse(rig.runtime.clockRunning)
        assertFalse(rig.out.screenOn)
        assertNull(rig.out.ongoing)
        assertEquals(r.sessionId, rig.store.outbox!!.single().sessionId)
        assertEquals(r.sessionId, rig.out.flushed.last().single().sessionId)
        // "Done" is said and the song fades with the runtime still held, then it is let go
        val ends = rig.keepAlive.ends
        rig.scheduler.advance(1.5)
        assertEquals(ends, rig.keepAlive.ends)
        rig.scheduler.advance(1.0)
        assertEquals(ends + 1, rig.keepAlive.ends)
        // OK goes back to Ready
        rig.runtime.handle(FaceAction.CLOSE)
        assertNull(rig.runtime.engine)
        assertNull(rig.runtime.shown)
    }

    @Test
    fun aNewBrushStartedBeforeTheRuntimeLetsGoIsHeldWithoutAGap() {
        val rig = Rig(keepAliveRuns = true).startBrush()
        rig.scheduler.advance(121.0)
        rig.runtime.handle(FaceAction.TAP_START)
        rig.scheduler.advance(46.0)
        rig.runtime.handle(FaceAction.CLOSE)
        rig.runtime.handle(FaceAction.START)
        // the new brush gets a hold of its own at once (W0b: each running stretch is short)
        assertTrue(rig.keepAlive.running)
        val ends = rig.keepAlive.ends
        rig.scheduler.advance(5.0)
        assertEquals(ends, rig.keepAlive.ends)
        assertTrue(rig.keepAlive.running)
        assertFalse(rig.engine().paused)
    }

    @Test
    fun eachRunningStageGetsAHoldOfItsOwn() {
        // W0b: the foreground service is a short one (about 3 minutes), so a stage started on its
        // Start card before the last hold has gone is held anew, never carried over
        val rig = Rig(keepAliveRuns = true).startBrush()
        assertEquals(1, rig.keepAlive.begins)
        rig.scheduler.advance(120.5)
        assertTrue(rig.engine().awaitingStart)
        rig.scheduler.advance(1.0)
        rig.runtime.handle(FaceAction.TAP_START)
        assertEquals(WatchRitualStage.FLOSS, rig.engine().stage)
        assertEquals(2, rig.keepAlive.begins)
        assertEquals(1, rig.keepAlive.ends)
        assertTrue(rig.keepAlive.running)
        assertTrue(rig.out.diary.any { it.startsWith("keep-alive renewed") })
        // floss runs to Done; the hold goes 2.5 s later
        rig.scheduler.advance(46.0)
        rig.scheduler.advance(2.6)
        assertEquals(2, rig.keepAlive.ends)
        assertFalse(rig.keepAlive.running)
    }

    @Test
    fun anEarlyFlossIsHeldAnew() {
        val rig = Rig(keepAliveRuns = true).startBrush()
        rig.scheduler.advance(100.0)
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        rig.runtime.handle(FaceAction.TAP_FLOSS)
        rig.runtime.handle(FaceAction.TAP_FLOSS)
        assertEquals(WatchRitualStage.FLOSS, rig.engine().stage)
        assertFalse(rig.engine().awaitingStart)
        assertEquals(2, rig.keepAlive.begins)
        assertEquals(1, rig.keepAlive.ends)
        assertTrue(rig.keepAlive.running)
    }

    @Test
    fun aStepWithinTheSameStageKeepsTheHold() {
        val rig = Rig(keepAliveRuns = true).startBrush()
        rig.scheduler.advance(10.0)
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        rig.runtime.handle(FaceAction.TAP_NEXT)
        rig.runtime.handle(FaceAction.TAP_NEXT)
        assertEquals(WatchRitualStage.BRUSHING, rig.engine().stage)
        assertEquals(1, rig.keepAlive.begins)
        assertEquals(0, rig.keepAlive.ends)
    }

    @Test
    fun aSecondTapIsNeededAndTheArmingRunsOutAfterThreeSeconds() {
        val rig = Rig().startBrush()
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        rig.runtime.handle(FaceAction.TAP_FLOSS)
        assertEquals(WatchArm.FLOSS, rig.runtime.armed)
        rig.scheduler.advance(2.9)
        assertEquals(WatchArm.FLOSS, rig.runtime.armed)
        rig.scheduler.advance(0.2)
        assertNull(rig.runtime.armed)
        // armed again and confirmed in time: floss starts at once
        rig.runtime.handle(FaceAction.TAP_FLOSS)
        rig.runtime.handle(FaceAction.TAP_FLOSS)
        assertEquals(WatchRitualStage.FLOSS, rig.engine().stage)
        assertFalse(rig.engine().awaitingStart)
        assertEquals(0, rig.scheduler.pending)
    }

    @Test
    fun endUnderTwentySecondsDropsTheBrush() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(10.0)
        rig.runtime.handle(FaceAction.TAP_END)
        rig.runtime.handle(FaceAction.TAP_END)
        assertNull(rig.runtime.engine)
        assertNull(rig.store.checkpoint)
        assertTrue(rig.store.outbox.isNullOrEmpty())
        assertNull(rig.out.ongoing)
        assertFalse(rig.out.screenOn)
        assertFalse(rig.runtime.clockRunning)
    }

    @Test
    fun checkpointsAreKeptEveryFiveSecondsAndAtEveryChange() {
        val rig = Rig().startBrush()
        rig.store.checkpointWrites = 0
        rig.scheduler.advance(12.0)
        // ticks write at most one every 5 s
        assertTrue("wrote ${rig.store.checkpointWrites}", rig.store.checkpointWrites in 2..3)
        val (saved, savedAt) = rig.store.checkpoint!!
        assertEquals(rig.engine().sessionId, saved.sessionId)
        assertEquals(rig.clock.wall, savedAt, 5.1)
    }

    @Test
    fun aRitualSavedTenMinutesAgoIsOfferedAndResumedWhereItStopped() {
        val clock = FakeClock()
        val saved = WatchRitual.create(WatchSessionId.new(), clock.wall - 700, includeRinse = false)
        saved.advance(50.0, clock.wall - 650)
        val rig = Rig(StoredSession(settings = rinseOff, checkpoint = saved, savedAt = clock.wall - 600), clock = clock)
        assertNull(rig.runtime.engine)
        assertTrue(rig.runtime.faceState().canResume)
        rig.runtime.handle(FaceAction.RESUME)
        val r = rig.engine()
        assertFalse(r.paused)
        assertEquals(50.0, r.stageElapsed, 1e-9)
        assertTrue(rig.runtime.clockRunning)
        assertTrue(rig.out.screenOn)
    }

    @Test
    fun resumeRechecksTheSavedDeadlineAfterLoadingJustInTime() {
        val clock = FakeClock()
        val savedAt = clock.wall - WatchTimings.RESUME_WINDOW_SEC + 1
        val saved = WatchRitual.create(WatchSessionId.new(), savedAt - 50, includeRinse = false)
        saved.advance(50.0, savedAt)
        val rig = Rig(StoredSession(checkpoint = saved, savedAt = savedAt), clock = clock)
        assertTrue(rig.runtime.faceState().canResume)
        clock.move(1.0)
        rig.runtime.handle(FaceAction.RESUME)
        assertFalse(rig.runtime.faceState().canResume)
        assertFalse(rig.runtime.clockRunning)
        assertNull(rig.runtime.engine)
        assertNull(rig.store.checkpoint)
        assertTrue(rig.runtime.outbox.isEmpty())
    }

    @Test
    fun resumeExpiryKeepsCompletedStagesAtTheCheckpointOrEarlierPause() {
        val brushed = 1_800_000_000.0
        val floss = WatchRitual.create(WatchSessionId.new(), brushed - 120, includeRinse = true)
        floss.advance(120.0, brushed)
        floss.start()
        floss.advance(5.0, brushed + 5)
        val rinse = floss.copy()
        rinse.advance(40.0, brushed + 45)
        rinse.start()
        rinse.advance(5.0, brushed + 50)
        rinse.setPaused(true, brushed + 50)
        for (saved in listOf(floss, rinse)) {
            val savedAt = if (saved === floss) brushed + 5 else brushed + 52
            for (tap in listOf(true, false)) {
                val clock = FakeClock(wall = savedAt + WatchTimings.RESUME_WINDOW_SEC - 1)
                val rig = Rig(StoredSession(checkpoint = saved, savedAt = savedAt), clock = clock)
                assertTrue(rig.runtime.faceState().canResume)
                clock.move(2.0)
                if (tap) rig.runtime.handle(FaceAction.RESUME) else rig.runtime.cameForward()
                assertFalse(rig.runtime.faceState().canResume)
                assertFalse(rig.runtime.clockRunning)
                assertNull(rig.store.checkpoint)
                assertEquals(if (tap) WatchRitualStage.DONE else null, rig.runtime.engine?.stage)
                rig.runtime.handle(FaceAction.RESUME)
                val record = rig.store.outbox!!.single()
                assertEquals(if (saved === floss) savedAt else brushed + 50, record.completedAt, 1e-9)
                assertEquals(brushed, record.brushingEndedAt!!, 1e-9)
                assertEquals(if (saved === floss) WatchStageOutcome.SKIPPED else WatchStageOutcome.TIMED, record.floss)
                assertEquals(WatchStageOutcome.SKIPPED, record.rinse)
            }
        }
    }

    @Test
    fun anOldCheckpointIsNotOffered() {
        val clock = FakeClock()
        val saved = WatchRitual.create(WatchSessionId.new(), clock.wall - 4_000, includeRinse = false)
        saved.advance(50.0, clock.wall - 3_950)
        val rig = Rig(StoredSession(checkpoint = saved, savedAt = clock.wall - 3_900), clock = clock)
        assertFalse(rig.runtime.faceState().canResume)
        assertEquals("clearCheckpoint", rig.store.ops.single())
    }

    @Test
    fun leavingTheAppWithoutAKeepAlivePausesAndKeepsTheBrush() {
        val rig = Rig(keepAliveRuns = false).startBrush()
        rig.scheduler.advance(8.0)
        rig.runtime.wentBackground()
        assertTrue(rig.engine().paused)
        assertFalse(rig.runtime.clockRunning)
        assertTrue(rig.store.checkpoint!!.first.paused)
        assertFalse(rig.out.screenOn)
    }

    @Test
    fun leavingTheAppWithAKeepAliveCarriesOn() {
        val rig = Rig(keepAliveRuns = true).startBrush()
        rig.scheduler.advance(8.0)
        rig.runtime.wentBackground()
        assertFalse(rig.engine().paused)
        rig.scheduler.advance(2.0)
        assertEquals(10.0, rig.engine().stageElapsed, 0.05)
    }

    @Test
    fun theSystemEndingTheKeepAlivePausesTheBrush() {
        val rig = Rig(keepAliveRuns = true).startBrush()
        rig.scheduler.advance(8.0)
        rig.keepAlive.systemEnds()
        assertTrue(rig.engine().paused)
        assertFalse(rig.runtime.clockRunning)
        assertTrue(rig.store.checkpoint!!.first.paused)
    }

    @Test
    fun theProvisionalKeepAliveNeverClaimsToRun() {
        val k = ProvisionalKeepAlive()
        var ended = false
        k.begin { ended = true }
        assertFalse(k.running)
        k.end()
        assertFalse(k.running)
        assertFalse(ended)
        assertEquals(WristDownDesign.PROVISIONAL, k.design)
    }

    @Test
    fun theVoiceSpeaksThePhonesLanguageAndHonoursItsSwitch() {
        val de = Rig().startBrush(rinseOff.copy(language = CoachLanguage.GERMAN))
        assertEquals("Putzen" to CoachLanguage.GERMAN, de.out.said.single())
        assertEquals("Putzen", de.out.ongoing!!.title)

        val quiet = Rig().startBrush(rinseOff.copy(voiceCoach = false))
        assertTrue(quiet.out.said.isEmpty())
        quiet.scheduler.advance(31.0)
        assertTrue(quiet.out.said.isEmpty())
        // the taps still carry the ritual
        assertTrue(quiet.out.haptics.size > 3)
    }

    @Test
    fun theSongDipsUnderEachSpokenWord() {
        val rig = Rig().startBrush()
        assertEquals(1, rig.out.ducks)
        rig.scheduler.advance(31.0)
        assertEquals(2, rig.out.ducks)
        assertEquals(WatchRitualStage.BRUSHING, rig.out.followed.last()!!.stage)
    }

    @Test
    fun theWatchsOwnLanguageIsUsedUntilThePhoneSaysOtherwise() {
        val rig = Rig(languages = listOf("ja-JP"))
        rig.runtime.handle(FaceAction.START)
        assertEquals(CoachLanguage.JAPANESE, rig.out.said.single().second)
        assertEquals(CoachLanguage.JAPANESE, rig.runtime.faceState().language)
    }

    @Test
    fun anAnswerIsSavedAsTheLastResultBeforeTheOutboxLetsTheBrushGo() {
        val rig = Rig().startBrush()
        rig.runtime.received(WatchPhoneSettings(includeRinse = false, revision = 2.0))
        rig.runtime.companion(true)
        rig.scheduler.advance(30.0)
        rig.runtime.handle(FaceAction.TAP_END)
        rig.runtime.handle(FaceAction.TAP_END)
        val id = rig.engine().sessionId
        assertTrue(rig.runtime.faceState().syncPending)
        rig.store.ops.clear()
        rig.runtime.received(WatchBrushAck(id, 3, stampAwarded = false, fullReward = false))
        assertEquals(listOf("lastResult", "outbox"), rig.store.ops)
        assertEquals(id, rig.runtime.lastResult!!.ack.sessionId)
        assertTrue(rig.store.outbox!!.isEmpty())
        assertEquals(3, rig.runtime.faceState().ack!!.ionsAwarded)
        assertFalse(rig.runtime.faceState().syncPending)
    }

    @Test
    fun anOlderBrushsAnswerReplayedLaterLeavesTheLastResultAlone() {
        // state table row W1
        val rig = Rig()
        val older = finishedBrush(rig, 30.0)
        rig.runtime.handle(FaceAction.CLOSE)
        val newer = finishedBrush(rig, 40.0)
        rig.runtime.received(WatchBrushAck(newer, 5, stampAwarded = true, fullReward = false))
        rig.runtime.received(WatchBrushAck(older, 2, stampAwarded = false, fullReward = false))
        assertEquals(newer, rig.runtime.lastResult!!.ack.sessionId)
        assertTrue("the older record still leaves the outbox", rig.store.outbox!!.isEmpty())
        // a corrected answer for the brush shown replaces it (rows N11, N13)
        rig.runtime.received(WatchBrushAck(newer, 7, stampAwarded = true, fullReward = false, seq = 2))
        assertEquals(7, rig.runtime.lastResult!!.ack.ionsAwarded)
        rig.runtime.received(WatchBrushAck(newer, 1, stampAwarded = false, fullReward = false, seq = 1))
        assertEquals(7, rig.runtime.lastResult!!.ack.ionsAwarded)
        assertEquals(7, rig.runtime.faceState().lastResult!!.ionsAwarded)
    }

    private fun finishedBrush(rig: Rig, brushSec: Double): String {
        rig.runtime.received(rinseOff)
        rig.runtime.handle(FaceAction.START)
        rig.scheduler.advance(brushSec)
        rig.runtime.handle(FaceAction.TAP_END)
        rig.runtime.handle(FaceAction.TAP_END)
        return rig.engine().sessionId
    }

    @Test
    fun theLastResultSurvivesARestart() {
        val ack = WatchBrushAck(WatchSessionId.new(), 4, stampAwarded = true, fullReward = true, seq = 3)
        val rig = Rig(StoredSession(lastResult = LastResult(ack, 1_799_999_000.0)))
        assertEquals(ack, rig.runtime.lastResult!!.ack)
        assertEquals(ack, rig.runtime.faceState().lastResult)
    }

    @Test
    fun eachFrameIsProjectedFromItsOwnMomentOnlyWhileTheClockRuns() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(10.0)
        val shownAt = rig.engine().stageElapsed
        // half a second after the last tick the frame looks half a second ahead
        val ahead = rig.runtime.ritualAt(rig.clock.uptime + 0.5)!!
        assertEquals(rig.engine().stageElapsed + 0.5, ahead.stageElapsed, 0.11)
        // a stalled clock (no tick for 3 s) shows what is known, not a guess
        val stale = rig.runtime.ritualAt(rig.clock.uptime + 4.0)!!
        assertEquals(rig.runtime.shown!!.stageElapsed, stale.stageElapsed, 1e-9)
        // paused: the frame stands still
        rig.runtime.handle(FaceAction.TOGGLE_PAUSE)
        assertEquals(rig.engine().stageElapsed, rig.runtime.ritualAt(rig.clock.uptime + 0.5)!!.stageElapsed, 1e-9)
        assertTrue(shownAt > 0)
    }

    @Test
    fun anAmbientStillShowsTheCurrentStageDimmed() {
        val rig = Rig().startBrush()
        rig.scheduler.advance(40.0)
        val still = rig.runtime.faceState(dimmed = true, frameUptime = rig.clock.uptime + 0.3)
        assertTrue(still.dimmed)
        assertEquals(WatchRitualStage.BRUSHING, still.ritual!!.stage)
        assertEquals(rig.engine().stageElapsed + 0.3, still.ritual.stageElapsed, 0.11)
    }

    @Test
    fun theScreenIsHeldOnOnlyWhileAStageRuns() {
        assertFalse(RunningScreen.keepOn(null))
        val r = WatchRitual.create(WatchSessionId.new(), 0.0, includeRinse = false)
        assertTrue(RunningScreen.keepOn(r))
        val paused = r.copy().also { it.setPaused(true, 1.0) }
        assertFalse(RunningScreen.keepOn(paused))
        val waiting = r.copy().also { it.advance(121.0, 121.0) }
        assertTrue(waiting.awaitingStart)
        assertFalse(RunningScreen.keepOn(waiting))
        val done = r.copy().also { it.end(30.0) }
        assertFalse(RunningScreen.keepOn(done))
    }

    @Test
    fun listenersHearEveryChangeOnceASecondNotTenTimes() {
        val rig = Rig()
        var heard = 0
        rig.runtime.addListener { heard++ }
        rig.startBrush()
        val atStart = heard
        assertTrue(atStart >= 1)
        rig.scheduler.advance(5.0)
        assertTrue("heard ${heard - atStart} in 5 s", heard - atStart in 4..8)
    }

    @Test
    fun anOngoingActivityLeftByAKilledProcessIsTakenDownAtLaunch() {
        val rig = Rig()
        assertEquals(listOf<OngoingStatus?>(null), rig.out.ongoingShown)
        // and a launch with a ritual to resume shows none until it is resumed
        val clock = FakeClock()
        val saved = WatchRitual.create(WatchSessionId.new(), clock.wall - 100, includeRinse = false)
        saved.advance(40.0, clock.wall - 60)
        val resumable = Rig(StoredSession(checkpoint = saved, savedAt = clock.wall - 50), clock = clock)
        assertEquals(listOf<OngoingStatus?>(null), resumable.out.ongoingShown)
        resumable.runtime.handle(FaceAction.RESUME)
        assertEquals(WatchRitualStage.BRUSHING, resumable.out.ongoing!!.stage)
    }

    @Test
    fun outboxIsSentWhenThePhoneAppIsKnownAndWhenTheAppComesForward() {
        val rig = Rig()
        rig.runtime.companion(true)
        rig.runtime.cameForward()
        assertEquals(2, rig.out.flushed.size)
    }

    @Test
    fun settingsFromThePhoneAreKeptAndOlderOnesIgnored() {
        val rig = Rig()
        rig.runtime.received(WatchPhoneSettings(includeRinse = false, revision = 5.0))
        rig.runtime.received(WatchPhoneSettings(includeRinse = true, revision = 4.0))
        assertEquals(5.0, rig.store.settings!!.revision, 0.0)
        assertFalse(rig.runtime.faceState().includeRinse)
    }

    @Test
    fun theSessionIdFactoryIsApplesFormInEveryLocale() {
        val saved = java.util.Locale.getDefault()
        try {
            java.util.Locale.setDefault(java.util.Locale.forLanguageTag("tr-TR"))
            repeat(200) {
                val id = WatchSessionId.new()
                assertTrue(id, WatchSessionId.isAppleForm(id))
            }
        } finally {
            java.util.Locale.setDefault(saved)
        }
        // one UUID, written as Swift's UUID().uuidString writes it
        val uuid = java.util.UUID.fromString("6f1c2a4e-0b7d-4c3a-9e51-2d8f7a6b5c40")
        assertEquals("6F1C2A4E-0B7D-4C3A-9E51-2D8F7A6B5C40", WatchSessionId.of(uuid))
        assertNotNull(WatchSessionId.new())
    }

    @Test
    fun waitingStageExpiresWithoutForegroundChangeAndClearsArmedChoice() {
        val rig = Rig().startBrush(rinseOn)
        // Advance 121s into brushing so the Floss Start card appears.
        rig.scheduler.advance(121.0)
        assertTrue(rig.engine().awaitingStart)
        val stageEnd = rig.engine().stageEndedAt!!

        // Advance 601s with NO cameForward() call: wait-expiry scheduler must finish the ritual once.
        rig.scheduler.advance(601.0)
        assertEquals(WatchRitualStage.DONE, rig.engine().stage)
        assertEquals(1, rig.runtime.outbox.size)
        assertEquals(stageEnd, rig.runtime.outbox[0].completedAt, 0.001)

        // Repeated taps after expiry add 0 extra records.
        rig.runtime.handle(FaceAction.TAP_START)
        rig.runtime.handle(FaceAction.TAP_SKIP)
        rig.runtime.handle(FaceAction.TAP_SKIP)
        assertEquals(1, rig.runtime.outbox.size)
    }

    @Test
    fun waitingStageExpiresOnSecondSkipTapAtExactDeadline() {
        val rig = Rig().startBrush(rinseOn)
        rig.scheduler.advance(121.0)
        assertTrue(rig.engine().awaitingStart)
        val stageEnd = rig.engine().stageEndedAt!!
        val waitLeft = 600.0 - (rig.clock.wallSec() - rig.engine().waitingSince!!)
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        // Advance just before the scheduler timer fires, then move wall clock to exact deadline.
        rig.scheduler.advance(waitLeft - 0.5)
        rig.runtime.handle(FaceAction.TAP_SKIP) // arm Skip at 599.5s
        assertEquals(WatchArm.SKIP, rig.runtime.armed)
        rig.clock.wall += 0.5 // exact 600s before the timer callback fires
        rig.runtime.handle(FaceAction.TAP_SKIP)
        assertNull(rig.runtime.armed)
        assertEquals(WatchRitualStage.DONE, rig.engine().stage)
        assertEquals(1, rig.runtime.outbox.size)
        assertEquals(stageEnd, rig.runtime.outbox[0].completedAt, 0.001)
    }

    @Test
    fun sessionExpiresWaitOnOpenControlsAndTogglePauseAndAcceptsSettings() {
        val session = org.mouthlife.plaque.wear.session.WatchSession()
        val t0 = 1_800_000_000.0
        session.handle(org.mouthlife.plaque.wear.session.WatchSessionEvent.Settings(rinseOn), t0)
        session.handle(org.mouthlife.plaque.wear.session.WatchSessionEvent.Start(WatchSessionId.new()), t0)
        var now = t0
        repeat(242) {
            now += 0.5
            session.handle(org.mouthlife.plaque.wear.session.WatchSessionEvent.Tick(0.5), now)
        }
        val waitStart = session.engine!!.waitingSince!!
        val stageEnd = session.engine!!.stageEndedAt!!

        val fx = session.handle(org.mouthlife.plaque.wear.session.WatchSessionEvent.OpenControls, waitStart + 601.0)
        assertEquals(WatchRitualStage.DONE, session.engine!!.stage)
        assertFalse(session.showControls)
        assertEquals(1, session.outbox.size)
        assertEquals(stageEnd, session.outbox[0].completedAt, 0.001)
        assertTrue(fx.any { it is org.mouthlife.plaque.wear.session.WatchSessionEffect.SaveOutbox })

        val settingsFx = session.handle(
            org.mouthlife.plaque.wear.session.WatchSessionEvent.Settings(WatchPhoneSettings(includeRinse = false, revision = 2.0)),
            waitStart + 602.0
        )
        assertEquals(listOf(org.mouthlife.plaque.wear.session.WatchSessionEffect.SaveSettings), settingsFx)
        assertFalse(session.settings.includeRinse)
    }
}
