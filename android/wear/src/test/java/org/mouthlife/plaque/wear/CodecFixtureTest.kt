package org.mouthlife.plaque.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture.list
import org.mouthlife.plaque.wear.Fixture.near
import org.mouthlife.plaque.wear.Fixture.num
import org.mouthlife.plaque.wear.Fixture.obj
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchSessionId
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull

/** The wire contract (§3.3): every valid and invalid case Swift decoded, decoded the same way. */
class CodecFixtureTest {
    private val codec = obj(Fixture.root["codec"])

    @Test
    fun recordsDecodeAsInSwift() {
        val cases = list(codec["record"]).map(::obj)
        assertTrue(cases.size >= 15)
        for ((i, c) in cases.withIndex()) {
            val input = obj(c["input"])
            val r = WatchBrushRecord.fromMap(input)
            val want = c["expect"]
            val where = "record case $i $input"
            if (want == null) {
                assertNull(where, r)
                continue
            }
            val w = obj(want)
            r!!
            assertEquals("$where version", num(w["version"]).toInt(), r.version)
            assertEquals("$where id", w["sessionId"], r.sessionId)
            near("$where brushed", num(w["brushedSec"]), r.brushedSec)
            assertEquals("$where floss", w["floss"], r.floss.raw)
            assertEquals("$where rinse", w["rinse"], r.rinse.raw)
            assertEquals("$where rinseOffered", w["rinseOffered"], r.rinseOffered)
            near("$where at", num(w["completedAt"]), r.completedAt)
            near("$where brushAt", Fixture.numOrNull(w["brushingEndedAt"]), r.brushingEndedAt)
            // the phone converts to milliseconds at the edge and nowhere else
            near("$where atMs", num(w["completedAtMs"]), r.completedAt * 1000, 1e-3)
            near("$where brushAtMs", Fixture.numOrNull(w["brushingEndedAtMs"]), r.brushingEndedAt?.let { it * 1000 }, 1e-3)
            val ri = obj(w["rewardInputs"])
            assertEquals("$where withFloss", ri["withFloss"], r.rewardInputs.withFloss)
            assertEquals("$where withRinse", ri["withRinse"], r.rewardInputs.withRinse)
            assertEquals("$where fullBrush", ri["fullBrush"], r.rewardInputs.fullBrush)
            assertEquals("$where rinseStepOff", ri["rinseStepOff"], r.rewardInputs.rinseStepOff)
            Fixture.assertWire("$where dictionary", w["dictionary"], r.toMap())
        }
    }

    @Test
    fun acksDecodeAsInSwift() {
        for ((i, c) in list(codec["ack"]).map(::obj).withIndex()) {
            val input = obj(c["input"])
            val a = WatchBrushAck.fromMap(input)
            val where = "ack case $i $input"
            val want = c["expect"]
            if (want == null) {
                assertNull(where, a)
                continue
            }
            val w = obj(want)
            a!!
            assertEquals("$where id", w["sessionId"], a.sessionId)
            assertEquals("$where ions", num(w["ionsAwarded"]).toInt(), a.ionsAwarded)
            assertEquals("$where stamp", w["stampAwarded"], a.stampAwarded)
            assertEquals("$where full", w["fullReward"], a.fullReward)
            // Swift has no seq; Kotlin reads it (Wear OS corrections, §3.3) and writes it only above 1
            val wire = a.toMap().filterKeys { it != "seq" }
            Fixture.assertWire("$where dictionary", w["dictionary"], wire)
        }
    }

    @Test
    fun anAckCarriesItsSequenceForCorrections() {
        val first = WatchBrushAck.fromMap(mapOf("kind" to "ack", "id" to "x", "ions" to 30))!!
        assertEquals(1L, first.seq)
        assertEquals(setOf("kind", "id", "ions", "stamp", "full"), first.toMap().keys)
        val corrected = WatchBrushAck.fromMap(mapOf("kind" to "ack", "id" to "x", "ions" to 0, "seq" to 2))!!
        assertEquals(2L, corrected.seq)
        assertEquals(2L, corrected.toMap()["seq"])
        assertEquals(1L, WatchBrushAck.fromMap(mapOf("kind" to "ack", "id" to "x", "ions" to 1, "seq" to 0))!!.seq)
        assertEquals(1L, WatchBrushAck.fromMap(mapOf("kind" to "ack", "id" to "x", "ions" to 1, "seq" to 1.5))!!.seq)
    }

