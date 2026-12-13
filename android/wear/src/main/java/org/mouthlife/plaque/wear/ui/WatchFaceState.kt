package org.mouthlife.plaque.wear.ui

import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.session.WatchArm
import org.mouthlife.plaque.wear.session.WatchSession

/**
 * What the paired phone can do for this watch (docs/wearos-plan.md §3.1). Only [APP_READY] means a
 * brush can be paid soon; the other two are told apart only so Ready can ask for the phone app.
 */
enum class PhoneLink {
    /** A reachable phone advertises the MouthLife phone app. */
    APP_READY,

    /** A phone is in reach, but MouthLife is not on it (or it is too old to answer). */
    NO_APP,

    /** No phone in reach, or the watch cannot tell yet. */
    UNKNOWN,
}

/**
 * What a face shows: everything comes from here, so faces are pure functions of (state, frame time)
 * and render in tests without a device. Twin of Swift `WatchFaceState`, plus what only Wear OS needs
 * (the phone link, the last answer kept for Ready, the controls and the armed control).
 */
data class WatchFaceState(
    /** The ritual as it is at the frame's own moment (see [at]). */
    val ritual: WatchRitual? = null,
    /** The coach language chosen on the phone, else the watch's own (§1). */
    val language: CoachLanguage = CoachLanguage.ENGLISH,
    val includeRinse: Boolean = true,
    val canResume: Boolean = false,
    /** The phone's answer for the ritual on screen. */
    val ack: WatchBrushAck? = null,
    /** The last answer the phone sent, kept on the watch for Ready ("Last brush: +N F⁻", §3.4). */
    val lastResult: WatchBrushAck? = null,
    val phone: PhoneLink = PhoneLink.UNKNOWN,
    /** This ritual's brush waits in the outbox and the phone app is there to answer it. */
    val syncPending: Boolean = false,
    val showControls: Boolean = false,
    val armed: WatchArm? = null,
    /** Ambient (dimmed) drawing: outlines, no glow (W4 decides when; Q8 keeps running stages bright). */
    val dimmed: Boolean = false,
    /**
     * The system's animations are off ([AnimationSetting]): the camera and the brush cut to their
     * new places instead of gliding. Followed while the app runs, not only at launch.
     */
    val reduceMotion: Boolean = false,
) {
    /** The same state with the ritual where it will be [seconds] after its last tick (AGENTS invariant 8). */
    fun at(seconds: Double, now: Double): WatchFaceState = copy(ritual = ritual?.projected(seconds, now))

    companion object {
        /**
         * The faces' state from the W1 session reducer. [watchLanguages] are the watch's own
         * preferred languages, used only until the phone has sent its choice (§1).
         * [phoneInReachWithoutApp] comes from the Data Layer (W5): a phone node is reachable but does
         * not advertise the MouthLife phone app.
         */
        fun from(
            session: WatchSession,
            watchLanguages: List<String>,
            phoneInReachWithoutApp: Boolean = false,
            lastResult: WatchBrushAck? = null,
            dimmed: Boolean = false,
            reduceMotion: Boolean = false,
        ): WatchFaceState {
            val ritual = session.engine
            val phone = when {
                session.companionInstalled -> PhoneLink.APP_READY
                phoneInReachWithoutApp -> PhoneLink.NO_APP
                else -> PhoneLink.UNKNOWN
            }
            return WatchFaceState(
                ritual = ritual,
                language = session.settings.language ?: CoachLanguage.detectSystemDefault(watchLanguages),
                includeRinse = session.settings.includeRinse,
                canResume = session.resumable != null,
                ack = session.ack,
                lastResult = lastResult,
                phone = phone,
                // "Sending" only while the phone app is there to answer; otherwise "Saved on watch"
                syncPending = session.companionInstalled && ritual != null && session.outbox.any { it.sessionId == ritual.sessionId },
                showControls = session.showControls,
                armed = session.armed,
                dimmed = dimmed,
                reduceMotion = reduceMotion,
            )
        }
    }
}

/**
 * The system's animation setting (Settings.Global.ANIMATOR_DURATION_SCALE, which Accessibility's
 * "Remove animations" sets to 0). Read again whenever it may have changed (MainActivity).
 */
object AnimationSetting {
    /** Whether animations are off at this animator duration scale. */
    fun off(animatorDurationScale: Float): Boolean = animatorDurationScale == 0f
}
