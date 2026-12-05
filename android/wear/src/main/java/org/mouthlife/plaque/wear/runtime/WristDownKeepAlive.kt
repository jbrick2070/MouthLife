package org.mouthlife.plaque.wear.runtime

/**
 * The seam for wrist-down running (docs/wearos-plan.md §3.2). Which mechanism keeps the clock,
 * the taps and the audio going with the wrist down is W0b's measured decision between
 * (a) the activity in front with `FLAG_KEEP_SCREEN_ON`, and (b) a foreground service holding the
 * clock, haptics and audio with the activity as its view. It is not chosen here: until W0b
 * records its measurements, the watch runs the [ProvisionalKeepAlive].
 *
 * The runtime asks for it when a stage starts running ([begin]), lets it go when the ritual pauses,
 * waits on a Start card or ends ([end]), and reads [running] when the app leaves the front, as the
 * Apple Watch reads its extended runtime session's state: when nothing keeps the clock alive, the
 * brush is paused and checkpointed instead of being left to stall.
 */
interface WristDownKeepAlive {
    /** Which design this is (W0b fills in the measured one). */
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
 * activity is in front (Q8), which is the runtime's job, not this one's.
 */
class ProvisionalKeepAlive : WristDownKeepAlive {
    override val running: Boolean get() = false

    override fun begin(onEnded: () -> Unit) = Unit

    override fun end() = Unit
}
