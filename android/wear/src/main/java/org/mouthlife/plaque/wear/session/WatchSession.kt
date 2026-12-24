package org.mouthlife.plaque.wear.session

import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchCue
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchTimings
import org.mouthlife.plaque.wear.ritual.WatchWord
import kotlin.math.max
import kotlin.math.min

// Twin of Swift `WatchSession` (native-apple/Sources/MouthLifeCore/Watch/WatchSession.swift): the
// decisions around the ritual as a pure reducer over (state, event, clock). Second-tap arming,
// End dropping a brush under 20 s, early Floss, the checkpoint and its 30-minute resume window, a
// stale Start card finishing on load, the outbox (newest 50, at most 30 days, no duplicates). The
// runtime layer (W4) carries out the effects in order. Replayed against Swift by
// `SessionFixtureTest`; change both editions together.

/** A control waiting for its confirming second tap. */
enum class WatchArm(val raw: String) { NEXT("next"), FLOSS("floss"), SKIP("skip"), END("end") }

/** A tap on the wrist (WatchKit's names; the runtime maps each to a vibration pattern). */
enum class WatchHaptic(val raw: String) {
    START("start"), NOTIFICATION("notification"), CLICK("click"), DIRECTION_UP("directionUp"),
    DIRECTION_DOWN("directionDown"), SUCCESS("success"), STOP("stop"),
}

/** A spoken word: "Brush" at the start, the quarter numbers, then "Floss", "Rinse", "Done". */
sealed interface WatchSpoken {
    data object Brush : WatchSpoken
    data class Quadrant(val quadrant: BrushQuadrant) : WatchSpoken
    data object Floss : WatchSpoken
    data object Rinse : WatchSpoken
    data object Done : WatchSpoken

    fun text(lang: CoachLanguage): String = when (this) {
        Brush -> WatchCopy.word(WatchWord.BRUSH, lang)
        is Quadrant -> WatchCopy.spokenQuadrantNumber(quadrant, lang)
        Floss -> WatchCopy.spoken("floss", lang)
        Rinse -> WatchCopy.spoken("rinse", lang)
        Done -> WatchCopy.spoken("done", lang)
    }
}

/** What the watch app must do after an event, in order. */
sealed interface WatchSessionEffect {
    /** Show the running ritual at once (and let the music follow it). */
    data object Show : WatchSessionEffect
    /** Show the running ritual without touching the music (a finished brush). */
    data object Reveal : WatchSessionEffect
    data class Haptic(val haptic: WatchHaptic) : WatchSessionEffect
    data class Speak(val word: WatchSpoken) : WatchSessionEffect
    data object StopVoice : WatchSessionEffect
    /** Keep the watch running for the brush and run the clock. */
    data object Run : WatchSessionEffect
    data object StopClock : WatchSessionEffect
    data object EndRuntime : WatchSessionEffect
    data object EndRuntimeSoon : WatchSessionEffect
    data class Checkpoint(val force: Boolean) : WatchSessionEffect
    data object ClearCheckpoint : WatchSessionEffect
    data class SaveOutbox(val clearCheckpoint: Boolean = false) : WatchSessionEffect
    data object SaveSettings : WatchSessionEffect
    data object FlushOutbox : WatchSessionEffect
    /** Disarm the armed control in [WatchTimings.ARM_TIMEOUT_SEC] (`ArmExpired`), replacing any earlier timer. */
    data object ArmTimer : WatchSessionEffect
    data object CancelArmTimer : WatchSessionEffect
    /** A diary line (debug builds only); the fixture leaves these out. */
    data class Note(val line: String) : WatchSessionEffect

