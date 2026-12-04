package org.mouthlife.plaque.wear.ritual

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

// Twin of Swift `WatchRitual` (native-apple/Sources/MouthLifeCore/Watch/WatchRitual.swift), line
// for line: brush 2:00, floss 0:45, then the rinse when the phone has it on; floss and rinse each
// wait on a Start card. Times are seconds since 1970 as doubles (the wire format); durations are
// seconds. Pure Kotlin: no Android imports, no clock of its own. Replayed against Swift by
// `RitualFixtureTest` from tests/fixtures/watchRitual.json; change both editions together.

enum class WatchRitualStage(val raw: String) {
    BRUSHING("brushing"), FLOSS("floss"), RINSE("rinse"), DONE("done");

    /** The phone's stage for the same moment (the shared timeline and copy use it). */
    val pacerStage: PacerStage
        get() = when (this) {
            BRUSHING -> PacerStage.BRUSHING
            FLOSS -> PacerStage.FLOSS_BONUS
            RINSE, DONE -> PacerStage.MOUTHWASH_BONUS
        }

    companion object {
        fun fromRaw(raw: String?): WatchRitualStage? = entries.firstOrNull { it.raw == raw }
    }
}

/** How a stage ended: its full time, a "Done" tap, a "Skip" tap, never offered, or not yet. */
enum class WatchStageOutcome(val raw: String) {
    TIMED("timed"), MARKED_DONE("markedDone"), SKIPPED("skipped"), NOT_OFFERED("notOffered"), PENDING("pending");

    /** Floss and rinse earn their bonus when finished, by time or by "Done" (as on the phone). */
    val earnsBonus: Boolean get() = this == TIMED || this == MARKED_DONE

    companion object {
        fun fromRaw(raw: String?): WatchStageOutcome? = entries.firstOrNull { it.raw == raw }
    }
}

/** What the wrist should feel (and the screen may mark) right now. */
sealed interface WatchCue {
    /** A stage ended and the next one (floss or rinse) waits for its Start tap. */
    data class AwaitStart(val stage: WatchRitualStage) : WatchCue
    data class StageStart(val stage: WatchRitualStage) : WatchCue
    data object Surface : WatchCue
    data object Quadrant : WatchCue
    data class Countdown(val n: Int) : WatchCue
    data object FlossHalfway : WatchCue
    data object RinseStep : WatchCue
    data class Done(val fullBrush: Boolean) : WatchCue
    data object Pause : WatchCue
    data object Resume : WatchCue

    /** The fixture's spelling, e.g. "awaitStart:floss", "countdown:3", "done:full". */
    val code: String
        get() = when (this) {
            is AwaitStart -> "awaitStart:${stage.raw}"
            is StageStart -> "stageStart:${stage.raw}"
            Surface -> "surface"
            Quadrant -> "quadrant"
            is Countdown -> "countdown:$n"
            FlossHalfway -> "flossHalfway"
            RinseStep -> "rinseStep"
            is Done -> if (fullBrush) "done:full" else "done:partial"
            Pause -> "pause"
            Resume -> "resume"
        }
}

/**
 * The ritual's state, a value as in Swift: changed only through its own methods (Swift's
 * `mutating` functions), never field by field from outside. Take a [copy] where Swift would copy
 * the value; `WatchSession` hands out copies only.
 */
