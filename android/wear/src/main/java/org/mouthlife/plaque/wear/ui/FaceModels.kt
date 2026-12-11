package org.mouthlife.plaque.wear.ui

import org.mouthlife.plaque.wear.ritual.BrushPhaseState
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchWord
import org.mouthlife.plaque.wear.ritual.WearWord
import org.mouthlife.plaque.wear.session.WatchArm
import org.mouthlife.plaque.wear.session.WatchSessionEvent
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

// What each face shows, decided without drawing: the words (all from the generated copy table, in
// the phone's coach language), the buttons and what they do, and what TalkBack reads. Twin of the
// decisions in Swift `WatchActiveFace`, `WatchControlsFace`, `WatchDoneFace` and `WatchReadyFace`
// (native-apple/Sources/MouthLifeWatchUI/WatchFaces.swift), with A0's Done face and stage titles.

/** The four faces (twin of the Swift `WatchRootView` switch). */
enum class WatchFace { READY, ACTIVE, CONTROLS, DONE }

/** What a tap on a face asks for; the runtime turns it into a [WatchSessionEvent]. */
enum class FaceAction {
    START, RESUME, TOGGLE_PAUSE, TAP_START, TAP_NEXT, TAP_FLOSS, TAP_SKIP, TAP_END, OPEN_CONTROLS, CLOSE_CONTROLS, CLOSE;

    /** The session event; [newSessionId] is asked only for Start (W4: `WatchSessionId.new()`). */
    fun event(newSessionId: () -> String): WatchSessionEvent = when (this) {
        START -> WatchSessionEvent.Start(newSessionId())
        RESUME -> WatchSessionEvent.Resume
        TOGGLE_PAUSE -> WatchSessionEvent.TogglePause
        TAP_START -> WatchSessionEvent.TapStart
        TAP_NEXT -> WatchSessionEvent.TapNext
        TAP_FLOSS -> WatchSessionEvent.TapFloss
        TAP_SKIP -> WatchSessionEvent.TapSkip
        TAP_END -> WatchSessionEvent.TapEnd
        OPEN_CONTROLS -> WatchSessionEvent.OpenControls
        CLOSE_CONTROLS -> WatchSessionEvent.CloseControls
        CLOSE -> WatchSessionEvent.Close
    }
}

fun WatchFaceState.face(): WatchFace {
    val r = ritual ?: return WatchFace.READY
    return when {
        r.stage == WatchRitualStage.DONE -> WatchFace.DONE
        showControls -> WatchFace.CONTROLS
        else -> WatchFace.ACTIVE
    }
}

/** "1:56": whole seconds, rounded up, as on the Apple Watch. */
fun clock(seconds: Double): String {
    val s = max(0, ceil(seconds).toInt())
    return String.format(java.util.Locale.ROOT, "%d:%02d", s / 60, s % 60)
}

/** Which colour a word or title is drawn in. */
enum class Tint { GOLD, FLOSS, RINSE, OUTSIDE, CHEWING, INSIDE, LAVENDER }

/** What the mouth shows (twin of Swift `MouthMap.Mode`). */
sealed interface MouthMode {
    data class Brushing(val quadrant: BrushQuadrant, val surface: BrushSurface, val doneMask: Int, val next: BrushQuadrant?) : MouthMode
    data class Floss(val upper: Boolean, val contact: Int) : MouthMode
    data class Rinse(val step: Int) : MouthMode
    data object Clean : MouthMode
}

