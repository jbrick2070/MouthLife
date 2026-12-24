package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.link.LinkTarget
import org.mouthlife.plaque.wear.link.PhoneReach
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchSessionId
import org.mouthlife.plaque.wear.ritual.WatchTimings
import org.mouthlife.plaque.wear.ritual.WatchWord
import org.mouthlife.plaque.wear.session.WatchArm
import org.mouthlife.plaque.wear.session.WatchSession
import org.mouthlife.plaque.wear.session.WatchSessionEffect
import org.mouthlife.plaque.wear.session.WatchSessionEvent
import org.mouthlife.plaque.wear.ui.FaceAction
import org.mouthlife.plaque.wear.ui.WatchFaceState
import java.util.Locale
import kotlin.math.max

/** When the screen is held fully on (Q8): only while a stage is running. */
object RunningScreen {
    fun keepOn(ritual: WatchRitual?): Boolean =
        ritual != null && ritual.stage != WatchRitualStage.DONE && !ritual.paused && !ritual.awaitingStart

    /** The Ongoing Activity for a ritual under way (WO-V4), or null: none before Start or after Done. */
    fun ongoing(ritual: WatchRitual?, lang: CoachLanguage): OngoingStatus? {
        if (ritual == null) return null
        val word = when (ritual.stage) {
            WatchRitualStage.BRUSHING -> WatchWord.BRUSH
            WatchRitualStage.FLOSS -> WatchWord.FLOSS
            WatchRitualStage.RINSE -> WatchWord.RINSE
            WatchRitualStage.DONE -> return null
        }
        return OngoingStatus(ritual.stage, ritual.paused, ritual.awaitingStart, WatchCopy.word(word, lang))
    }
}

/**
 * Runs the brush-along on the watch (docs/wearos-plan.md §3.2, slice W4), twin of the Apple Watch's
 * `WatchController.swift`: the clock that ticks the W1 session ten times a second on monotonic time,
 * and every effect the session asks for, carried out in order (the taps, the voice, the songs, the
 * checkpoint and outbox files, the wrist-down keep-alive, the arming timer). Around that, what Wear OS
 * adds: the screen held fully on while a stage runs (Q8), the Ongoing Activity while a ritual is
 * under way, and the last result kept for Ready.
 *
 * Plain Kotlin on the main thread: every Android piece is behind [RuntimePorts], so the whole
 * runtime runs on the desk. Floss and rinse start only on a tap on their Start card; nothing here
 * starts a stage by itself. The phone's answers, settings and reach arrive through [LinkTarget]
 * (the Data Layer link, W5).
 */
