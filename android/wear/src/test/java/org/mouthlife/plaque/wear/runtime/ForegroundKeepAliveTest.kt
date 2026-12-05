package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The measured wrist-down design (W0b, docs/wearos-plan.md §3.2): a short foreground service holds
 * the clock, taps and audio while a stage runs. On the desk: when it claims to run, when it lets
 * go, and that every way the system can take it away pauses the brush exactly once.
 */
class ForegroundKeepAliveTest {
    private class FakeService(var accepts: Boolean = true) : ForegroundServicePort {
        var starts = 0
        var stops = 0
        override fun start(): Boolean {
            starts++
            return accepts
        }

        override fun stop() {
            stops++
        }
    }

    private val clock = FakeClock()
    private val scheduler = FakeScheduler(clock)
    private val service = FakeService()
    private val notes = mutableListOf<String>()
    private val keepAlive = ForegroundServiceKeepAlive(service, scheduler) { notes += it }

    @Test
    fun itIsTheForegroundServiceDesign() {
        assertEquals(WristDownDesign.FOREGROUND_SERVICE, keepAlive.design)
        assertFalse(keepAlive.running)
    }

    @Test
    fun beginStartsTheServiceAndRunsUntilEnd() {
        var ended = 0
        keepAlive.begin { ended++ }
        assertTrue(keepAlive.running)
        assertEquals(1, service.starts)
        keepAlive.end()
        assertFalse(keepAlive.running)
        assertEquals(1, service.stops)
        // letting it go is not the system taking it away
        assertEquals(0, ended)
        assertEquals(0, scheduler.pending)
    }

    @Test
    fun aSecondBeginWhileHeldStartsNothingNew() {
        keepAlive.begin {}
        keepAlive.begin {}
        assertEquals(1, service.starts)
        assertTrue(keepAlive.running)
    }

    @Test
    fun aRefusedStartNeverClaimsToRun() {
        service.accepts = false
        var ended = 0
        keepAlive.begin { ended++ }
        assertFalse(keepAlive.running)
        assertEquals(0, ended)
        assertEquals(0, scheduler.pending)
        assertTrue(notes.any { "refused" in it })
        // and ending what never started stops nothing
        keepAlive.end()
        assertEquals(0, service.stops)
    }

    @Test
    fun theSystemTimingOutTheServicePausesOnce() {
        var ended = 0
        keepAlive.begin { ended++ }
        keepAlive.systemEnded("timeout")
        keepAlive.systemEnded("timeout")
        assertEquals(1, ended)
        assertFalse(keepAlive.running)
        // the service is stopped, as the timeout rule asks, or the app is declared not responding
        assertEquals(1, service.stops)
        assertEquals(0, scheduler.pending)
        assertTrue(notes.any { "timeout" in it })
    }

    @Test
    fun aSystemEndAfterEndIsIgnored() {
        var ended = 0
        keepAlive.begin { ended++ }
        keepAlive.end()
        keepAlive.systemEnded("destroyed")
        assertEquals(0, ended)
        assertEquals(1, service.stops)
    }

    @Test
    fun itsOwnGuardLetsGoBeforeTheSystemsThreeMinutesOnEveryVersion() {
        assertTrue(ForegroundServiceKeepAlive.GUARD_SEC < 180.0)
        // the longest running stretch: a 2:00 brushing stage and "Done" fading out (2.5 s)
        assertTrue(ForegroundServiceKeepAlive.GUARD_SEC > 125.0)
        var ended = 0
        keepAlive.begin { ended++ }
        scheduler.advance(ForegroundServiceKeepAlive.GUARD_SEC - 0.5)
        assertEquals(0, ended)
        assertTrue(keepAlive.running)
        scheduler.advance(1.0)
        assertEquals(1, ended)
        assertFalse(keepAlive.running)
        assertEquals(1, service.stops)
    }

    @Test
    fun aNewHoldGetsAFreshGuard() {
        var ended = 0
        keepAlive.begin { ended++ }
        scheduler.advance(100.0)
        keepAlive.end()
        keepAlive.begin { ended++ }
        scheduler.advance(100.0)
        assertEquals(0, ended)
        assertTrue(keepAlive.running)
        assertEquals(2, service.starts)
    }
}
