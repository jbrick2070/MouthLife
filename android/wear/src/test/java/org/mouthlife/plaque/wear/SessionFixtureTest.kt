package org.mouthlife.plaque.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture.list
import org.mouthlife.plaque.wear.Fixture.near
import org.mouthlife.plaque.wear.Fixture.num
import org.mouthlife.plaque.wear.Fixture.obj
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.session.WatchSession
import org.mouthlife.plaque.wear.session.WatchSessionEffect
import org.mouthlife.plaque.wear.session.WatchSessionEvent

/**
 * Replays every controller script Swift's `WatchSession` wrote: the same effects, in order, the
 * same cues from `tick`, and the same state.
 */
class SessionFixtureTest {
    private fun event(e: Map<String, Any?>): WatchSessionEvent = when (val type = e["type"] as String) {
        "start" -> WatchSessionEvent.Start(e["sessionId"] as String)
        "resume" -> WatchSessionEvent.Resume
        "togglePause" -> WatchSessionEvent.TogglePause
        "tapStart" -> WatchSessionEvent.TapStart
        "tapNext" -> WatchSessionEvent.TapNext
        "tapFloss" -> WatchSessionEvent.TapFloss
        "tapSkip" -> WatchSessionEvent.TapSkip
        "tapEnd" -> WatchSessionEvent.TapEnd
        "openControls" -> WatchSessionEvent.OpenControls
        "closeControls" -> WatchSessionEvent.CloseControls
        "close" -> WatchSessionEvent.Close
        "armExpired" -> WatchSessionEvent.ArmExpired
        "cameForward" -> WatchSessionEvent.CameForward
        "wentBackground" -> WatchSessionEvent.WentBackground(e["runtimeRunning"] as Boolean)
        "tick" -> WatchSessionEvent.Tick(num(e["gap"]))
        "runtimeEnded" -> WatchSessionEvent.RuntimeEnded
        "loaded" -> WatchSessionEvent.Loaded(
            settings = e["settings"]?.let { WatchPhoneSettings.fromMap(obj(it))!! },
            outbox = e["outbox"]?.let { o -> list(o).map { WatchBrushRecord.fromMap(obj(it))!! } },
            checkpoint = e["checkpoint"]?.let { Fixture.ritual(obj(it)) },
            savedAt = Fixture.numOrNull(e["savedAt"]),
        )
        "companion" -> WatchSessionEvent.Companion(e["installed"] as Boolean)
        "settings" -> WatchSessionEvent.Settings(WatchPhoneSettings.fromMap(obj(e["settings"]))!!)
        "ack" -> WatchSessionEvent.Ack(WatchBrushAck.fromMap(obj(e["ack"]))!!)
        else -> error("unknown event $type")
    }

    private fun assertState(where: String, want: Map<String, Any?>, s: WatchSession) {
        Fixture.assertRitualState("$where engine", want["engine"]?.let(::obj), s.engine)
        Fixture.assertRitualState("$where resumable", want["resumable"]?.let(::obj), s.resumable)
        Fixture.assertWire("$where ack", want["ack"], s.ack?.toMap())
        val outbox = list(want["outbox"])
        assertEquals("$where outbox size", outbox.size, s.outbox.size)
        outbox.zip(s.outbox).forEachIndexed { i, (w, h) -> Fixture.assertWire("$where outbox[$i]", w, h.toMap()) }
        assertEquals("$where showControls", want["showControls"], s.showControls)
        assertEquals("$where armed", want["armed"], s.armed?.raw)
        Fixture.assertWire("$where settings", want["settings"], s.settings.toMap())
        assertEquals("$where companionInstalled", want["companionInstalled"], s.companionInstalled)
    }

    @Test
    fun everyControllerScriptReplaysAsInSwift() {
        val scripts = list(Fixture.root["session"]).map(::obj)
        assertTrue(scripts.size >= 14)
        var steps = 0
        var tickedCues = 0
        for (script in scripts) {
            val name = script["name"] as String
            val s = WatchSession()
            var now: Double? = null
            for ((i, stepAny) in list(script["steps"]).withIndex()) {
                val step = obj(stepAny)
                val e = obj(step["event"])
                val type = e["type"] as String
                val where = "$name, step $i ($type)"
                val stepNow = num(step["now"])
                steps++
                val effects: List<WatchSessionEffect>
                when (type) {
                    "wait" -> {
                        now = (now ?: error("$where: wait before any event")) + num(e["seconds"])
                        near("$where now", stepNow, now)
                        continue
                    }
                    "ticks" -> {
                        var t = now ?: error("$where: ticks before any event")
                        val fx = mutableListOf<WatchSessionEffect>()
                        val cues = mutableListOf<String>()
                        var left = num(e["seconds"])
                        val stepSec = num(e["step"])
                        while (left > 1e-9) {
                            val dt = minOf(stepSec, left)
                            t += dt
                            val (cue, tickFx) = s.tick(dt, t)
                            cue?.let { cues += it.code }
                            fx += tickFx.filter { it != WatchSessionEffect.Checkpoint(false) }
                            left -= dt
                        }
                        near("$where now", stepNow, t)
                        now = t
                        effects = fx
                        assertEquals("$where cues", list(obj(step["expect"])["cues"]), cues)
                        tickedCues += cues.size
                    }
                    "tick" -> {
                        now = stepNow
                        val (cue, tickFx) = s.tick(num(e["gap"]), stepNow)
                        effects = tickFx
                        assertEquals("$where cue", obj(step["expect"])["cue"], cue?.code)
                    }
                    else -> {
                        now = stepNow
                        effects = s.handle(event(e), stepNow)
                    }
                }
                val expect = obj(step["expect"])
                val effectCodes = effects.flatMap { effect ->
                    // Wear performs this success-path pair in one writer operation.
                    if (effect is WatchSessionEffect.SaveOutbox && effect.clearCheckpoint) {
                        listOf("saveOutbox", "clearCheckpoint")
                    } else {
                        listOfNotNull(effect.code)
                    }
                }
                assertEquals("$where effects", list(expect["effects"]), effectCodes)
                assertState(where, obj(expect["state"]), s)
            }
        }
        assertTrue("replayed $steps steps", steps > 80)
        assertTrue("checked $tickedCues cues from tick", tickedCues > 10)
    }
}