    /** The fixture's spelling, or null for a diary note. */
    val code: String?
        get() = when (this) {
            Show -> "show"
            Reveal -> "reveal"
            is Haptic -> "haptic:${haptic.raw}"
            is Speak -> when (val w = word) {
                WatchSpoken.Brush -> "speak:brush"
                is WatchSpoken.Quadrant -> "speak:quadrant:${w.quadrant.ordinal}"
                WatchSpoken.Floss -> "speak:floss"
                WatchSpoken.Rinse -> "speak:rinse"
                WatchSpoken.Done -> "speak:done"
            }
            StopVoice -> "stopVoice"
            Run -> "run"
            StopClock -> "stopClock"
            EndRuntime -> "endRuntime"
            EndRuntimeSoon -> "endRuntimeSoon"
            is Checkpoint -> if (force) "checkpoint:force" else "checkpoint"
            ClearCheckpoint -> "clearCheckpoint"
            is SaveOutbox -> "saveOutbox"
            SaveSettings -> "saveSettings"
            FlushOutbox -> "flushOutbox"
            ArmTimer -> "armTimer"
            CancelArmTimer -> "cancelArmTimer"
            is Note -> null
        }
}

sealed interface WatchSessionEvent {
    data class Start(val sessionId: String) : WatchSessionEvent
    data object Resume : WatchSessionEvent
    data object TogglePause : WatchSessionEvent
    data object TapStart : WatchSessionEvent
    data object TapNext : WatchSessionEvent
    data object TapFloss : WatchSessionEvent
    data object TapSkip : WatchSessionEvent
    data object TapEnd : WatchSessionEvent
    data object OpenControls : WatchSessionEvent
    data object CloseControls : WatchSessionEvent
    data object Close : WatchSessionEvent
    data object ArmExpired : WatchSessionEvent
    /** The app came to the front. */
    data object CameForward : WatchSessionEvent
    /** The app left the front; [runtimeRunning]: whether the wrist-down runtime still runs. */
    data class WentBackground(val runtimeRunning: Boolean) : WatchSessionEvent
    /** The clock: [gap] seconds of monotonic time since the last tick. */
    data class Tick(val gap: Double) : WatchSessionEvent
    data object RuntimeEnded : WatchSessionEvent
    /** Launch: what was saved (each null when missing or unreadable); [savedAt] in seconds since 1970. */
    data class Loaded(
        val settings: WatchPhoneSettings?,
        val outbox: List<WatchBrushRecord>?,
        val checkpoint: WatchRitual?,
        val savedAt: Double?,
    ) : WatchSessionEvent
    data class Companion(val installed: Boolean) : WatchSessionEvent
    data class Settings(val settings: WatchPhoneSettings) : WatchSessionEvent
    data class Ack(val ack: WatchBrushAck) : WatchSessionEvent
}

/**
 * Its state is read-only from outside: every setter is private, the rituals come out as copies
 * (Swift's value semantics), and the outbox is a list of its own that no caller holds.
 */
class WatchSession {
    /** The running ritual (a copy: changing it changes nothing here). */
    var engine: WatchRitual? = null
        get() = field?.copy()
        private set
    var settings = WatchPhoneSettings()
        private set
    /** Whether the MouthLife phone app is on the paired phone. */
    var companionInstalled = false
        private set
    var ack: WatchBrushAck? = null
        private set
    /** A ritual the app was closed in, offered for 30 minutes (a copy, as [engine]). */
    var resumable: WatchRitual? = null
        get() = field?.copy()
        private set
    var outbox: List<WatchBrushRecord> = emptyList()
        private set(value) {
            field = java.util.Collections.unmodifiableList(value.toList())
        }
    var showControls = false
        private set
    var armed: WatchArm? = null
        private set

    companion object {
        /** The tap on the wrist for each cue. */
        fun haptic(cue: WatchCue): WatchHaptic = when (cue) {
            is WatchCue.StageStart, WatchCue.Resume -> WatchHaptic.START
            is WatchCue.AwaitStart -> WatchHaptic.NOTIFICATION
            WatchCue.Surface, WatchCue.RinseStep, is WatchCue.Countdown -> WatchHaptic.CLICK
            WatchCue.Quadrant -> WatchHaptic.DIRECTION_UP
            WatchCue.FlossHalfway -> WatchHaptic.DIRECTION_DOWN
            is WatchCue.Done -> WatchHaptic.SUCCESS
            WatchCue.Pause -> WatchHaptic.STOP
        }

        /** The seconds a tick of [gap] moves the ritual on. */
        fun tickStep(gap: Double): Double = min(WatchTimings.MAX_TICK_SEC, max(0.0, gap))
    }

