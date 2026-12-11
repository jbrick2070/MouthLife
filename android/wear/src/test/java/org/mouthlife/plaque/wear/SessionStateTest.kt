package org.mouthlife.plaque.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchSessionId
import org.mouthlife.plaque.wear.session.WatchSession
import org.mouthlife.plaque.wear.session.WatchSessionEvent

/**
 * The session's state changes only through `handle` and `tick`. Every setter is private (the
 * compiler guards that); these check the values handed out cannot change it either.
 */
class SessionStateTest {
    private val t0 = 1_800_000_000.0

    @Test
    fun theRitualHandedOutIsACopy() {
        val s = WatchSession()
        s.handle(WatchSessionEvent.Start(WatchSessionId.new()), t0)
        val seen = s.engine!!
        assertNotSame(seen, s.engine)
        // driving the copy to the end leaves the session's ritual where it was
        seen.end(t0 + 30)
        assertEquals(WatchRitualStage.DONE, seen.stage)
        assertEquals(WatchRitualStage.BRUSHING, s.engine!!.stage)
        assertEquals(0.0, s.engine!!.stageElapsed, 0.0)
    }

    @Test
    fun theOutboxIsTheSessionsOwn() {
        val s = WatchSession()
        val ritual = WatchRitual.create(WatchSessionId.new(), t0, includeRinse = false)
        ritual.end(t0 + 60)
        val given = mutableListOf<WatchBrushRecord>(ritual.record!!)
        s.handle(WatchSessionEvent.Loaded(settings = null, outbox = given, checkpoint = null, savedAt = null), t0 + 61)
        assertEquals(1, s.outbox.size)
        // the caller's list changing later changes nothing here
        given.clear()
        assertEquals(1, s.outbox.size)
        // and the list handed out cannot be changed through a cast
        @Suppress("UNCHECKED_CAST")
        val asMutable = s.outbox as MutableList<WatchBrushRecord>
        try {
            asMutable.clear()
            fail("the outbox could be cleared from outside")
        } catch (_: UnsupportedOperationException) {
            assertTrue(s.outbox.isNotEmpty())
        }
    }
}