    @Test
    fun settingsDecodeAsInSwift() {
        for ((i, c) in list(codec["settings"]).map(::obj).withIndex()) {
            val input = obj(c["input"])
            val s = WatchPhoneSettings.fromMap(input)
            val where = "settings case $i $input"
            val want = c["expect"]
            if (want == null) {
                assertNull(where, s)
                continue
            }
            val w = obj(want)
            s!!
            assertEquals("$where rinse", w["includeRinse"], s.includeRinse)
            near("$where rinseSec", num(w["rinseSec"]), s.rinseSec)
            assertEquals("$where lang", w["language"], s.language?.code)
            near("$where rev", num(w["revision"]), s.revision)
            assertEquals("$where voice", w["voiceCoach"], s.voiceCoach)
            Fixture.assertWire("$where dictionary", w["dictionary"], s.toMap())
        }
    }

    @Test
    fun theSettingsRevisionKeepsRisingAsInSwift() {
        for (c in list(codec["nextRevision"]).map(::obj)) {
            assertEquals("nextRevision $c", num(c["expect"]), WatchPhoneSettings.nextRevision(num(c["last"]), num(c["now"])), 0.0)
        }
    }

    @Test
    fun anIdIsCountedInCharactersAsSwiftDoes() {
        val base = mapOf("kind" to "brush", "v" to 1, "brushed" to 30.0, "floss" to "timed", "rinse" to "notOffered", "rinseOffered" to false, "at" to 1.8e9)
        // 64 family emoji: 64 characters to Swift, far more UTF-16 units
        val family = "👨‍👩‍👧"
        assertEquals(64, WatchBrushRecord.fromMap(base + ("id" to family.repeat(64)))!!.sessionId.let { org.mouthlife.plaque.wear.ritual.characterCount(it) })
        assertNull(WatchBrushRecord.fromMap(base + ("id" to family.repeat(65))))
    }

    /** Every `sessionId` value under [v], at any depth. */
    private fun sessionIds(v: Any?, out: MutableList<String> = mutableListOf()): List<String> {
        when (v) {
            is Map<*, *> -> for ((k, x) in v) {
                if (k == "sessionId" && x is String) out += x
                sessionIds(x, out)
            }
            is List<*> -> v.forEach { sessionIds(it, out) }
        }
        return out
    }

    @Test
    fun sessionIdsAreWrittenAsApplesUuidString() {
        // Swift's own ids in the ritual and controller scripts: all `UUID().uuidString`.
        val swiftIds = sessionIds(Fixture.root["ritual"]) + sessionIds(Fixture.root["session"])
        assertTrue(swiftIds.size > 100)
        for (id in swiftIds) assertTrue("Swift id $id", WatchSessionId.isAppleForm(id))

        // New Wear OS ids take the same form, never java.util.UUID's lower case.
        val made = List(500) { WatchSessionId.new() }
        for (id in made) assertTrue("new id $id", WatchSessionId.isAppleForm(id))
        assertEquals("ids are unique", made.size, made.toSet().size)
        val ritual = WatchRitual.create(made[0], 1_000.0, includeRinse = false)
        ritual.end(1_030.0)
        val record = ritual.record!!
        assertTrue(WatchSessionId.isAppleForm(record.sessionId))

        // The two spellings of one UUID are different sessions to the phone, which is why the
        // form matters; the decoder itself stays as lenient as Swift's.
        val lower = made[0].lowercase()
        assertFalse(WatchSessionId.isAppleForm(lower))
        val wire = record.toMap()
        assertNotNull(WatchBrushRecord.fromMap(wire + ("id" to lower)))
        assertTrue(WatchBrushRecord.fromMap(wire + ("id" to lower))!!.sessionId != record.sessionId)
    }
}