    // ---- Events

    fun handle(event: WatchSessionEvent, now: Double): List<WatchSessionEffect> = when (event) {
        is WatchSessionEvent.Start -> start(event.sessionId, now)
        WatchSessionEvent.Resume -> resume(now)
        WatchSessionEvent.TogglePause -> togglePause(now)
        WatchSessionEvent.TapStart -> tapStart(now)
        WatchSessionEvent.TapNext -> confirm(WatchArm.NEXT, now) { r, t -> r.next(t) }
        WatchSessionEvent.TapFloss -> confirm(WatchArm.FLOSS, now) { r, t -> r.skipToFloss(t) }
        WatchSessionEvent.TapSkip -> confirm(WatchArm.SKIP, now) { r, t -> r.skip(t) }
        WatchSessionEvent.TapEnd -> tapEnd(now)
        WatchSessionEvent.OpenControls -> {
            expireActiveWait(now) ?: run {
                armed = null
                showControls = true
                emptyList()
            }
        }
        WatchSessionEvent.CloseControls -> {
            expireActiveWait(now) ?: run {
                armed = null
                showControls = false
                emptyList()
            }
        }
        WatchSessionEvent.Close -> {
            engine = null
            ack = null
            showControls = false
            listOf(WatchSessionEffect.Show, WatchSessionEffect.StopVoice)
        }
        WatchSessionEvent.ArmExpired -> {
            armed = null
            emptyList()
        }
        WatchSessionEvent.CameForward -> cameForward(now)
        is WatchSessionEvent.WentBackground -> wentBackground(event.runtimeRunning, now)
        is WatchSessionEvent.Tick -> tick(event.gap, now).second
        WatchSessionEvent.RuntimeEnded -> runtimeEnded(now)
        is WatchSessionEvent.Loaded -> loaded(event.settings, event.outbox, event.checkpoint, event.savedAt, now)
        is WatchSessionEvent.Companion -> {
            companionInstalled = event.installed
            listOf(WatchSessionEffect.FlushOutbox)
        }
        is WatchSessionEvent.Settings -> {
            if (event.settings.revision >= settings.revision) {
                settings = event.settings
                listOf(WatchSessionEffect.SaveSettings)
            } else {
                emptyList()
            }
        }
        is WatchSessionEvent.Ack -> {
            outbox = outbox.filter { it.sessionId != event.ack.sessionId }
            if (engine?.sessionId == event.ack.sessionId) ack = event.ack
            listOf(WatchSessionEffect.SaveOutbox())
        }
    }

    /** One clock tick; also returns the cue it produced, so the app can redraw at once for it. */
    fun tick(gap: Double, now: Double): Pair<WatchCue?, List<WatchSessionEffect>> {
        val r = engine?.copy()
        if (r == null || r.stage == WatchRitualStage.DONE) return null to listOf(WatchSessionEffect.StopClock)
        val before = r.stage
        val cue = r.advance(tickStep(gap), now)
        engine = r
        val fx = mutableListOf<WatchSessionEffect>()
        // a Done, Skip or End armed for the stage that just ended must not land on the next one
        if (r.stage != before && armed != null) {
            armed = null
            fx += WatchSessionEffect.CancelArmTimer
        }
        fx += handleCue(cue, now)
        fx += WatchSessionEffect.Checkpoint(force = false)
        return cue to fx
    }

    private fun start(sessionId: String, now: Double): List<WatchSessionEffect> {
        ack = null
        resumable = null
        engine = WatchRitual.create(sessionId, now, settings.includeRinse, settings.rinseSec)
        val cue = WatchCue.StageStart(WatchRitualStage.BRUSHING)
        return listOf(
            WatchSessionEffect.Note("start"), WatchSessionEffect.ClearCheckpoint, WatchSessionEffect.Show,
            WatchSessionEffect.Haptic(haptic(cue)),
        ) + speech(cue) + WatchSessionEffect.Run
    }

