package org.mouthlife.plaque.wear

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.mouthlife.plaque.wear.ritual.BrushPhaseState
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchStageOutcome
import java.io.File
import kotlin.math.abs

/** tests/fixtures/watchRitual.json, written by Swift's WatchFixtureTests, as plain Kotlin values. */
object Fixture {
    val file: File by lazy {
        val dir = System.getProperty("mouthlife.fixtures") ?: error("mouthlife.fixtures is not set (see wear/build.gradle)")
        File(dir, "watchRitual.json")
    }

    @Suppress("UNCHECKED_CAST")
    val root: Map<String, Any?> by lazy { plain(Json.parseToJsonElement(file.readText())) as Map<String, Any?> }

    /** JSON as Map / List / String / Boolean / Long (whole numbers) / Double / null. */
    fun plain(e: JsonElement): Any? = when (e) {
        is JsonNull -> null
        is JsonObject -> e.mapValues { plain(it.value) }
        is JsonArray -> e.map { plain(it) }
        is JsonPrimitive -> when {
            e.isString -> e.content
            e.booleanOrNull != null -> e.booleanOrNull
            e.content.any { it == '.' || it == 'e' || it == 'E' } -> e.content.toDouble()
            else -> e.content.toLongOrNull() ?: e.content.toDouble()
        }
    }

    @Suppress("UNCHECKED_CAST")
    fun obj(v: Any?): Map<String, Any?> = v as Map<String, Any?>

    @Suppress("UNCHECKED_CAST")
    fun list(v: Any?): List<Any?> = v as List<Any?>

    fun num(v: Any?): Double = (v as Number).toDouble()
    fun numOrNull(v: Any?): Double? = (v as Number?)?.toDouble()

    const val TIME_TOLERANCE = 1e-6
    const val FLOAT_TOLERANCE = 1e-5

    fun near(what: String, want: Double?, have: Double?, tol: Double = TIME_TOLERANCE) {
        if (want == null || have == null) {
            assertEquals(what, want, have)
            return
        }
        if (abs(want - have) > tol) fail("$what: want $want, have $have")
    }

    /** Rebuilds a ritual from the fixture's full state (a checkpoint). */
    fun ritual(s: Map<String, Any?>): WatchRitual = WatchRitual(
        sessionId = s["sessionId"] as String,
        startedAt = num(s["startedAt"]),
        stage = WatchRitualStage.fromRaw(s["stage"] as String)!!,
        stageElapsed = num(s["stageElapsed"]),
        brushedSec = num(s["brushedSec"]),
        fullBrush = s["fullBrush"] as Boolean,
        flossOutcome = WatchStageOutcome.fromRaw(s["floss"] as String)!!,
        rinseOutcome = WatchStageOutcome.fromRaw(s["rinse"] as String)!!,
        includeRinse = s["includeRinse"] as Boolean,
        rinseSec = num(s["rinseSec"]),
        paused = s["paused"] as Boolean,
        completedAt = numOrNull(s["completedAt"]),
        waitingSince = numOrNull(s["waitingSince"]),
        stageEndedAt = numOrNull(s["stageEndedAt"]),
        brushingEndedAt = numOrNull(s["brushingEndedAt"]),
        pausedAt = numOrNull(s["pausedAt"]),
    )

    fun assertRitualState(where: String, want: Map<String, Any?>?, have: WatchRitual?) {
        if (want == null) {
            assertNull("$where: ritual", have)
            return
        }
        if (have == null) fail("$where: want a ritual, have none")
        have!!
        assertEquals("$where sessionId", want["sessionId"], have.sessionId)
        near("$where startedAt", num(want["startedAt"]), have.startedAt)
        assertEquals("$where stage", want["stage"], have.stage.raw)
        near("$where stageElapsed", num(want["stageElapsed"]), have.stageElapsed)
        near("$where brushedSec", num(want["brushedSec"]), have.brushedSec)
        assertEquals("$where fullBrush", want["fullBrush"], have.fullBrush)
        assertEquals("$where floss", want["floss"], have.flossOutcome.raw)
        assertEquals("$where rinse", want["rinse"], have.rinseOutcome.raw)
        assertEquals("$where includeRinse", want["includeRinse"], have.includeRinse)
        near("$where rinseSec", num(want["rinseSec"]), have.rinseSec)
        assertEquals("$where paused", want["paused"], have.paused)
        near("$where completedAt", numOrNull(want["completedAt"]), have.completedAt)
        near("$where waitingSince", numOrNull(want["waitingSince"]), have.waitingSince)
        near("$where stageEndedAt", numOrNull(want["stageEndedAt"]), have.stageEndedAt)
        near("$where brushingEndedAt", numOrNull(want["brushingEndedAt"]), have.brushingEndedAt)
        near("$where pausedAt", numOrNull(want["pausedAt"]), have.pausedAt)
    }

    fun assertPhase(where: String, want: Map<String, Any?>, p: BrushPhaseState) {
        assertEquals("$where phase stage", want["stage"], p.stage.raw)
        assertEquals("$where quadrant", num(want["quadrant"]).toInt(), p.quadrant.ordinal)
        assertEquals("$where surface", num(want["surface"]).toInt(), p.surface.ordinal)
        assertEquals("$where phaseIndex12", num(want["phaseIndex12"]).toInt(), p.phaseIndex12)
        near("$where phaseElapsedSec", num(want["phaseElapsedSec"]), p.phaseElapsedSec)
        near("$where phaseDurationSec", num(want["phaseDurationSec"]), p.phaseDurationSec)
        assertEquals("$where countdownPip", numOrNull(want["countdownPip"])?.toInt(), p.countdownPip)
        near("$where preEcho01", num(want["preEcho01"]), p.preEcho01.toDouble(), FLOAT_TOLERANCE)
        assertEquals("$where upcomingQuadrantIndex", num(want["upcomingQuadrantIndex"]).toInt(), p.upcomingQuadrantIndex)
        assertEquals("$where completedQuadrantsMask", num(want["completedQuadrantsMask"]).toInt(), p.completedQuadrantsMask)
        assertEquals("$where flossIsUpper", want["flossIsUpper"], p.flossIsUpper)
        assertEquals("$where flossContactIndex", num(want["flossContactIndex"]).toInt(), p.flossContactIndex)
        assertEquals("$where flossStepIndex", num(want["flossStepIndex"]).toInt(), p.flossStepIndex)
        assertEquals("$where mouthwashStepIndex", num(want["mouthwashStepIndex"]).toInt(), p.mouthwashStepIndex)
        near("$where mouthwashProgress01", num(want["mouthwashProgress01"]), p.mouthwashProgress01.toDouble(), FLOAT_TOLERANCE)
    }

    /** Two wire dictionaries: the same keys, numbers equal within the time tolerance. */
    fun assertWire(where: String, want: Any?, have: Map<String, Any>?) {
        if (want == null) {
            assertNull("$where: dictionary", have)
            return
        }
        val w = obj(want)
        if (have == null) fail("$where: want $w, have none")
        assertEquals("$where keys", w.keys, have!!.keys)
        for ((k, v) in w) {
            val h = have[k]
            if (v is Number && h is Number) near("$where.$k", v.toDouble(), h.toDouble()) else assertEquals("$where.$k", v, h)
        }
    }
}
