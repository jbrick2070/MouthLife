package org.mouthlife.plaque.wear.ui

import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage

/** Rituals at the moments the faces are checked at, built only through the ritual's own methods. */
object Rituals {
    const val T0 = 1_800_000_000.0
    const val ID = "6F9619FF-8B86-D011-B42D-00C04FC964FF"

    /** Moves the ritual on in whole-second ticks, as the runtime's clock does. */
    fun WatchRitual.run(seconds: Double, now: Double = T0): WatchRitual {
        var left = seconds
        var t = now
        while (left > 1e-9) {
            val step = minOf(1.0, left)
            t += step
            advance(step, t)
            left -= step
        }
        return this
    }

    fun brushing(at: Double, includeRinse: Boolean = true): WatchRitual =
        WatchRitual.create(ID, T0, includeRinse).run(at)

    /** The floss Start card: brushing ran its full 2:00 and floss waits for a tap. */
    fun flossCard(includeRinse: Boolean = true): WatchRitual = brushing(120.0, includeRinse).also {
        check(it.stage == WatchRitualStage.FLOSS && it.awaitingStart)
    }

    fun flossing(at: Double, includeRinse: Boolean = true): WatchRitual =
        flossCard(includeRinse).also { it.start() }.run(at)

    fun rinseCard(): WatchRitual = flossing(45.0).also {
        check(it.stage == WatchRitualStage.RINSE && it.awaitingStart)
    }

    fun rinsing(at: Double): WatchRitual = rinseCard().also { it.start() }.run(at)

    fun paused(at: Double): WatchRitual = brushing(at).also { it.setPaused(true, T0 + at) }

    /** Done after the whole ritual (rinse timed, so "All clean!"). */
    fun doneFull(): WatchRitual = rinsing(60.0).also { check(it.stage == WatchRitualStage.DONE) }

    /** Done after brushing alone (floss and rinse skipped). */
    fun doneBrushOnly(): WatchRitual = flossCard().also { it.end(T0 + 200) }

    /** Ended early: a "Good try!". */
    fun doneEarly(): WatchRitual = brushing(40.0).also { it.end(T0 + 41) }

    val fullAck = WatchBrushAck(ID, ionsAwarded = 100, stampAwarded = true, fullReward = true)
    val ionsAck = WatchBrushAck(ID, ionsAwarded = 50, stampAwarded = false, fullReward = false)
    val checkAck = WatchBrushAck(ID, ionsAwarded = 0, stampAwarded = false, fullReward = true)
}