/** The reward as drawn ("+100 F⁻", a star for a stamp, a check when nothing more could be earned). */
data class Reward(val ions: String?, val star: Boolean, val check: Boolean) {
    companion object {
        fun of(ack: WatchBrushAck): Reward = Reward(
            ions = if (ack.ionsAwarded > 0) "+${ack.ionsAwarded} F⁻" else null,
            star = ack.stampAwarded,
            check = ack.ionsAwarded == 0 && !ack.stampAwarded,
        )

        /** The reward in words, the phone's own names for it: "+100 Fluoride Ions", "Habit Stamp". */
        fun spoken(ack: WatchBrushAck, lang: CoachLanguage): List<String> {
            val parts = mutableListOf<String>()
            if (ack.ionsAwarded > 0) parts += "+${ack.ionsAwarded} " + WatchCopy.word(WatchWord.IONS, lang)
            if (ack.stampAwarded) parts += WatchCopy.word(WatchWord.HABIT_STAMP, lang)
            return parts
        }
    }
}

/** Ready: the smile, 2:00, what comes next, and Start (or Resume). */
data class ReadyModel(
    val time: String,
    val timeSpoken: String,
    val showRinse: Boolean,
    val button: String,
    val action: FaceAction,
    /** "Install MouthLife on your phone", when a phone is in reach without the app (§3.1). */
    val installLine: String?,
    /** "Last brush" and the reward the phone paid for it, kept on the watch (§3.4). */
    val lastBrushTitle: String?,
    val lastBrushReward: Reward?,
    val lastBrushSpoken: String?,
) {
    companion object {
        fun of(state: WatchFaceState): ReadyModel {
            val lang = state.language
            val last = state.lastResult
            val lastTitle = last?.let { WatchCopy.word(WearWord.LAST_BRUSH, lang) }
            return ReadyModel(
                time = "2:00",
                timeSpoken = WatchCopy.word(WatchWord.BRUSH, lang) + " 2:00",
                showRinse = state.includeRinse,
                button = WatchCopy.word(if (state.canResume) WatchWord.KEEP_GOING else WatchWord.START, lang),
                action = if (state.canResume) FaceAction.RESUME else FaceAction.START,
                installLine = if (state.phone == PhoneLink.NO_APP) WatchCopy.word(WearWord.INSTALL_ON_PHONE, lang) else null,
                lastBrushTitle = lastTitle,
                lastBrushReward = last?.let { Reward.of(it) },
                lastBrushSpoken = last?.let { ack ->
                    val words = Reward.spoken(ack, lang).ifEmpty { listOf(WatchCopy.word(WatchWord.SENT, lang)) }
                    "$lastTitle: " + words.joinToString(", ")
                },
            )
        }
    }
}

/** The row under the mouth: one big word, or the Start / Resume button. */
sealed interface ActiveBottom {
    /** A Start card: floss or rinse waits for this tap, never starting by itself (owner, §1). */
    data class StartButton(val label: String, val spoken: String) : ActiveBottom
    data class ResumeButton(val label: String) : ActiveBottom
    data class Word(val text: String, val tint: Tint) : ActiveBottom
}