class WatchRitual(
    sessionId: String,
    startedAt: Double,
    stage: WatchRitualStage,
    stageElapsed: Double,
    brushedSec: Double,
    fullBrush: Boolean,
    flossOutcome: WatchStageOutcome,
    rinseOutcome: WatchStageOutcome,
    includeRinse: Boolean,
    rinseSec: Double,
    paused: Boolean,
    completedAt: Double?,
    waitingSince: Double?,
    stageEndedAt: Double?,
    brushingEndedAt: Double?,
    pausedAt: Double?,
) {
    val sessionId: String = sessionId
    val startedAt: Double = startedAt
    var stage: WatchRitualStage = stage
        private set
    /** Seconds into the current stage. */
    var stageElapsed: Double = stageElapsed
        private set
    /** Seconds actually spent brushing (never more than 2:00; jumps add nothing). */
    var brushedSec: Double = brushedSec
        private set
    var fullBrush: Boolean = fullBrush
        private set
    var flossOutcome: WatchStageOutcome = flossOutcome
        private set
    var rinseOutcome: WatchStageOutcome = rinseOutcome
        private set
    /** The phone's rinse setting, fixed for this ritual when it starts. */
    val includeRinse: Boolean = includeRinse
    val rinseSec: Double = rinseSec
    var paused: Boolean = paused
        private set
    var completedAt: Double? = completedAt
        private set
    /** Set while floss or rinse waits for its Start tap: when that wait began. */
    var waitingSince: Double? = waitingSince
        private set
    /** When the last stage that ran ended: a ritual finished from a Start card ended then. */
    var stageEndedAt: Double? = stageEndedAt
        private set
    /** When the brushing itself ended (2:00 ran out, "Floss" tapped twice, or End). */
    var brushingEndedAt: Double? = brushingEndedAt
        private set
    /** When the ritual was paused, while it is. (Swift saves it as `brushPausedAt`.) */
    var pausedAt: Double? = pausedAt
        private set

    /** An independent copy (Swift's value copy). */
    fun copy(): WatchRitual = WatchRitual(
        sessionId = sessionId,
        startedAt = startedAt,
        stage = stage,
        stageElapsed = stageElapsed,
        brushedSec = brushedSec,
        fullBrush = fullBrush,
        flossOutcome = flossOutcome,
        rinseOutcome = rinseOutcome,
        includeRinse = includeRinse,
        rinseSec = rinseSec,
        paused = paused,
        completedAt = completedAt,
        waitingSince = waitingSince,
        stageEndedAt = stageEndedAt,
        brushingEndedAt = brushingEndedAt,
        pausedAt = pausedAt,
    )

    private fun values(): List<Any?> = listOf(
        sessionId,
        startedAt,
        stage,
        stageElapsed,
        brushedSec,
        fullBrush,
        flossOutcome,
        rinseOutcome,
        includeRinse,
        rinseSec,
        paused,
        completedAt,
        waitingSince,
        stageEndedAt,
        brushingEndedAt,
        pausedAt,
    )

    override fun equals(other: Any?): Boolean = other is WatchRitual && values() == other.values()

    override fun hashCode(): Int = values().hashCode()

    override fun toString(): String = "WatchRitual(" + values().joinToString() + ")"

    companion object {
        const val BRUSH_SEC = WatchTimings.BRUSH_SEC
        const val FLOSS_SEC = WatchTimings.FLOSS_SEC

        fun create(
            sessionId: String,
            startedAt: Double,
            includeRinse: Boolean,
            rinseSec: Double = WatchTimings.RINSE_SEC_DEFAULT,
        ) = WatchRitual(
            sessionId = sessionId,
            startedAt = startedAt,
            stage = WatchRitualStage.BRUSHING,
            stageElapsed = 0.0,
            brushedSec = 0.0,
            fullBrush = false,
            flossOutcome = WatchStageOutcome.PENDING,
            rinseOutcome = if (includeRinse) WatchStageOutcome.PENDING else WatchStageOutcome.NOT_OFFERED,
            includeRinse = includeRinse,
            rinseSec = max(WatchTimings.RINSE_SEC_MIN, rinseSec),
            paused = false,
            completedAt = null,
            waitingSince = null,
            stageEndedAt = null,
            brushingEndedAt = null,
            pausedAt = null,
        )
    }

    private val pausedStageEnd: Double? get() = if (paused) pausedAt else null

    /** Whether floss or rinse is waiting for its Start tap (nothing runs meanwhile). */
    val awaitingStart: Boolean get() = waitingSince != null

    /** How long the current stage lasts. */
    val stageLength: Double
        get() = when (stage) {
            WatchRitualStage.BRUSHING -> BRUSH_SEC
            WatchRitualStage.FLOSS -> FLOSS_SEC
            WatchRitualStage.RINSE -> rinseSec
            WatchRitualStage.DONE -> 0.0
        }

    val remainingSec: Double get() = max(0.0, stageLength - stageElapsed)

    /** The big 3-2-1: only before the moves the wrist taps 3-2-1 for, never while paused. */
    val countdownDigit: Int?
        get() {
            if (paused || awaitingStart) return null
            val next = when (stage) {
                WatchRitualStage.BRUSHING -> {
                    val quarter = BRUSH_SEC / 4
                    min(BRUSH_SEC, (floor(stageElapsed / quarter) + 1) * quarter)
                }
                WatchRitualStage.FLOSS -> if (stageElapsed < FLOSS_SEC / 2) FLOSS_SEC / 2 else FLOSS_SEC
                WatchRitualStage.RINSE -> rinseSec
                WatchRitualStage.DONE -> return null
            }
            val left = next - stageElapsed
            if (!(left <= 3 && left > 0.05)) return null
            return max(1, min(3, ceil(left).toInt()))
        }

    /** Position on the shared timeline (what [BrushPhaseState.evaluate] expects). */
    val timelineSec: Double
        get() = when (stage) {
            WatchRitualStage.BRUSHING -> stageElapsed
            WatchRitualStage.FLOSS -> BRUSH_SEC + stageElapsed
            WatchRitualStage.RINSE, WatchRitualStage.DONE -> BRUSH_SEC + FLOSS_SEC + stageElapsed
        }

    val phase: BrushPhaseState
        get() = BrushPhaseState.evaluate(timelineSec, stage.pacerStage, rinseSec)

    // ---- Time

    /**
     * Where this ritual will be [seconds] from now if nothing else happens (paused stays put; at
     * most 90 s ahead). Each drawn frame shows its own moment (AGENTS invariant 8). [now] dates a
     * stage end crossed by the projection (Swift uses the wall clock there).
     */
    fun projected(seconds: Double, now: Double): WatchRitual {
        if (!(seconds > 0 && seconds.isFinite())) return copy()
        val c = copy()
        c.advance(min(seconds, WatchTimings.PROJECT_MAX_SEC), now)
        return c
    }

    /** Moves the ritual on by [dt] seconds of real time and returns at most one cue: the newest. */
    fun advance(dt: Double, now: Double): WatchCue? {
        if (stage == WatchRitualStage.DONE || paused || !dt.isFinite() || !(dt > 0)) return null
        val since = waitingSince
        if (since != null) {
            // a Start card left up too long finishes the brush (on the wall clock)
            return if (now - since >= WatchTimings.STAGE_WAIT_SEC) end(now) else null
        }
        var remaining = dt
        var last: WatchCue? = null
        // a tick can cross a stage end; the next stage then waits for its Start (bounded loop)
        for (i in 0 until 4) {
            if (!(remaining > 0 && stage != WatchRitualStage.DONE && !awaitingStart)) continue
            val before = stageElapsed
            val step = min(remaining, stageLength - stageElapsed)
            stageElapsed += step
            remaining -= step
            if (stage == WatchRitualStage.BRUSHING) brushedSec = min(BRUSH_SEC, brushedSec + step)
            crossing(before, stageElapsed)?.let { last = it }
            if (stageElapsed >= stageLength - 1e-9) {
                // the stage ended part-way through this tick
                last = finishStage(WatchStageOutcome.TIMED, now - remaining)
            }
        }
        return last
    }

    /** Re-checks a Start card against the wall clock: one left up too long finishes the brush. */
    fun expireWaitIfStale(now: Double): WatchCue? {
        val since = waitingSince ?: return null
        if (stage == WatchRitualStage.DONE || now - since < WatchTimings.STAGE_WAIT_SEC) return null
        return end(now)
    }

    /** The cue for a move within the current stage from [a] to [b] seconds (the newest crossed). */
    private fun crossing(a: Double, b: Double): WatchCue? {
        var cue: WatchCue? = null
        fun crossed(x: Double) = a < x && b >= x
        when (stage) {
            WatchRitualStage.BRUSHING -> {
                for (k in 1..11) {
                    if (crossed(k * 10.0)) cue = if (k % 3 == 0) WatchCue.Quadrant else WatchCue.Surface
                }
                for (boundary in doubleArrayOf(30.0, 60.0, 90.0, 120.0)) {
                    for (n in intArrayOf(3, 2, 1)) if (crossed(boundary - n)) cue = WatchCue.Countdown(n)
                }
                // a quadrant or surface change outranks a countdown crossed in the same tick
                for (k in 1..11) {
                    if (crossed(k * 10.0)) cue = if (k % 3 == 0) WatchCue.Quadrant else WatchCue.Surface
                }
            }
            WatchRitualStage.FLOSS -> {
                val half = FLOSS_SEC / 2
                for (boundary in doubleArrayOf(half, FLOSS_SEC)) {
                    for (n in intArrayOf(3, 2, 1)) if (crossed(boundary - n)) cue = WatchCue.Countdown(n)
                }
                if (crossed(half)) cue = WatchCue.FlossHalfway
            }
            WatchRitualStage.RINSE -> {
                for (n in intArrayOf(3, 2, 1)) if (crossed(rinseSec - n)) cue = WatchCue.Countdown(n)
                for (k in 1..2) if (crossed(rinseSec * k / 3)) cue = WatchCue.RinseStep
            }
            WatchRitualStage.DONE -> Unit
        }
        return cue
    }

    // ---- Taps

    /** "Done": floss or rinse marked done. Brushing is never "Done" tapped ahead. */
    fun next(now: Double): WatchCue? {
        if (!(stage == WatchRitualStage.FLOSS || stage == WatchRitualStage.RINSE) || awaitingStart) return null
        return finishStage(WatchStageOutcome.MARKED_DONE, now)
    }

    /** "Floss" under "⋯" while brushing (tapped twice): brushing ends now and floss starts at once. */
    fun skipToFloss(now: Double): WatchCue? {
        if (stage != WatchRitualStage.BRUSHING) return null
        latchBrush(now)
        stageEndedAt = now
        stage = WatchRitualStage.FLOSS
        stageElapsed = 0.0
        paused = false
        waitingSince = null
        return WatchCue.StageStart(WatchRitualStage.FLOSS)
    }

    /** "Start" on a Start card: floss or rinse begins now, from 0. */
    fun start(): WatchCue? {
        if (!awaitingStart || !(stage == WatchRitualStage.FLOSS || stage == WatchRitualStage.RINSE)) return null
        waitingSince = null
        stageElapsed = 0.0
        paused = false
        return WatchCue.StageStart(stage)
    }

    /** "Skip": floss or rinse left out (no bonus). Brushing can only be ended, not skipped. */
    fun skip(now: Double): WatchCue? {
        if (!(stage == WatchRitualStage.FLOSS || stage == WatchRitualStage.RINSE)) return null
        return finishStage(WatchStageOutcome.SKIPPED, now)
    }

    /** Whether "End" now would keep nothing: brushing under 20 s. The watch then drops the ritual. */
    val endKeepsNothing: Boolean
        get() = stage == WatchRitualStage.BRUSHING && !(brushedSec.isFinite() && brushedSec >= WatchTimings.MIN_BRUSHED_SEC)

    /** "End": stop here; whatever is finished counts, the rest is skipped. */
    fun end(now: Double): WatchCue? {
        if (stage == WatchRitualStage.DONE) return null
        if (stage == WatchRitualStage.BRUSHING) latchBrush(now)
        if (flossOutcome == WatchStageOutcome.PENDING) flossOutcome = WatchStageOutcome.SKIPPED
        if (rinseOutcome == WatchStageOutcome.PENDING) rinseOutcome = WatchStageOutcome.SKIPPED
        return complete(now)
    }

    fun setPaused(on: Boolean, now: Double): WatchCue? {
        // nothing runs on a Start card, so there is nothing to pause
        if (stage == WatchRitualStage.DONE || paused == on || awaitingStart) return null
        paused = on
        pausedAt = if (on) now else null
        return if (on) WatchCue.Pause else WatchCue.Resume
    }

    private fun latchBrush(now: Double) {
        fullBrush = brushedSec >= BRUSH_SEC - WatchTimings.FULL_BRUSH_GRACE_SEC
        // paused mid-brush: the brushing ended at the pause
        if (brushingEndedAt == null) brushingEndedAt = pausedStageEnd ?: now
    }

    private fun finishStage(how: WatchStageOutcome, now: Double): WatchCue? = when (stage) {
        WatchRitualStage.BRUSHING -> {
            latchBrush(now)
            awaitStart(WatchRitualStage.FLOSS, now)
        }
        WatchRitualStage.FLOSS -> {
            flossOutcome = how
            if (includeRinse) awaitStart(WatchRitualStage.RINSE, now) else complete(now)
        }
        WatchRitualStage.RINSE -> {
            rinseOutcome = how
            complete(now)
        }
        WatchRitualStage.DONE -> null
    }

    /** The next stage's Start card; the stage that just ended is remembered. */
    private fun awaitStart(next: WatchRitualStage, now: Double): WatchCue {
        if (!awaitingStart) stageEndedAt = pausedStageEnd ?: now
        stage = next
        stageElapsed = 0.0
        paused = false
        waitingSince = now
        return WatchCue.AwaitStart(next)
    }

    private fun complete(now: Double): WatchCue {
        // finished from a Start card: when the last stage stopped; ended from a pause: at the pause
        val endedAt = when {
            awaitingStart -> stageEndedAt ?: now
            stage == WatchRitualStage.BRUSHING -> brushingEndedAt ?: now
            else -> pausedStageEnd ?: now
        }
        stage = WatchRitualStage.DONE
        stageElapsed = 0.0
        paused = false
        waitingSince = null
        completedAt = endedAt
        return WatchCue.Done(fullBrush)
    }

    /** The finished ritual as the record the phone turns into a reward (null until done). */
    val record: WatchBrushRecord?
        get() {
            val at = completedAt
            if (stage != WatchRitualStage.DONE || at == null) return null
            return WatchBrushRecord(
                sessionId = sessionId,
                brushedSec = brushedSec,
                floss = flossOutcome,
                rinse = rinseOutcome,
                rinseOffered = includeRinse,
                completedAt = at,
                brushingEndedAt = brushingEndedAt,
            )
        }
}