    private fun resume(now: Double): List<WatchSessionEffect> {
        val r = resumable?.copy() ?: return emptyList()
        resumable = null
        if (r.awaitingStart) {
            // a brush kept on a Start card comes back to that card, or is finished and sent if the
            // card has been up too long
            if (r.expireWaitIfStale(now) != null) {
                val record = r.record
                if (record != null) {
                    val fx = keep(record, now)
                    engine = r
                    return fx + WatchSessionEffect.Reveal
                }
            }
            engine = r
            return listOf(WatchSessionEffect.Show)
        }
        r.setPaused(false, now)
        engine = r
        return listOf(
            WatchSessionEffect.Show,
            WatchSessionEffect.Haptic(haptic(WatchCue.StageStart(WatchRitualStage.BRUSHING))),
            WatchSessionEffect.Run,
        )
    }

    /** Expires an active Start-card wait if its wall-clock deadline has passed. */
    fun expireWaitIfStale(now: Double): List<WatchSessionEffect> = expireActiveWait(now) ?: emptyList()

    private fun expireActiveWait(now: Double): List<WatchSessionEffect>? {
        val r = engine?.copy() ?: return null
        val cue = r.expireWaitIfStale(now) ?: return null
        engine = r
        val fx = mutableListOf<WatchSessionEffect>()
        if (armed != null) {
            armed = null
            fx += WatchSessionEffect.CancelArmTimer
        }
        showControls = false
        fx += WatchSessionEffect.Show
        fx += handleCue(cue, now)
        return fx
    }

    private fun togglePause(now: Double): List<WatchSessionEffect> {
        expireActiveWait(now)?.let { return it }
        val r = engine?.copy() ?: return emptyList()
        if (r.awaitingStart) return emptyList()
        // a tap that lands as the ritual ends: nothing left to pause, and nothing to run
        if (r.stage == WatchRitualStage.DONE) {
            showControls = false
            return listOf(WatchSessionEffect.Show)
        }
        val cue = r.setPaused(!r.paused, now)
        engine = r
        val fx = mutableListOf<WatchSessionEffect>(WatchSessionEffect.Show)
        if (cue != null) fx += WatchSessionEffect.Haptic(haptic(cue))
        if (r.paused) {
            fx += listOf(WatchSessionEffect.StopClock, WatchSessionEffect.StopVoice, WatchSessionEffect.EndRuntime, WatchSessionEffect.Checkpoint(true))
        } else {
            fx += WatchSessionEffect.Run
        }
        showControls = false
        return fx
    }

    /** Start on a Start card: one tap. */
    private fun tapStart(now: Double): List<WatchSessionEffect> {
        expireActiveWait(now)?.let { return it }
        val r = engine?.copy() ?: return emptyList()
        val cue = r.start() ?: return emptyList()
        engine = r
        showControls = false
        return listOf(WatchSessionEffect.Show) + handleCue(cue, now) + WatchSessionEffect.Run
    }

    private fun tapEnd(now: Double): List<WatchSessionEffect> {
        expireActiveWait(now)?.let { return it }
        // in the first 20 s of brushing the second tap drops the brush; later End keeps a good try
        if (armed == WatchArm.END && engine?.endKeepsNothing == true) {
            armed = null
            return listOf(WatchSessionEffect.CancelArmTimer) + drop()
        }
        return confirm(WatchArm.END, now) { r, t -> r.end(t) }
    }