/** The running face: brushing, flossing or rinsing, or a Start card before floss or rinse. */
data class ActiveModel(
    val clock: String,
    val quarter: String?,
    val paused: Boolean,
    /** "Brush" / "Floss" / "Rinse" with its picture: a title, never a button (§2.1). */
    val title: WatchWord?,
    val titleText: String?,
    val titleTint: Tint,
    val bottom: ActiveBottom,
    val moreLabel: String,
    val countdown: Int?,
    val progress: Float,
    /** One line for TalkBack: where and how to brush, and the time left. */
    val spoken: String,
    /**
     * What TalkBack announces when it changes (a polite live region): [spoken] without the time,
     * which changes every second and must not be read over the voice coach (§7).
     */
    val cue: String,
    /**
     * The time left, read when the timer is touched, only while it stands still ("Pause, 1:46"
     * paused, "0:45" on a Start card). Null while it runs: TalkBack reads every change to the node
     * it has focus on, and after a double tap on Start that is the timer, so a running clock would be
     * read second by second over the voice coach (§7; found on Wear OS 6 in W6).
     */
    val timeSpoken: String?,
    val mouth: MouthMode,
    val zoomed: Boolean,
    val brushTooth: Int?,
    val awaitingStart: Boolean,
    val stage: WatchRitualStage,
    val floss: FlossPosition?,
) {
    /** Where the floss pick is: the arch and the gap (0 back right ... 12 back left). */
    data class FlossPosition(val upper: Boolean, val contact: Int)

    companion object {
        fun of(state: WatchFaceState): ActiveModel {
            val r = requireNotNull(state.ritual) { "the running face needs a ritual" }
            val p = r.phase
            val lang = state.language
            val title = stageTitle(r)
            val time = clock(r.remainingSec)
            val bottom = when {
                r.awaitingStart -> {
                    val word = WatchCopy.word(if (r.stage == WatchRitualStage.RINSE) WatchWord.RINSE else WatchWord.FLOSS, lang)
                    ActiveBottom.StartButton(word, WatchCopy.word(WatchWord.START, lang) + ", " + word)
                }
                r.paused -> ActiveBottom.ResumeButton(WatchCopy.word(WatchWord.RESUME, lang))
                else -> ActiveBottom.Word(bigWord(r, p, lang), wordTint(r, p))
            }
            val pausePrefix = if (r.paused) WatchCopy.word(WatchWord.PAUSE, lang) + ", " else ""
            val cue = pausePrefix + spoken(r, p, lang)
            return ActiveModel(
                clock = time,
                quarter = if (r.stage == WatchRitualStage.BRUSHING) "${p.quadrant.ordinal + 1}/4" else null,
                paused = r.paused,
                title = title,
                titleText = title?.let { WatchCopy.word(it, lang) },
                titleTint = when (title) {
                    WatchWord.FLOSS -> Tint.FLOSS
                    WatchWord.RINSE -> Tint.RINSE
                    else -> Tint.GOLD
                },
                bottom = bottom,
                moreLabel = WatchCopy.word(WatchWord.MORE, lang),
                countdown = r.countdownDigit,
                progress = min(1.0, r.stageElapsed / max(1.0, r.stageLength)).toFloat(),
                spoken = "$cue, $time",
                cue = cue,
                timeSpoken = if (r.paused || r.awaitingStart) pausePrefix + time else null,
                mouth = mouthMode(r, p),
                zoomed = zoomedIn(r),
                brushTooth = if (r.stage == WatchRitualStage.BRUSHING) toothAtSurfaceSecond(p.phaseElapsedSec) else null,
                awaitingStart = r.awaitingStart,
                stage = r.stage,
                floss = if (r.stage == WatchRitualStage.FLOSS) FlossPosition(p.flossIsUpper, p.flossContactIndex) else null,
            )
        }

        /** The first moments of each stage (and its whole Start card) show its name, so floss never just "starts". */
        fun stageTitle(r: WatchRitual): WatchWord? {
            if (r.paused || r.stageElapsed >= 2.5) return null
            return when (r.stage) {
                WatchRitualStage.BRUSHING -> WatchWord.BRUSH
                WatchRitualStage.FLOSS -> WatchWord.FLOSS
                WatchRitualStage.RINSE -> WatchWord.RINSE
                WatchRitualStage.DONE -> null
            }
        }

        /**
         * Close on the teeth being brushed, pulled back to the whole mouth for each new quarter: from
         * the quarter's last 3-2-1 to 2 s into the next. Back while paused, for floss and the rinse.
         */
        fun zoomedIn(r: WatchRitual): Boolean {
            if (r.paused || r.stage != WatchRitualStage.BRUSHING) return false
            val quarter = WatchRitual.BRUSH_SEC / 4
            val t = r.stageElapsed % quarter
            return t >= 2 && t < quarter - 3
        }

        /** While pulled back before a new quarter, the next one gets a faint "here next" outline. */
        fun nextQuarter(r: WatchRitual, p: BrushPhaseState): BrushQuadrant? {
            if (r.stage != WatchRitualStage.BRUSHING || r.paused) return null
            val quarter = WatchRitual.BRUSH_SEC / 4
            if (r.stageElapsed % quarter < quarter - 3) return null
            return BrushQuadrant.entries.getOrNull(p.quadrant.ordinal + 1)
        }

        /** The brush's tooth: one a second through each 10 s surface, front to back molar and part way back. */
        fun toothAtSurfaceSecond(t: Double): Int {
            val k = min(9, max(0, t.toInt()))
            return if (k < 7) k else 12 - k
        }

        private fun mouthMode(r: WatchRitual, p: BrushPhaseState): MouthMode = when (r.stage) {
            WatchRitualStage.BRUSHING -> MouthMode.Brushing(p.quadrant, p.surface, p.completedQuadrantsMask, nextQuarter(r, p))
            WatchRitualStage.FLOSS -> MouthMode.Floss(p.flossIsUpper, p.flossContactIndex)
            WatchRitualStage.RINSE -> MouthMode.Rinse(p.mouthwashStepIndex)
            WatchRitualStage.DONE -> MouthMode.Clean
        }

        private fun bigWord(r: WatchRitual, p: BrushPhaseState, lang: CoachLanguage): String = when (r.stage) {
            WatchRitualStage.BRUSHING -> WatchCopy.surface(p.surface, lang)
            WatchRitualStage.FLOSS -> WatchCopy.word(if (p.flossIsUpper) WatchWord.TOP else WatchWord.BOTTOM, lang)
            WatchRitualStage.RINSE -> WatchCopy.rinseStep(p.mouthwashStepIndex, lang)
            WatchRitualStage.DONE -> WatchCopy.word(WatchWord.DONE, lang)
        }

        private fun wordTint(r: WatchRitual, p: BrushPhaseState): Tint = when (r.stage) {
            WatchRitualStage.BRUSHING -> when (p.surface) {
                BrushSurface.OUTER_CHEEK -> Tint.OUTSIDE
                BrushSurface.CHEWING_GROOVES -> Tint.CHEWING
                BrushSurface.INNER_TONGUE -> Tint.INSIDE
            }
            WatchRitualStage.FLOSS, WatchRitualStage.DONE -> Tint.GOLD
            WatchRitualStage.RINSE -> Tint.RINSE
        }

        private fun spoken(r: WatchRitual, p: BrushPhaseState, lang: CoachLanguage): String = when (r.stage) {
            WatchRitualStage.BRUSHING -> WatchCopy.brushingAccessibility(p.quadrant, p.surface, lang)
            WatchRitualStage.FLOSS -> WatchCopy.word(WatchWord.FLOSS, lang) + ", " + WatchCopy.word(if (p.flossIsUpper) WatchWord.TOP else WatchWord.BOTTOM, lang)
            WatchRitualStage.RINSE -> WatchCopy.word(WatchWord.RINSE, lang) + ", " + WatchCopy.rinseStep(p.mouthwashStepIndex, lang)
            WatchRitualStage.DONE -> WatchCopy.word(WatchWord.DONE, lang)
        }
    }
}

