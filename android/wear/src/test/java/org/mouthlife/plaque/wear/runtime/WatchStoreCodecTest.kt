package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchSessionId

/**
 * What the session files hold (docs/wearos-plan.md §3.2): the checkpoint in the same keys as
 * Swift's `WatchRitual` Codable form (the fixture's engine states), the outbox as wire records,
 * the last result as the phone's answer plus when that brush ended.
 */
class WatchStoreCodecTest {
    /** Every ritual state the controller scripts pass through. */
    private fun fixtureRituals(): List<Map<String, Any?>> {
        val out = mutableListOf<Map<String, Any?>>()
        for (script in Fixture.list(Fixture.root["session"])) {
            for (step in Fixture.list(Fixture.obj(script)["steps"])) {
                val expect = Fixture.obj(step)["expect"]?.let { Fixture.obj(it) } ?: continue
                val state = expect["state"]?.let { Fixture.obj(it) } ?: continue
                for (key in listOf("engine", "resumable")) state[key]?.let { out += Fixture.obj(it) }
            }
        }
        return out
    }

    @Test
    fun everyRitualTheScriptsReachSurvivesTheCheckpointFile() {
        val states = fixtureRituals()
        assertTrue("states: ${states.size}", states.size > 50)
        for (s in states) {
            val want = Fixture.ritual(s)
            val decoded = WatchStoreCodec.ritualFromMap(s)
            assertEquals(want, decoded)
            val (back, savedAt) = WatchStoreCodec.checkpointFromMap(WatchStoreCodec.checkpointToMap(want, 1_800_000_123.5))!!
            assertEquals(want, back)
            assertEquals(1_800_000_123.5, savedAt, 0.0)
        }
    }

    @Test
    fun aDamagedCheckpointIsNoCheckpoint() {
        val r = WatchRitual.create(WatchSessionId.new(), 1_800_000_000.0, includeRinse = true)
        val good = WatchStoreCodec.checkpointToMap(r, 1_800_000_010.0)
        assertTrue(WatchStoreCodec.checkpointFromMap(good) != null)
        assertNull(WatchStoreCodec.checkpointFromMap(good - "savedAt"))
        val ritual = Fixture.obj(good["ritual"])
        for (key in listOf("sessionId", "stage", "stageElapsed", "floss", "rinse", "includeRinse", "paused")) {
            assertNull(key, WatchStoreCodec.checkpointFromMap(good + ("ritual" to (ritual - key))))
        }
        assertNull(WatchStoreCodec.checkpointFromMap(good + ("ritual" to (ritual + ("stage" to "gargle")))))
        assertNull(WatchStoreCodec.checkpointFromMap(good + ("ritual" to (ritual + ("stageElapsed" to Double.NaN)))))
        assertNull(WatchStoreCodec.checkpointFromMap(good + ("ritual" to "not a ritual")))
    }

    @Test
    fun theOutboxKeepsEachBrushOnceAndDropsOnlyDamagedOnes() {
        val a = finished(30.0)
        val b = finished(45.0)
        val list = WatchStoreCodec.outboxToList(listOf(a, b))
        val full = WatchStoreCodec.OutboxSnapshot(listOf(a, b), complete = true)
        assertEquals(full, WatchStoreCodec.decodeOutbox(list))
        // The same brush twice (two writers, an old file) is still a complete snapshot.
        assertEquals(full, WatchStoreCodec.decodeOutbox(list + list.first()))
        val damaged = listOf(list[0], mapOf("kind" to "brush"), 7, list[1])
        assertEquals(full.copy(complete = false), WatchStoreCodec.decodeOutbox(damaged))
        assertNull(WatchStoreCodec.decodeOutbox("not a list"))
        assertNull(WatchStoreCodec.decodeOutbox(mapOf("partial" to true)))
        for (complete in listOf(false, true)) {
            val empty = WatchStoreCodec.encodeOutbox(emptyList(), complete)
            assertEquals(WatchStoreCodec.OutboxSnapshot(emptyList(), complete), WatchStoreCodec.decodeOutbox(empty))
        }
    }

    @Test
    fun theLastResultKeepsTheAnswerAndItsBrushTime() {
        val ack = WatchBrushAck(WatchSessionId.new(), 4, stampAwarded = true, fullReward = true, seq = 2)
        val r = LastResult(ack, 1_800_000_100.0)
        assertEquals(r, WatchStoreCodec.lastResultFromMap(WatchStoreCodec.lastResultToMap(r)))
        val noTime = LastResult(ack, null)
        assertEquals(noTime, WatchStoreCodec.lastResultFromMap(WatchStoreCodec.lastResultToMap(noTime)))
        assertNull(WatchStoreCodec.lastResultFromMap(mapOf("ack" to mapOf("kind" to "nope"))))
    }

    @Test
    fun theLastResultChangesOnlyForTheSameBrushCorrectedOrANewerBrush() {
        val shown = LastResult(WatchBrushAck("B", 5, stampAwarded = false, fullReward = false), 2_000.0)
        // nothing shown yet: any answer is shown
        assertEquals("A", LastResult.apply(null, WatchBrushAck("A", 1, false, false), null).ack.sessionId)
        // W1: an older brush's answer replayed later
        assertEquals(shown, LastResult.apply(shown, WatchBrushAck("A", 9, false, false), 1_000.0))
        // an answer whose brush time is not known (its record already gone) is not newer
        assertEquals(shown, LastResult.apply(shown, WatchBrushAck("A", 9, false, false), null))
        // a newer brush
        assertEquals("C", LastResult.apply(shown, WatchBrushAck("C", 1, false, false), 3_000.0).ack.sessionId)
        // N11 / N13: the same brush with a higher seq replaces it, keeping its time; equal or lower does not
        val corrected = LastResult.apply(shown, WatchBrushAck("B", 7, false, false, seq = 2), null)
        assertEquals(7, corrected.ack.ionsAwarded)
        assertEquals(2_000.0, corrected.brushAt!!, 0.0)
        assertEquals(shown, LastResult.apply(shown, WatchBrushAck("B", 1, false, false, seq = 1), 2_000.0))
    }

    private fun finished(sec: Double) = WatchRitual.create(WatchSessionId.new(), 1_800_000_000.0, includeRinse = false).let {
        it.advance(sec, 1_800_000_000.0 + sec)
        it.end(1_800_000_000.0 + sec)
        it.record!!
    }
}
