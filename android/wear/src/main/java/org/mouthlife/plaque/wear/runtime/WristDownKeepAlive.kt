package org.mouthlife.plaque.wear.runtime

/**
 * The seam for wrist-down running (docs/wearos-plan.md §3.2). Which mechanism keeps the clock,
 * the taps and the audio going with the wrist down was W0b's measured decision between
 * (a) the activity in front with `FLAG_KEEP_SCREEN_ON`, and (b) a foreground service holding the
 * clock, haptics and audio with the activity as its view. W0b chose (b), as a short foreground
 * service ([ForegroundServiceKeepAlive], [BrushRunService]); the plan's W0b record has the
 * measurements.
 *
 * The runtime asks for it when a stage starts running ([begin]), lets it go when the ritual pauses,
 * waits on a Start card or ends ([end]), and reads [running] when the app leaves the front, as the
 * Apple Watch reads its extended runtime session's state: when nothing keeps the clock alive, the
 * brush is paused and checkpointed instead of being left to stall.
 */
interface WristDownKeepAlive {
    /** Which design this is. */
    val design: WristDownDesign get() = WristDownDesign.PROVISIONAL

    /** Whether the ritual keeps running with the app out of the front. */
    val running: Boolean

    /** Asks for wrist-down running. [onEnded] is called if the system later takes it away. */
    fun begin(onEnded: () -> Unit)

    /** Lets it go (a pause, a Start card, Done, End); [begin]'s callback is not called for this. */
    fun end()
}

/** The two candidates of §3.2, and the stand-in until one is measured and chosen. */
enum class WristDownDesign {
    /** Nothing beyond the screen held on while the activity is in front (the W4a stand-in). */
    PROVISIONAL,

    /** (a) The activity in front with `FLAG_KEEP_SCREEN_ON`. */
    ACTIVITY_IN_FRONT,

    /** (b) A foreground service holding the clock, haptics and audio (needs its type and Play declaration). */
    FOREGROUND_SERVICE,
}

/**
 * Keeps nothing alive and never claims to: leaving the app pauses the brush and keeps it as a
 * checkpoint to resume, which loses nothing. The screen is still held on while a stage runs and the
 * activity is in front (Q8), which is the runtime's job, not this one's. This is candidate (a) as
 * measured in W0b; the app no longer runs it, and the desk tests keep it as the "cannot run" case.
 */
class ProvisionalKeepAlive : WristDownKeepAlive {
    override val running: Boolean get() = false

    override fun begin(onEnded: () -> Unit) = Unit

    override fun end() = Unit
}

/** Starts and stops the short foreground service ([BrushRunService] on the watch). */
interface ForegroundServicePort {
    /** Asks for the service in the foreground; false if the system refused (the app not in front). */
    fun start(): Boolean

    fun stop()
}

/**
 * Design (b), chosen in W0b: a short foreground service (`shortService`) holds the process and a
 * partial wake lock while a stage runs, so the clock keeps one cue per tick, and the taps and the
 * voice carry on, with the screen palm-covered or dimmed, or with the wearer gone to the watch face
 * or a notification. The runtime asks for a fresh hold for each running stage, which is at most
 * 2:00 plus "Done" fading out, well inside the system's three minutes.
 *
 * Every way it can be taken away pauses the brush once, through [begin]'s callback: the system's
 * timeout ([systemEnded] from the service), the service ending without being asked, or its own
 * [GUARD_SEC] guard (the same on every Wear OS version; before Android 14 the system has no
 * timeout to call). A refused start never claims to run, so leaving the app then pauses and keeps
 * the brush, as before W0b.
 */
class ForegroundServiceKeepAlive(
    private val service: ForegroundServicePort,
    private val scheduler: RuntimeScheduler,
    private val note: (String) -> Unit = {},
) : WristDownKeepAlive {
    companion object {
        /** Its own limit: past the longest running stretch (2:00 + 2.5 s), short of the system's 3:00. */
        const val GUARD_SEC = 170.0
    }

    override val design: WristDownDesign get() = WristDownDesign.FOREGROUND_SERVICE

    override var running: Boolean = false
        private set

    private var onEnded: (() -> Unit)? = null
    private var guard: Cancellable? = null

    override fun begin(onEnded: () -> Unit) {
        if (running) {
            this.onEnded = onEnded
            return
        }
        if (!service.start()) {
            note("foreground service refused: leaving the app will pause the brush")
            return
        }
        running = true
        this.onEnded = onEnded
        guard = scheduler.after(GUARD_SEC) { systemEnded("guard") }
    }

    override fun end() {
        guard?.cancel()
        guard = null
        onEnded = null
        if (!running) return
        running = false
        service.stop()
    }

    /** The system (or the guard) took the service away: stop it and pause the brush, once. */
    fun systemEnded(reason: String) {
        if (!running) return
        note("foreground service ended ($reason)")
        val callback = onEnded
        end()
        callback?.invoke()
    }
}