enum class ButtonStyle { GOLD, TILE, DANGER }

data class ControlButton(val label: String, val style: ButtonStyle, val action: FaceAction)

/**
 * The controls under "⋯": Pause or Resume, early Floss, Done and Skip, End, and back to the face.
 * Done, Floss, Skip and End ask for a second tap ("Tap again"), so a splash never ends a brush.
 */
data class ControlsModel(val buttons: List<ControlButton>, val closeSpoken: String) {
    companion object {
        fun of(state: WatchFaceState): ControlsModel {
            val lang = state.language
            val r = state.ritual
            val paused = r?.paused ?: false
            val stage = r?.stage ?: WatchRitualStage.BRUSHING
            // on a Start card nothing runs: no Pause, no Done (Start is on the face; Skip and End stay)
            val waiting = r?.awaitingStart ?: false
            fun label(word: WatchWord, arm: WatchArm) = WatchCopy.word(if (state.armed == arm) WatchWord.TAP_AGAIN else word, lang)
            val buttons = mutableListOf<ControlButton>()
            if (!waiting) buttons += ControlButton(WatchCopy.word(if (paused) WatchWord.RESUME else WatchWord.PAUSE, lang), ButtonStyle.TILE, FaceAction.TOGGLE_PAUSE)
            // while brushing, a deliberate two-tap "Floss" moves on early; Done and Skip are for floss and rinse
            if (stage == WatchRitualStage.BRUSHING && !paused) buttons += ControlButton(label(WatchWord.FLOSS, WatchArm.FLOSS), ButtonStyle.TILE, FaceAction.TAP_FLOSS)
            if (stage == WatchRitualStage.FLOSS || stage == WatchRitualStage.RINSE) {
                if (!waiting) buttons += ControlButton(label(WatchWord.DONE, WatchArm.NEXT), ButtonStyle.GOLD, FaceAction.TAP_NEXT)
                buttons += ControlButton(label(WatchWord.SKIP, WatchArm.SKIP), ButtonStyle.TILE, FaceAction.TAP_SKIP)
            }
            buttons += ControlButton(label(WatchWord.END, WatchArm.END), ButtonStyle.DANGER, FaceAction.TAP_END)
            // the close button goes back to the running stage; the table has no word "Close", so it is
            // read as the stage it returns to
            val back = when (stage) {
                WatchRitualStage.FLOSS -> WatchWord.FLOSS
                WatchRitualStage.RINSE -> WatchWord.RINSE
                else -> WatchWord.BRUSH
            }
            return ControlsModel(buttons, WatchCopy.word(back, lang))
        }
    }
}