class WatchRuntime(
    private val ports: RuntimePorts,
    private val newSessionId: () -> String = WatchSessionId::new,
) : LinkTarget {
    private val session = WatchSession()
    private val clock get() = ports.clock

    /** The running ritual as the session holds it (a copy). */
    val engine: WatchRitual? get() = session.engine

    /** The ritual as last shown: updated once a second and at every change, as on the Apple Watch. */
    var shown: WatchRitual? = null
        private set
    /** When [shown] was taken, in uptime seconds, so a frame can look ahead from it ([ritualAt]). */
    private var shownAt = 0.0

    val armed: WatchArm? get() = session.armed

    var lastResult: LastResult? = null
        private set

    /** The finished brushes not yet answered, as the session holds them (the link puts each one). */
    override val outbox: List<WatchBrushRecord> get() = session.outbox

    private var completeOutbox: Boolean

    override fun keepUnanswered(id: String, completedAt: Double?): Boolean {
        if (completeOutbox || lastResult?.ack?.sessionId == id) return false
        // Apply the same age limit as WatchSession, never inferring an expiry from a damaged item.
        return completedAt == null || completedAt >= clock.wallSec() - WatchTimings.OUTBOX_MAX_AGE_SEC
    }

    override fun outboxVerified() {
        completeOutbox = true
    }

    /** A phone is in reach without MouthLife on it (§3.1): Ready asks for the phone app. */
    private var phoneWithoutApp = false

    private var ticker: Cancellable? = null
    private var lastTick: Double? = null
    private var lastCheckpoint = 0.0
    private var armTask: Cancellable? = null
    private var endRuntimeTask: Cancellable? = null
    private data class WaitKey(val sessionId: String, val stage: WatchRitualStage, val waitingSince: Double)
    private var waitExpiryTask: Cancellable? = null
    private var waitExpiryKey: WaitKey? = null
    /** The keep-alive has been asked for and not let go. */
    private var keepAliveHeld = false
    /** The stage the keep-alive was asked for (each running stage is held on its own, W0b). */
    private var heldStage: WatchRitualStage? = null
    private var screenOn: Boolean? = null
    private var ongoing: OngoingStatus? = null
    /** False until the Ongoing Activity has been set once (a killed process can leave one behind). */
    private var ongoingKnown = false
    private val listeners = mutableListOf<() -> Unit>()

    /** Whether the ritual clock is ticking. */
    val clockRunning: Boolean get() = ticker != null

    /** The phone's settings as last received (defaults until the phone has sent any). */
    val settings: WatchPhoneSettings get() = session.settings

    val language: CoachLanguage
        get() = session.settings.language ?: CoachLanguage.detectSystemDefault(ports.watchLanguages())

    init {
        val stored = ports.store.load()
        lastResult = stored.lastResult
        completeOutbox = stored.outboxState == OutboxState.COMPLETE
        dispatch(WatchSessionEvent.Loaded(stored.settings, stored.outbox, stored.checkpoint, stored.savedAt))
        // The last result can have reached disk before the matching outbox retirement did.
        stored.lastResult?.ack?.let { ack ->
            if (outbox.any { it.sessionId == ack.sessionId }) received(ack)
        }
    }

    /** Called after every change the faces should show. */
    fun addListener(listener: () -> Unit) {
        listeners += listener
    }

    fun removeListener(listener: () -> Unit) {
        listeners -= listener
    }

    // ---- What the wearer and the system do

    /** A tap on a face. Start names the ritual with [newSessionId] (Apple's upper-case UUID form). */
    fun handle(action: FaceAction) = dispatch(action.event(newSessionId))

    /** The app came to the front: a Start card left up too long finishes; the outbox goes again. */
    fun cameForward() {
        inFront = true
        dispatch(WatchSessionEvent.CameForward)
    }

    /** The app left the front: without wrist-down running the brush is paused and kept. */
    fun wentBackground() {
        inFront = false
        dispatch(WatchSessionEvent.WentBackground(runtimeRunning = keepAliveHeld && ports.keepAlive.running))
    }

    /**
     * The app's face is in front. TalkBack reads the face's announcement only then; with the
     * wrist down (the brush running on in the background) the coach says every word itself.
     */
    private var inFront = true

    override fun received(settings: WatchPhoneSettings) = dispatch(WatchSessionEvent.Settings(settings))

    /**
     * The phone's answer: saved as the last result first (if it should replace it), then the
     * session retires the outbox record, so the answer is never lost between the two (state table
     * steps 7 and 8). An answer for a brush the watch no longer holds (seen again, or corrected
     * after its record went) touches only the last result.
     */
    override fun received(ack: WatchBrushAck) {
        val inOutbox = session.outbox.any { it.sessionId == ack.sessionId }
        val running = session.engine?.takeIf { it.sessionId == ack.sessionId }
        val brushAt = session.outbox.firstOrNull { it.sessionId == ack.sessionId }?.completedAt ?: running?.completedAt
        val next = LastResult.apply(lastResult, ack, brushAt)
        if (next != lastResult) {
            lastResult = next
            ports.store.saveLastResult(next)
        }
        if (inOutbox || running != null) {
            dispatch(WatchSessionEvent.Ack(ack))
        } else {
            afterChange()
        }
    }

    fun companion(installed: Boolean) = dispatch(WatchSessionEvent.Companion(installed))

    /** Which of the three phone cases holds (§3.1); the outbox goes again whenever it changes. */
    override fun reach(reach: PhoneReach) {
        phoneWithoutApp = reach == PhoneReach.NO_APP
        companion(reach == PhoneReach.APP)
    }

    // ---- What the faces read

    /**
     * The ritual as it is at [frameUptime] (a frame drawn a little after the last tick). Only while
     * the clock really runs: if its ticks have stalled for 3 s, the frame shows what is known, not a
     * guess that would snap back (Swift `ritual(at:)`).
     */
    fun ritualAt(frameUptime: Double): WatchRitual? {
        val r = shown ?: return null
        val last = lastTick
        if (ticker == null || last == null || frameUptime - last >= 3) return r
        return r.projected(frameUptime - shownAt, clock.wallSec())
    }

    /** What a face shows; with [frameUptime] the ritual is drawn at that frame's own moment. */
    fun faceState(dimmed: Boolean = false, reduceMotion: Boolean = false, frameUptime: Double? = null): WatchFaceState {
        val base = WatchFaceState.from(
            session,
            ports.watchLanguages(),
            phoneInReachWithoutApp = phoneWithoutApp,
            lastResult = lastResult?.ack,
            dimmed = dimmed,
            reduceMotion = reduceMotion,
        )
        return base.copy(ritual = if (frameUptime != null) ritualAt(frameUptime) else shown)
    }

    // ---- Carrying out the session's effects

    private fun dispatch(event: WatchSessionEvent) {
        val fx = session.handle(event, clock.wallSec())
        perform(fx)
        afterChange()
    }

    private fun perform(effects: List<WatchSessionEffect>) {
        for (effect in effects) {
            when (effect) {
                WatchSessionEffect.Show -> {
                    show(session.engine)
                    ports.music.follow(session.engine)
                }
                WatchSessionEffect.Reveal -> show(session.engine)
                is WatchSessionEffect.Haptic -> ports.haptics.play(effect.haptic)
                is WatchSessionEffect.Speak -> {
                    // the song dips either way: for the coach's word, or for TalkBack's
                    ports.music.duck()
                    val lang = language
                    val text = effect.word.text(lang)
                    if (CoachOverScreenReader.speaks(effect.word, ports.screenReader() && inFront)) {
                        ports.voice.say(text, lang)
                    } else {
                        ports.diary.note("voice ${lang.code}: \"$text\" left to the screen reader")
                    }
                }
                WatchSessionEffect.StopVoice -> ports.voice.stop()
                WatchSessionEffect.Run -> run()
                WatchSessionEffect.StopClock -> stopClock()
                WatchSessionEffect.EndRuntime -> endRuntime()
                WatchSessionEffect.EndRuntimeSoon -> endRuntimeSoon()
                is WatchSessionEffect.Checkpoint -> checkpoint(effect.force)
                WatchSessionEffect.ClearCheckpoint -> ports.store.clearCheckpoint()
                is WatchSessionEffect.SaveOutbox -> ports.store.saveOutbox(session.outbox, effect.clearCheckpoint, completeOutbox)
                WatchSessionEffect.SaveSettings -> ports.store.saveSettings(session.settings)
                WatchSessionEffect.FlushOutbox -> ports.phone.flush(session.outbox)
                WatchSessionEffect.ArmTimer -> {
                    armTask?.cancel()
                    armTask = ports.scheduler.after(WatchTimings.ARM_TIMEOUT_SEC) {
                        armTask = null
                        dispatch(WatchSessionEvent.ArmExpired)
                    }
                }
                WatchSessionEffect.CancelArmTimer -> {
                    armTask?.cancel()
                    armTask = null
                }
                is WatchSessionEffect.Note -> ports.diary.note(effect.line)
            }
        }
    }

    private fun show(r: WatchRitual?) {
        shown = r
        shownAt = clock.uptimeSec()
    }

    /** The screen and the Ongoing Activity follow the ritual; the faces are told. */
    private fun afterChange() {
        val r = session.engine
        val keepOn = RunningScreen.keepOn(r)
        if (screenOn != keepOn) {
            screenOn = keepOn
            ports.screen.keepOn(keepOn)
        }
        val status = RunningScreen.ongoing(r, language)
        if (!ongoingKnown || status != ongoing) {
            ongoingKnown = true
            ongoing = status
            ports.ongoing.show(status)
        }
        syncWaitExpiryTimer(r)
        for (l in listeners.toList()) l()
    }

    private fun syncWaitExpiryTimer(r: WatchRitual?) {
        val since = r?.waitingSince
        if (r == null || r.stage == WatchRitualStage.DONE || since == null) {
            waitExpiryTask?.cancel()
            waitExpiryTask = null
            waitExpiryKey = null
            return
        }
        val key = WaitKey(r.sessionId, r.stage, since)
        if (waitExpiryKey == key && waitExpiryTask != null) return
        waitExpiryTask?.cancel()
        waitExpiryKey = key
        val remaining = max(0.0, (since + WatchTimings.STAGE_WAIT_SEC) - clock.wallSec())
        waitExpiryTask = ports.scheduler.after(remaining) {
            if (waitExpiryKey != key) return@after
            waitExpiryTask = null
            val current = session.engine
            val currentSince = current?.waitingSince
            if (current == null || current.stage == WatchRitualStage.DONE || currentSince == null ||
                WaitKey(current.sessionId, current.stage, currentSince) != key
            ) {
                waitExpiryKey = null
                return@after
            }
            val now = clock.wallSec()
            val left = (currentSince + WatchTimings.STAGE_WAIT_SEC) - now
            if (left > 0.0) {
                // Early wake: reschedule cleanly for the remaining wall-clock time.
                waitExpiryKey = null
                syncWaitExpiryTimer(current)
                return@after
            }
            waitExpiryKey = null
            val fx = session.expireWaitIfStale(now)
            if (fx.isNotEmpty()) {
                perform(fx)
                afterChange()
            }
        }
    }

    // ---- The clock

    private fun run() {
        beginRuntime()
        if (ticker == null) {
            lastTick = clock.uptimeSec()
            ticker = ports.scheduler.every(0.1) { tick() }
        }
    }

    private fun tick() {
        val now = clock.uptimeSec()
        val gap = now - (lastTick ?: now)
        val before = session.engine
        if (before != null && before.stage != WatchRitualStage.DONE) {
            lastTick = now
            if (gap > 1) ports.diary.note("tick gap ${fmt(gap)}s at ${before.stage.raw} ${fmt(before.stageElapsed)}")
        }
        val (cue, fx) = session.tick(gap, clock.wallSec())
        val r = session.engine
        if (cue != null && r != null) {
            // one line per cue: the emulator diary shows one cue per tick (W4 exit)
            ports.diary.note("cue ${cue.code} at ${r.stage.raw} ${fmt(r.stageElapsed)} gap ${fmt(gap)}")
        }
        var changed = false
        if (before != null && before.stage != WatchRitualStage.DONE && r != null) {
            // shown once a second (the clock and the pacer), and at once when something changes
            val s = shown
            if (cue != null || s == null || s.stage != r.stage || s.paused != r.paused ||
                s.stageElapsed.toInt() != r.stageElapsed.toInt()
            ) {
                show(r)
                ports.music.follow(r)
                changed = true
            }
        }
        perform(fx)
        if (changed || fx.any { it !is WatchSessionEffect.Checkpoint }) afterChange()
    }

    private fun stopClock() {
        ticker?.cancel()
        ticker = null
        lastTick = null
    }

    private fun checkpoint(force: Boolean) {
        val now = clock.uptimeSec()
        val r = session.engine ?: return
        if (!(force || now - lastCheckpoint > 5) || r.stage == WatchRitualStage.DONE) return
        lastCheckpoint = now
        ports.store.saveCheckpoint(r, clock.wallSec())
    }

    // ---- Wrist-down running (the W0b seam)

    /**
     * Asks for wrist-down running for the stage now running. The measured design (W0b) is a short
     * foreground service, which the system allows about three minutes: so a hold is never carried
     * from one stage into the next, nor from a finished brush into a new one. A stage started while
     * the last hold is still fading out, or reached early (Floss from the brushing), gets a fresh
     * hold at once, with no gap between the two.
     */
    private fun beginRuntime() {
        val fading = endRuntimeTask != null
        endRuntimeTask?.cancel()
        endRuntimeTask = null
        val stage = session.engine?.stage
        if (keepAliveHeld) {
            if (!fading && stage == heldStage) return
            keepAliveHeld = false
            ports.keepAlive.end()
            ports.diary.note("keep-alive renewed for ${stage?.raw}")
        }
        keepAliveHeld = true
        heldStage = stage
        ports.keepAlive.begin { runtimeEnded() }
        ports.diary.note("keep-alive begin (${ports.keepAlive.design}), running=${ports.keepAlive.running}")
    }

    private fun endRuntime() {
        endRuntimeTask?.cancel()
        endRuntimeTask = null
        if (!keepAliveHeld) return
        keepAliveHeld = false
        heldStage = null
        ports.keepAlive.end()
    }

    /** Lets the keep-alive go once "Done" has been said and the song has faded (a new brush keeps it). */
    private fun endRuntimeSoon() {
        endRuntimeTask?.cancel()
        if (!keepAliveHeld) return
        endRuntimeTask = ports.scheduler.after(2.5) {
            endRuntimeTask = null
            endRuntime()
        }
    }

    /** The system took the wrist-down running away: pause and keep the progress to resume. */
    private fun runtimeEnded() {
        if (!keepAliveHeld) return
        keepAliveHeld = false
        heldStage = null
        ports.diary.note("keep-alive ended by the system: pausing")
        dispatch(WatchSessionEvent.RuntimeEnded)
    }

    private fun fmt(x: Double) = String.format(Locale.ROOT, "%.1f", x)
}
