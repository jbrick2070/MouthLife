package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.session.WatchHaptic

// What the watch runtime (W4) drives, each behind a small interface so the runtime itself is plain
// Kotlin and runs on the desk (docs/wearos-plan.md §3.2, §6.1). The Android side of each is in
// AndroidPorts.kt; the tests use fakes.

/** Stops something scheduled. */
fun interface Cancellable {
    fun cancel()
}

interface RuntimeClock {
    /** Monotonic seconds that keep counting through sleep (`SystemClock.elapsedRealtime`). */
    fun uptimeSec(): Double

    /** Seconds since 1970: used only where Swift uses `Date` (Start-card expiry, `completedAt`). */
    fun wallSec(): Double
}

/** Work on the main thread, later or again and again. */
interface RuntimeScheduler {
    fun every(periodSec: Double, block: () -> Unit): Cancellable
    fun after(delaySec: Double, block: () -> Unit): Cancellable
}

/** Only a complete snapshot proves that a missing id was intentionally retired (N17). */
enum class OutboxState { MISSING, UNREADABLE, PARTIAL, COMPLETE }

/** What the session files hold at launch; each piece null when missing or unreadable. */
data class StoredSession(
    val settings: WatchPhoneSettings? = null,
    val outbox: List<WatchBrushRecord>? = null,
    val checkpoint: WatchRitual? = null,
    /** When the checkpoint was written, in seconds since 1970. */
    val savedAt: Double? = null,
    val lastResult: LastResult? = null,
    val outboxState: OutboxState = if (outbox == null) OutboxState.MISSING else OutboxState.COMPLETE,
)

/** The watch's own files (§3.2): checkpoint, outbox, settings and the last result shown. */
interface SessionStore {
    fun load(): StoredSession
    fun saveCheckpoint(ritual: WatchRitual, savedAt: Double)
    fun clearCheckpoint()
    /** Saves the finished records before clearing the active checkpoint, when requested. */
    fun saveOutbox(outbox: List<WatchBrushRecord>, clearCheckpoint: Boolean = false, complete: Boolean = true)
    fun saveSettings(settings: WatchPhoneSettings)
    fun saveLastResult(result: LastResult)
}

/** A tap on the wrist. */
fun interface HapticsPort {
    fun play(haptic: WatchHaptic)
}

/** The coach's one spoken word per change. */
interface VoicePort {
    fun say(text: String, lang: CoachLanguage)
    fun stop()
}

/** The stage songs, following the ritual. */
interface MusicPort {
    fun follow(ritual: WatchRitual?)
    /** The song dips for a moment under a spoken word. */
    fun duck()
}

/** What the Ongoing Activity shows while a ritual is under way (WO-V4). */
data class OngoingStatus(
    val stage: WatchRitualStage,
    val paused: Boolean,
    /** Floss or rinse waits for its Start tap. */
    val waiting: Boolean,
    /** The stage's word in the coach language ("Brush", "Floss", "Rinse"). */
    val title: String,
)

/** Posts (non-null) or removes (null) the Ongoing Activity. */
fun interface OngoingPort {
    fun show(status: OngoingStatus?)
}

/** Keeps the screen fully on (Q8) while a stage runs. */
fun interface ScreenPort {
    fun keepOn(on: Boolean)
}

/** A diary line (debug builds only), as the Apple Watch's `WatchLog`. */
fun interface DiaryPort {
    fun note(line: String)
}

/** Sends the outbox to the phone: the Data Layer link (`link/DataLayerPhoneLink`, W5). */
fun interface PhoneLinkPort {
    fun flush(outbox: List<WatchBrushRecord>)
}

/** Everything the runtime drives, in one place. */
class RuntimePorts(
    val clock: RuntimeClock,
    val scheduler: RuntimeScheduler,
    val store: SessionStore,
    val haptics: HapticsPort,
    val voice: VoicePort,
    val music: MusicPort,
    val keepAlive: WristDownKeepAlive,
    val ongoing: OngoingPort,
    val screen: ScreenPort,
    val phone: PhoneLinkPort,
    val diary: DiaryPort,
    /** The watch's own preferred languages, used only until the phone has sent its choice. */
    val watchLanguages: () -> List<String>,
    /**
     * Whether a screen reader (TalkBack) is on now, asked at each spoken word, so turning it on or
     * off during a brush applies at the next word ([CoachOverScreenReader]).
     */
    val screenReader: () -> Boolean = { false },
)