/** A line under the reward: the status, or "All clean!" after a rinse. */
data class DoneLine(val text: String, val clean: Boolean)

/** Done (§2.2): the smile, "Done!" / "Good try!", the reward, the status line, OK. */
data class DoneModel(
    val title: String,
    val fullBrush: Boolean,
    val reward: Reward?,
    val lines: List<DoneLine>,
    /** What TalkBack reads after the title, in words: "+100 Fluoride Ions, Habit Stamp, Sent". */
    val spoken: String,
    val ok: String,
) {
    companion object {
        fun of(state: WatchFaceState): DoneModel {
            val lang = state.language
            val full = state.ritual?.fullBrush ?: true
            val ack = state.ack
            val lines = lines(state).map { DoneLine(it.first, it.second) }
            val spoken = (ack?.let { Reward.spoken(it, lang) } ?: emptyList()) + lines.map { it.text }
            return DoneModel(
                title = WatchCopy.word(if (full) WatchWord.DONE else WatchWord.GOOD_TRY, lang),
                fullBrush = full,
                reward = ack?.let { Reward.of(it) },
                lines = lines,
                spoken = spoken.joinToString(", "),
                ok = "OK",
            )
        }

        /**
         * The lines under the smile and the reward, in order. The phone's answer wins ("Sent"), then
         * "Sending to phone" while it is on its way, else "Saved on watch". After a rinse "All clean!"
         * closes the face; once the reward is shown it takes the place of "Sent".
         */
        private fun lines(state: WatchFaceState): List<Pair<String, Boolean>> {
            val lang = state.language
            val rinsed = state.ritual?.rinseOutcome?.earnsBonus ?: false
            val clean = WatchCopy.word(WatchWord.ALL_CLEAN, lang) to true
            if (state.ack != null) return listOf(if (rinsed) clean else WatchCopy.word(WatchWord.SENT, lang) to false)
            val status = if (state.syncPending) WatchCopy.word(WearWord.SENDING_TO_PHONE, lang) else WatchCopy.word(WatchWord.SAVED_ON_WATCH, lang)
            return if (rinsed) listOf(status to false, clean) else listOf(status to false)
        }
    }
}