    /** Next, Floss, Skip and End ask for a second tap within a few seconds. */
    private fun confirm(what: WatchArm, now: Double, action: (WatchRitual, Double) -> WatchCue?): List<WatchSessionEffect> {
        expireActiveWait(now)?.let { return it }
        if (armed != what) {
            armed = what
            return listOf(WatchSessionEffect.ArmTimer, WatchSessionEffect.Haptic(WatchHaptic.CLICK))
        }
        armed = null
        val fx = mutableListOf<WatchSessionEffect>(WatchSessionEffect.CancelArmTimer)
        val r = engine?.copy() ?: return fx
        val cue = action(r, now)
        engine = r
        showControls = false
        fx += WatchSessionEffect.Show
        fx += handleCue(cue, now)
        if (r.stage != WatchRitualStage.DONE && !r.paused && !r.awaitingStart) fx += WatchSessionEffect.Run
        return fx
    }

    private fun cameForward(now: Double): List<WatchSessionEffect> {
        val fx = mutableListOf<WatchSessionEffect>()
        // a Start card left up too long while the app was away finishes the brush now
        engine?.copy()?.let { r ->
            val cue = r.expireWaitIfStale(now)
            if (cue != null) {
                engine = r
                fx += WatchSessionEffect.Show
                fx += handleCue(cue, now)
            }
        }
        // also one waiting to be resumed after a relaunch: sent, not offered again
        resumable?.copy()?.let { r ->
            if (r.expireWaitIfStale(now) != null) {
                val record = r.record
                if (record != null) {
                    resumable = null
                    fx += keep(record, now)
                }
            }
        }
        fx += WatchSessionEffect.FlushOutbox
        return fx
    }

    /** Without the runtime the clock would stop mid-brush, so pause and keep it. */
    private fun wentBackground(runtimeRunning: Boolean, now: Double): List<WatchSessionEffect> {
        val r = engine?.copy() ?: return emptyList()
        if (runtimeRunning || r.stage == WatchRitualStage.DONE || r.paused || r.awaitingStart) return emptyList()
        r.setPaused(true, now)
        engine = r
        return listOf(
            WatchSessionEffect.Note("background without runtime: pausing"), WatchSessionEffect.Show,
            WatchSessionEffect.StopClock, WatchSessionEffect.StopVoice, WatchSessionEffect.Checkpoint(true),
        )
    }

    /** The runtime ended early: pause and keep the progress so it can be resumed. */
    private fun runtimeEnded(now: Double): List<WatchSessionEffect> {
        val r = engine?.copy() ?: return emptyList()
        if (r.stage == WatchRitualStage.DONE) return emptyList()
        val fx = mutableListOf<WatchSessionEffect>()
        if (!r.paused) {
            r.setPaused(true, now)
            engine = r
            fx += WatchSessionEffect.Show
        }
        return fx + listOf(WatchSessionEffect.StopClock, WatchSessionEffect.StopVoice, WatchSessionEffect.Checkpoint(true))
    }

    private fun loaded(
        s: WatchPhoneSettings?,
        o: List<WatchBrushRecord>?,
        checkpoint: WatchRitual?,
        savedAt: Double?,
        now: Double,
    ): List<WatchSessionEffect> {
        if (s != null) settings = s
        if (o != null) {
            outbox = o
            trimOutbox(now)
        }
        val r = checkpoint?.copy() ?: return emptyList()
        val since = if (savedAt != null) now - savedAt else now - r.startedAt
        val alreadyFinished = outbox.any { it.sessionId == r.sessionId }
        // a brush left on a Start card too long is finished and sent, not dropped
        if (!alreadyFinished && r.expireWaitIfStale(now) != null) {
            val record = r.record
            if (record != null) {
                outbox = outbox + record
                trimOutbox(now)
                return listOf(WatchSessionEffect.SaveOutbox(clearCheckpoint = true))
            }
        }
        if (r.stage != WatchRitualStage.DONE && since < WatchTimings.RESUME_WINDOW_SEC && !alreadyFinished) {
            // paused when the app last saved it (it was stopped then), not now
            r.setPaused(true, savedAt ?: now)
            resumable = r
            return emptyList()
        }
        // too old to resume, but the brushing itself was over: floss or rinse was cut short. It is
        // finished and sent as it stood when last saved, not dropped
        if (!alreadyFinished && (r.stage == WatchRitualStage.FLOSS || r.stage == WatchRitualStage.RINSE)) {
            r.setPaused(true, savedAt ?: r.brushingEndedAt ?: now)
            r.end(now)
            val record = r.record
            if (record != null) {
                outbox = outbox + record
                trimOutbox(now)
                return listOf(WatchSessionEffect.SaveOutbox(clearCheckpoint = true))
            }
        }
        return listOf(WatchSessionEffect.ClearCheckpoint)
    }

