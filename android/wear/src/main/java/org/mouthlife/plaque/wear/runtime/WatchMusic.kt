package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import kotlin.math.abs
import kotlin.math.max

/** One loaded song (Android side: a MediaPlayer). */
interface MusicTrack {
    val durationSec: Double
    val positionSec: Double
    val playing: Boolean
    var volume: Float
    fun seek(sec: Double)
    fun play(): Boolean
    fun pause()
    /** Moves the volume to [to] over [overSec] seconds. */
    fun fade(to: Float, overSec: Double)
    /** Stops and frees it; it is not used again. */
    fun stop()
}

/** Where songs come from and the audio they need (Android side: res/raw and audio focus). */
interface MusicOutput {
    fun open(song: String, loop: Boolean): MusicTrack?
    /** Takes the audio for a song (again after a call or an alarm); false when it could not be had. */
    fun activate(): Boolean
    /** Lets the audio go. */
    fun release()
}

/**
 * The phone's brush, floss and rinse songs on the watch speaker (Q7), as the Apple Watch plays them
 * (twin of `WatchMusic.swift`): the watch cuts of each stage's song, at the ritual's place in it,
 * playing while the ritual runs and quiet while it is paused or waits on a Start card. The ritual's
 * clock leads; the song follows it.
 */
class WatchMusic(
    private val out: MusicOutput,
    private val clock: RuntimeClock,
    private val scheduler: RuntimeScheduler,
) : MusicPort {
    /** Whether the coach is speaking: the audio is not let go mid-word. */
    var speechActive: () -> Boolean = { false }

    /** The song for the stage being followed (null: quiet). */
    var current: MusicTrack? = null
        private set
    private var stage: WatchRitualStage? = null
    private val fading = mutableListOf<MusicTrack>()
    private var sessionActive = false
    private var duckTask: Cancellable? = null
    /** A call, the assistant or an alarm has the audio: no song tries to start until it is given back. */
    private var interrupted = false
    /**
     * Another app's music took the audio for good (it will not be given back): the stage it came in
     * stays quiet, and the wearer's next step (a Start card, a Resume, a new brush) plays again.
     */
    private var lostForGood = false
    /** The ritual is paused or on a Start card: no song is wanted now. */
    private var resting = false

    /** After a song failed to start, the next try waits until this uptime. */
    private var retryAfter = 0.0

    companion object {
        /** The song for each stage (null: quiet). */
        fun song(stage: WatchRitualStage): String? = when (stage) {
            WatchRitualStage.BRUSHING -> "watch_brush"
            WatchRitualStage.FLOSS -> "watch_floss"
            WatchRitualStage.RINSE -> "watch_rinse"
            WatchRitualStage.DONE -> null
        }
    }

    /** Makes the music match the ritual. Cheap to call often. */
    override fun follow(ritual: WatchRitual?) {
        val name = ritual?.let { song(it.stage) }
        if (ritual == null || name == null) return stop(1.2)
        if (stage != ritual.stage || current == null) switchTo(ritual.stage, name, ritual.stageElapsed)
        val player = current ?: return
        resting = ritual.paused || ritual.awaitingStart
        if (resting) {
            if (player.playing) player.pause()
            // the wearer's Resume or Start tap is the next step: it may play again
            lostForGood = false
            release()
            return
        }
        // keep the song with the clock (a long stall or a resume moves the clock on)
        val at = ritual.stageElapsed % max(1.0, player.durationSec)
        if (abs(player.positionSec - at) > 1.5) player.seek(at)
        if (!player.playing) {
            val now = clock.uptimeSec()
            if (interrupted || lostForGood || now < retryAfter) return
            if (!activate()) {
                retryAfter = now + 5
                return
            }
            // a song starting mid-way (a resume, a new stage) fades in; from its start it just plays
            val fadeIn = if (player.positionSec < 0.5) 0.0 else 0.6
            player.volume = if (fadeIn > 0) 0f else 1f
            if (!player.play()) {
                retryAfter = now + 5
                return
            }
            retryAfter = 0.0
            if (fadeIn > 0) player.fade(1f, fadeIn)
        }
    }

    /** Fades out and lets the audio go (after Done, End, or back to Ready). */
    fun stop(fadeSec: Double) {
        stage = null
        lostForGood = false
        val old = current ?: return
        current = null
        fadeOut(old, fadeSec)
    }

    override fun stopMusic() = stop(1.2)

    private fun switchTo(next: WatchRitualStage, name: String, at: Double) {
        current?.let {
            current = null
            fadeOut(it, 0.85)
        }
        stage = next
        lostForGood = false
        // the rinse can outlast its song; the others end with their stage
        val incoming = out.open(name, loop = next == WatchRitualStage.RINSE) ?: return
        incoming.seek(at % max(1.0, incoming.durationSec))
        current = incoming
    }

    private fun fadeOut(p: MusicTrack, overSec: Double) {
        if (!p.playing) {
            p.stop()
            return release()
        }
        p.fade(0f, overSec)
        fading += p
        scheduler.after(overSec + 0.1) {
            p.stop()
            fading.remove(p)
            release()
        }
    }

    /** The song dips for a moment while the coach says its one word. */
    override fun duck() {
        val p = current ?: return
        if (!p.playing) return
        p.fade(0.35f, 0.12)
        duckTask?.cancel()
        duckTask = scheduler.after(1.4) {
            val now = current
            if (now === p && now.playing) now.fade(1f, 0.4)
        }
    }

    /** The system took the audio away (the player pauses) or gave it back (the next follow plays again). */
    fun interruption(began: Boolean, permanent: Boolean = false) {
        // a permanent loss never ends with the audio given back, so it does not wait for that
        if (began && permanent) {
            lostForGood = true
            interrupted = false
        } else {
            interrupted = began
        }
        if (began) {
            current?.let { if (it.playing) it.pause() }
            // after a short loss the system still keeps our place in line, so it has to be given up
            // later (`release`), or the app we quieted would never get the audio back
            if (permanent) sessionActive = false
        } else {
            retryAfter = 0.0
            if (resting) release()
        }
    }

    private fun activate(): Boolean {
        if (!out.activate()) return false
        sessionActive = true
        return true
    }

    /** Lets the audio go if nothing is playing or being said (called when the coach's word ends). */
    fun releaseIfIdle() = release()

    private fun release() {
        if (!sessionActive || current?.playing == true || fading.isNotEmpty() || speechActive()) return
        // mid-ritual, keep the place in line: the system gives the audio back when the call ends
        if (interrupted && stage != null) return
        out.release()
        sessionActive = false
        interrupted = false
    }
}

/** What a change of the system's audio focus means for the songs. */
enum class MusicInterruption {
    /** A call, the assistant or an alarm: the audio comes back when it ends. */
    TRANSIENT,
    /** Another app's music took the audio for good: nothing will give it back. */
    PERMANENT,
    /** The audio was given back. */
    ENDED;

    companion object {
        /** The kind of an `AudioManager.AUDIOFOCUS_*` change; null for one that changes nothing. */
        fun of(change: Int): MusicInterruption? = when (change) {
            android.media.AudioManager.AUDIOFOCUS_LOSS -> PERMANENT
            android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT, android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> TRANSIENT
            android.media.AudioManager.AUDIOFOCUS_GAIN -> ENDED
            else -> null
        }
    }
}
