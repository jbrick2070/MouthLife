package org.mouthlife.plaque.wear.ui

import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.session.WatchArm
import org.mouthlife.plaque.wear.ui.Rituals.run
import java.time.LocalDate
import java.time.ZoneId

/**
 * Every face state the screenshot tests draw, by name. The names follow the Apple Watch captures in
 * docs/watch-captures (`brush-outside-41mm.png` is `brush-outside` here), so the two can be laid
 * side by side ([AppleCaptureComparisonTest]).
 */
object FaceCatalog {
    // Pin the constellation to a local calendar day even on test hosts in different time zones.
    private fun timedFinish() = Rituals.rinsing(59.0).run(
        1.0, LocalDate.of(2027, 1, 15).atTime(12, 0).atZone(ZoneId.systemDefault()).toEpochSecond() - 1.0,
    )

    fun state(name: String, lang: CoachLanguage = CoachLanguage.ENGLISH): WatchFaceState {
        val s = when (name) {
            "ready" -> WatchFaceState(includeRinse = false)
            "ready-resume" -> WatchFaceState(includeRinse = true, canResume = true)
            "ready-install" -> WatchFaceState(includeRinse = true, phone = PhoneLink.NO_APP, lastResult = Rituals.fullAck)
            "brush-start" -> WatchFaceState(ritual = Rituals.brushing(1.0))
            "brush-outside" -> WatchFaceState(ritual = Rituals.brushing(4.0))
            "brush-outside-molar" -> WatchFaceState(ritual = Rituals.brushing(6.0))
            "brush-chewing" -> WatchFaceState(ritual = Rituals.brushing(14.0))
            "brush-countdown" -> WatchFaceState(ritual = Rituals.brushing(28.0))
            "brush-q2-chewing" -> WatchFaceState(ritual = Rituals.brushing(44.0))
            "brush-q2-inside" -> WatchFaceState(ritual = Rituals.brushing(54.0))
            "brush-outside-q3" -> WatchFaceState(ritual = Rituals.brushing(64.0))
            "paused" -> WatchFaceState(ritual = Rituals.paused(14.0))
            // five seconds into a quarter: the brush waits on the outside, the camera pulled back
            "paused-outside" -> WatchFaceState(ritual = Rituals.paused(5.0))
            "floss-start" -> WatchFaceState(ritual = Rituals.flossCard())
            "floss-top" -> WatchFaceState(ritual = Rituals.flossing(10.0))
            "floss-bottom" -> WatchFaceState(ritual = Rituals.flossing(30.0))
            "rinse-start" -> WatchFaceState(ritual = Rituals.rinseCard())
            "rinse" -> WatchFaceState(ritual = Rituals.rinsing(5.0))
            "rinse-between" -> WatchFaceState(ritual = Rituals.rinsing(25.0))
            "rinse-drain" -> WatchFaceState(ritual = Rituals.rinsing(58.0))
            "controls" -> WatchFaceState(ritual = Rituals.flossing(10.0), showControls = true, armed = WatchArm.NEXT)
            "controls-brushing" -> WatchFaceState(ritual = Rituals.brushing(30.0), showControls = true)
            "done-full" -> WatchFaceState(ritual = timedFinish(), ack = Rituals.fullAck, phone = PhoneLink.APP_READY)
            "done-ions" -> WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.ionsAck, phone = PhoneLink.APP_READY)
            "done-check" -> WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.checkAck, phone = PhoneLink.APP_READY)
            "done-sending" -> WatchFaceState(ritual = timedFinish(), syncPending = true, phone = PhoneLink.APP_READY)
            "done-saved" -> WatchFaceState(ritual = Rituals.doneBrushOnly())
            "done-goodtry" -> WatchFaceState(ritual = Rituals.doneEarly(), syncPending = true, phone = PhoneLink.APP_READY)
            else -> error("no face state $name")
        }
        return s.copy(language = lang)
    }

    /** Every state, drawn in English on every screen at both text sizes. */
    val all = listOf(
        "ready", "ready-resume", "ready-install",
        "brush-start", "brush-outside", "brush-outside-molar", "brush-chewing", "brush-countdown",
        "brush-q2-chewing", "brush-q2-inside", "brush-outside-q3", "paused", "paused-outside",
        "floss-start", "floss-top", "floss-bottom", "rinse-start", "rinse", "rinse-between", "rinse-drain",
        "controls", "controls-brushing",
        "done-full", "done-ions", "done-check", "done-sending", "done-saved", "done-goodtry",
    )

    /** The states with the longest words, drawn in German and Japanese on every screen and text size. */
    val wordy = listOf(
        "ready-install", "brush-outside", "paused", "floss-start", "rinse-start", "rinse-between",
        "controls", "done-full", "done-sending", "done-saved",
    )

    /** The states drawn in every coach language (smallest screen, largest text). */
    val everyLanguage = listOf("ready-install", "floss-start", "done-full", "done-sending")

    /** Apple Watch capture (docs/watch-captures, without "-41mm") to the Wear OS state it shows. */
    val appleToWear: Map<String, Pair<String, CoachLanguage>> = mapOf(
        "brush-chewing" to ("brush-chewing" to CoachLanguage.ENGLISH),
        "brush-chewing-dimmed" to ("brush-chewing" to CoachLanguage.ENGLISH),
        "brush-countdown" to ("brush-countdown" to CoachLanguage.ENGLISH),
        "brush-dimmed" to ("brush-outside" to CoachLanguage.ENGLISH),
        "brush-outside" to ("brush-outside" to CoachLanguage.ENGLISH),
        "brush-outside-molar" to ("brush-outside-molar" to CoachLanguage.ENGLISH),
        "brush-outside-q3" to ("brush-outside-q3" to CoachLanguage.ENGLISH),
        "brush-paused" to ("paused" to CoachLanguage.ENGLISH),
        "brush-q2-chewing" to ("brush-q2-chewing" to CoachLanguage.ENGLISH),
        "brush-q2-inside" to ("brush-q2-inside" to CoachLanguage.ENGLISH),
        "brush-start" to ("brush-start" to CoachLanguage.ENGLISH),
        "controls" to ("controls" to CoachLanguage.ENGLISH),
        "controls-brushing" to ("controls-brushing" to CoachLanguage.ENGLISH),
        "done-full" to ("done-full" to CoachLanguage.ENGLISH),
        "done-goodtry" to ("done-goodtry" to CoachLanguage.ENGLISH),
        "floss-bottom" to ("floss-bottom" to CoachLanguage.ENGLISH),
        "floss-dimmed" to ("floss-top" to CoachLanguage.ENGLISH),
        "floss-start" to ("floss-start" to CoachLanguage.ENGLISH),
        "floss-start-dimmed" to ("floss-start" to CoachLanguage.ENGLISH),
        "floss-top" to ("floss-top" to CoachLanguage.ENGLISH),
        "paused-de" to ("paused" to CoachLanguage.GERMAN),
        "ready" to ("ready" to CoachLanguage.ENGLISH),
        "ready-rinse-resume" to ("ready-resume" to CoachLanguage.ENGLISH),
        "rinse" to ("rinse" to CoachLanguage.ENGLISH),
        "rinse-between" to ("rinse-between" to CoachLanguage.ENGLISH),
        "rinse-between-de" to ("rinse-between" to CoachLanguage.GERMAN),
        "rinse-dimmed" to ("rinse" to CoachLanguage.ENGLISH),
        "rinse-start" to ("rinse-start" to CoachLanguage.ENGLISH),
    )

    fun fileName(name: String, screen: WearScreen, fontScale: Float, lang: CoachLanguage): String {
        val scale = if (fontScale == 1f) "font100" else "font${(fontScale * 100).toInt()}"
        return "$name-${FaceHarness.name(screen)}-$scale-${lang.code}.png"
    }

    const val DIR = "src/test/screenshots"
}
