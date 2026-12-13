package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.session.WatchHaptic

// Desk fakes for the watch runtime (W4a): a clock and a scheduler the test moves by hand, an
// in-memory store, and one recorder for every output the runtime drives. No emulator, no device.

/** Monotonic and wall time, moved together unless a test moves one alone. */
class FakeClock(var uptime: Double = 1_000.0, var wall: Double = 1_800_000_000.0) : RuntimeClock {
    override fun uptimeSec(): Double = uptime
    override fun wallSec(): Double = wall
    fun move(sec: Double) {
        uptime += sec
        wall += sec
    }
}

/**
 * Runs scheduled work when the test moves time. [advance] is a watch that keeps running: every
 * task fires at its own moment, in order. [stall] is a process frozen for a while: the clock moves
 * and nothing runs, then each task that came due runs once (as an Android Handler wakes once).
 */
class FakeScheduler(private val clock: FakeClock) : RuntimeScheduler {
    private class Task(var due: Double, val period: Double?, val block: () -> Unit) {
        var cancelled = false
    }

    private val tasks = mutableListOf<Task>()

    override fun every(periodSec: Double, block: () -> Unit): Cancellable = add(Task(clock.uptime + periodSec, periodSec, block))

    override fun after(delaySec: Double, block: () -> Unit): Cancellable = add(Task(clock.uptime + delaySec, null, block))

    private fun add(t: Task): Cancellable {
        tasks += t
        return Cancellable {
            t.cancelled = true
            tasks.remove(t)
        }
    }

    /** Repeating tasks still scheduled (the ritual clock). */
    val repeating: Int get() = tasks.count { it.period != null && !it.cancelled }

    /** One-shot tasks still scheduled. */
    val pending: Int get() = tasks.count { it.period == null && !it.cancelled }

    fun advance(sec: Double) {
        val end = clock.uptime + sec
        while (true) {
            val next = tasks.filter { !it.cancelled && it.due <= end + 1e-9 }.minByOrNull { it.due } ?: break
            if (next.due > clock.uptime) clock.move(next.due - clock.uptime)
            if (next.period != null) next.due += next.period else tasks.remove(next)
            next.block()
        }
        if (end > clock.uptime) clock.move(end - clock.uptime)
    }

    fun stall(sec: Double) {
        clock.move(sec)
        val due = tasks.filter { !it.cancelled && it.due <= clock.uptime + 1e-9 }
        for (t in due) {
            if (t.cancelled) continue
            if (t.period != null) t.due = clock.uptime + t.period else tasks.remove(t)
            t.block()
        }
    }
}

/** The session files in memory, with the order of every write. */
class MemoryStore(private val stored: StoredSession = StoredSession()) : SessionStore {
    val ops = mutableListOf<String>()
    var checkpoint: Pair<WatchRitual, Double>? = stored.checkpoint?.let { r -> stored.savedAt?.let { r.copy() to it } }
    var outbox: List<WatchBrushRecord>? = stored.outbox
    var settings: WatchPhoneSettings? = stored.settings
    var lastResult: LastResult? = stored.lastResult
    var checkpointWrites = 0

    override fun load(): StoredSession = stored

    override fun saveCheckpoint(ritual: WatchRitual, savedAt: Double) {
        ops += "checkpoint"
        checkpointWrites++
        checkpoint = ritual.copy() to savedAt
    }

    override fun clearCheckpoint() {
        ops += "clearCheckpoint"
        checkpoint = null
    }

    override fun saveOutbox(outbox: List<WatchBrushRecord>, clearCheckpoint: Boolean) {
        ops += "outbox"
        this.outbox = outbox.toList()
        if (clearCheckpoint) clearCheckpoint()
    }

    override fun saveSettings(settings: WatchPhoneSettings) {
        ops += "settings"
        this.settings = settings
    }

    override fun saveLastResult(result: LastResult) {
        ops += "lastResult"
        lastResult = result
    }
}

/** Every output the runtime drives, recorded. */
class Recorder : HapticsPort, VoicePort, MusicPort, OngoingPort, ScreenPort, DiaryPort, PhoneLinkPort {
    val haptics = mutableListOf<WatchHaptic>()
    val said = mutableListOf<Pair<String, CoachLanguage>>()
    var voiceStops = 0
    val followed = mutableListOf<WatchRitual?>()
    var ducks = 0
    var musicStops = 0
    var ongoing: OngoingStatus? = null
    val ongoingShown = mutableListOf<OngoingStatus?>()
    var screenOn = false
    val screenChanges = mutableListOf<Boolean>()
    val diary = mutableListOf<String>()
    val flushed = mutableListOf<List<WatchBrushRecord>>()

    override fun play(haptic: WatchHaptic) {
        haptics += haptic
    }

    override fun say(text: String, lang: CoachLanguage) {
        said += text to lang
    }

    override fun stop() {
        voiceStops++
    }

    override fun follow(ritual: WatchRitual?) {
        followed += ritual?.copy()
    }

    override fun duck() {
        ducks++
    }

    override fun stopMusic() {
        musicStops++
    }

    override fun show(status: OngoingStatus?) {
        ongoing = status
        ongoingShown += status
    }

    override fun keepOn(on: Boolean) {
        screenOn = on
        screenChanges += on
    }

    override fun note(line: String) {
        diary += line
    }

    override fun flush(outbox: List<WatchBrushRecord>) {
        flushed += outbox.toList()
    }
}

/** A keep-alive the test controls: whether it can run, and the system ending it. */
class FakeKeepAlive(private val canRun: Boolean) : WristDownKeepAlive {
    override var running = false
        private set
    var begins = 0
    var ends = 0
    private var onEnded: (() -> Unit)? = null

    override fun begin(onEnded: () -> Unit) {
        begins++
        if (canRun) running = true
        this.onEnded = onEnded
    }

    override fun end() {
        ends++
        running = false
        onEnded = null
    }

    /** The system took the app away (time ran out, or the wearer left the app). */
    fun systemEnds() {
        running = false
        val callback = onEnded
        onEnded = null
        callback?.invoke()
    }
}

/** A runtime on the fakes. */
class Rig(
    stored: StoredSession = StoredSession(),
    keepAliveRuns: Boolean = false,
    languages: List<String> = listOf("en-US"),
    clock: FakeClock = FakeClock(),
) {
    val clock = clock
    val scheduler = FakeScheduler(clock)
    val store = MemoryStore(stored)
    val out = Recorder()
    val keepAlive = FakeKeepAlive(keepAliveRuns)
    /** TalkBack on or off (the accessibility manager on a watch); may change mid-brush. */
    var screenReaderOn = false
    val runtime = WatchRuntime(
        RuntimePorts(
            clock = clock,
            scheduler = scheduler,
            store = store,
            haptics = out,
            voice = out,
            music = out,
            keepAlive = keepAlive,
            ongoing = out,
            screen = out,
            phone = out,
            diary = out,
            watchLanguages = { languages },
            screenReader = { screenReaderOn },
        ),
    )
}