    // ---- Shared steps

    private fun handleCue(cue: WatchCue?, now: Double): List<WatchSessionEffect> {
        if (cue == null) return emptyList()
        val fx = mutableListOf<WatchSessionEffect>(WatchSessionEffect.Haptic(haptic(cue)))
        fx += speech(cue)
        when (cue) {
            is WatchCue.StageStart -> fx += WatchSessionEffect.Checkpoint(true)
            is WatchCue.AwaitStart -> fx += listOf(
                WatchSessionEffect.StopClock, WatchSessionEffect.StopVoice,
                WatchSessionEffect.EndRuntimeSoon, WatchSessionEffect.Checkpoint(true),
            )
            is WatchCue.Done -> {
                fx += listOf(WatchSessionEffect.StopClock, WatchSessionEffect.EndRuntimeSoon, WatchSessionEffect.Reveal)
                val record = engine?.record
                if (record != null) fx += keep(record, now) else fx += WatchSessionEffect.ClearCheckpoint
            }
            else -> Unit
        }
        return fx
    }

    /** The word for a change, unless the phone's voice-coach switch is off. */
    private fun speech(cue: WatchCue): List<WatchSessionEffect> {
        val word: WatchSpoken = when {
            cue == WatchCue.StageStart(WatchRitualStage.BRUSHING) -> WatchSpoken.Brush
            cue == WatchCue.Quadrant -> WatchSpoken.Quadrant(engine?.phase?.quadrant ?: return emptyList())
            cue == WatchCue.StageStart(WatchRitualStage.FLOSS) -> WatchSpoken.Floss
            cue == WatchCue.StageStart(WatchRitualStage.RINSE) -> WatchSpoken.Rinse
            cue is WatchCue.Done -> WatchSpoken.Done
            else -> return emptyList()
        }
        if (settings.voiceCoach == false) return emptyList()
        return listOf(WatchSessionEffect.Speak(word))
    }

    /** A brush ended with nothing worth keeping: back to Ready, nothing for the phone, no checkpoint. */
    private fun drop(): List<WatchSessionEffect> {
        engine = null
        ack = null
        showControls = false
        return listOf(
            WatchSessionEffect.Note("end under 20 s: nothing kept"), WatchSessionEffect.StopClock,
            WatchSessionEffect.StopVoice, WatchSessionEffect.EndRuntimeSoon, WatchSessionEffect.ClearCheckpoint,
            WatchSessionEffect.Show, WatchSessionEffect.Haptic(WatchHaptic.STOP),
        )
    }

    /** Saves a finished brush for the phone, then clears the checkpoint and sends it. */
    private fun keep(record: WatchBrushRecord, now: Double): List<WatchSessionEffect> {
        if (outbox.none { it.sessionId == record.sessionId }) {
            outbox = outbox + record
            trimOutbox(now)
            return listOf(WatchSessionEffect.SaveOutbox(clearCheckpoint = true), WatchSessionEffect.FlushOutbox)
        }
        return listOf(WatchSessionEffect.ClearCheckpoint, WatchSessionEffect.FlushOutbox)
    }

    /** Keeps the outbox small: the newest brushes, at most a month old. */
    private fun trimOutbox(now: Double) {
        val cutoff = now - WatchTimings.OUTBOX_MAX_AGE_SEC
        var kept = outbox.filter { !(it.completedAt < cutoff) }
        if (kept.size > WatchTimings.OUTBOX_LIMIT) kept = kept.drop(kept.size - WatchTimings.OUTBOX_LIMIT)
        outbox = kept
    }
}
