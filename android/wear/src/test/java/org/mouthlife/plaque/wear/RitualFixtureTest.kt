package org.mouthlife.plaque.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture.list
import org.mouthlife.plaque.wear.Fixture.near
import org.mouthlife.plaque.wear.Fixture.num
import org.mouthlife.plaque.wear.Fixture.obj
import org.mouthlife.plaque.wear.ritual.BrushPhaseState
import org.mouthlife.plaque.wear.ritual.PacerStage
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchTimings

/** Replays every ritual script and phase sample Swift wrote (docs/wearos-plan.md §3.5). */
class RitualFixtureTest {
    private fun assertSnapshot(where: String, want: Map<String, Any?>, r: WatchRitual) {
        Fixture.assertRitualState(where, obj(want["state"]), r)
        val d = obj(want["derived"])
        assertEquals("$where awaitingStart", d["awaitingStart"], r.awaitingStart)
        near("$where stageLength", num(d["stageLength"]), r.stageLength)
        near("$where remainingSec", num(d["remainingSec"]), r.remainingSec)
        assertEquals("$where countdownDigit", Fixture.numOrNull(d["countdownDigit"])?.toInt(), r.countdownDigit)
        near("$where timelineSec", num(d["timelineSec"]), r.timelineSec)
        assertEquals("$where endKeepsNothing", d["endKeepsNothing"], r.endKeepsNothing)
        Fixture.assertPhase(where, obj(d["phase"]), r.phase)
        Fixture.assertWire("$where record", d["record"], r.record?.toMap())
    }

    @Test
    fun everyRitualScriptReplaysAsInSwift() {
        val scripts = list(Fixture.root["ritual"])
        assertTrue(scripts.size >= 12)
        var steps = 0
        for (s in scripts.map(::obj)) {
            val name = s["name"] as String
            val init = obj(s["init"])
            var now = num(init["startedAt"])
            val r = WatchRitual.create(init["sessionId"] as String, now, init["includeRinse"] as Boolean, num(init["rinseSec"]))
            for ((i, stepAny) in list(s["steps"]).withIndex()) {
                val step = obj(stepAny)
                val op = step["op"] as String
                val where = "$name, step $i ($op)"
                val expect = obj(step["expect"])
                steps++
                when (op) {
                    "run" -> {
                        val pattern = list(step["pattern"]).map(::num)
                        val cues = mutableListOf<String>()
                        var left = num(step["seconds"])
                        var k = 0
                        while (left > 1e-9) {
                            val dt = minOf(pattern[k % pattern.size], left)
                            now += dt
                            r.advance(dt, now)?.let { cues += it.code }
                            left -= dt
                            k++
                        }
                        assertEquals("$where cues", list(expect["cues"]), cues)
                        near("$where now", num(expect["now"]), now)
                        assertSnapshot(where, obj(expect["ritual"]), r)
                    }
                    "wait" -> {
                        now += num(step["seconds"])
                        near("$where now", num(expect["now"]), now)
                    }
                    "project" -> assertSnapshot(where, obj(expect["ritual"]), r.projected(num(step["seconds"]), now))
                    else -> {
                        val cue = when (op) {
                            "advance" -> {
                                now = num(step["now"])
                                r.advance(num(step["dt"]), now)
                            }
                            "next" -> r.next(now)
                            "skipToFloss" -> r.skipToFloss(now)
                            "start" -> r.start()
                            "skip" -> r.skip(now)
                            "end" -> r.end(now)
                            "pause" -> r.setPaused(true, now)
                            "resume" -> r.setPaused(false, now)
                            "expire" -> r.expireWaitIfStale(now)
                            else -> error("unknown op $op")
                        }
                        if (op != "advance") near("$where now", num(step["now"]), now)
                        assertEquals("$where cue", expect["cue"], cue?.code)
                        assertSnapshot(where, obj(expect["ritual"]), r)
                    }
                }
            }
        }
        assertTrue("replayed $steps steps", steps >= 80)
    }

    @Test
    fun everyPhaseSampleMatchesSwift() {
        val samples = list(Fixture.root["phase"]).map(::obj)
        assertTrue(samples.size >= 40)
        for (s in samples) {
            val t = num(s["elapsedSec"])
            val stage = PacerStage.fromRaw(s["stage"] as String)
            val p = BrushPhaseState.evaluate(t, stage, num(s["mouthwashDurationSec"]))
            Fixture.assertPhase("phase ${stage.raw} at $t", obj(s["expect"]), p)
        }
    }

    @Test
    fun theTimingsAreSwifts() {
        val t = obj(Fixture.root["timings"])
        val kotlin = mapOf(
            "brushSec" to WatchTimings.BRUSH_SEC, "flossSec" to WatchTimings.FLOSS_SEC,
            "rinseSecDefault" to WatchTimings.RINSE_SEC_DEFAULT, "rinseSecMin" to WatchTimings.RINSE_SEC_MIN,
            "fullBrushGraceSec" to WatchTimings.FULL_BRUSH_GRACE_SEC, "stageWaitSec" to WatchTimings.STAGE_WAIT_SEC,
            "minBrushedSec" to WatchTimings.MIN_BRUSHED_SEC, "resumeWindowSec" to WatchTimings.RESUME_WINDOW_SEC,
            "outboxLimit" to WatchTimings.OUTBOX_LIMIT.toDouble(), "outboxMaxAgeSec" to WatchTimings.OUTBOX_MAX_AGE_SEC,
            "maxTickSec" to WatchTimings.MAX_TICK_SEC, "armTimeoutSec" to WatchTimings.ARM_TIMEOUT_SEC,
            "projectMaxSec" to WatchTimings.PROJECT_MAX_SEC, "recordIdMaxLength" to WatchTimings.RECORD_ID_MAX_LENGTH.toDouble(),
            "recordVersion" to WatchTimings.RECORD_VERSION.toDouble(), "ledgerKeep" to WatchTimings.LEDGER_KEEP.toDouble(),
            "backdateLimitSec" to WatchTimings.BACKDATE_LIMIT_SEC,
        )
        assertEquals("every Swift timing has a Kotlin twin", t.keys, kotlin.keys)
        for ((k, v) in kotlin) assertEquals(k, num(t[k]), v, 0.0)
    }
}
