package org.mouthlife.plaque.wear.ritual

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** The phone's stage names for the shared timeline (Swift `PacerStage`). */
enum class PacerStage(val raw: String) {
    BRUSHING("brushing"), FLOSS_BONUS("flossBonus"), MOUTHWASH_BONUS("mouthwashBonus");

    companion object {
        fun fromRaw(raw: String): PacerStage = entries.first { it.raw == raw }
    }
}

/**
 * The four quarters, body-locked. In the mirror view the wearer's right (`UPPER_RIGHT`,
 * `LOWER_RIGHT`) is on screen-right (AGENTS invariant 2). Ordinal = Swift raw value.
 */
enum class BrushQuadrant {
    UPPER_RIGHT, UPPER_LEFT, LOWER_LEFT, LOWER_RIGHT;

    val isUpper: Boolean get() = this == UPPER_RIGHT || this == UPPER_LEFT
    val isPatientRight: Boolean get() = this == UPPER_RIGHT || this == LOWER_RIGHT
}

/** The three surfaces of each 30-second quarter. Ordinal = Swift raw value. */
enum class BrushSurface { OUTER_CHEEK, CHEWING_GROOVES, INNER_TONGUE }

/**
 * Twin of Swift `BrushPhaseState`: where the shared timeline is (quarter, surface, 3-2-1 pip, floss
 * contact, rinse step). Pure arithmetic, line for line, so both watches show the same moment.
 */
data class BrushPhaseState(
    val stage: PacerStage,
    val quadrant: BrushQuadrant,
    val surface: BrushSurface,
    val phaseIndex12: Int,
    val phaseElapsedSec: Double,
    val phaseDurationSec: Double,
    val countdownPip: Int?,
    val preEcho01: Float,
    val upcomingQuadrantIndex: Int,
    val completedQuadrantsMask: Int,
    val flossIsUpper: Boolean,
    val flossContactIndex: Int,
    val flossStepIndex: Int,
    val mouthwashStepIndex: Int,
    val mouthwashProgress01: Float,
) {
    companion object {
        fun evaluate(
            elapsedSec: Double,
            stage: PacerStage,
            mouthwashDurationSec: Double = WatchTimings.RINSE_SEC_DEFAULT,
        ): BrushPhaseState = when (stage) {
            PacerStage.MOUTHWASH_BONUS -> {
                val mwStart = WatchTimings.BRUSH_SEC + WatchTimings.FLOSS_SEC
                val mwTotal = max(6.0, mouthwashDurationSec)
                val mwElapsed = min(mwTotal - 0.001, max(0.0, elapsedSec - mwStart))
                val prog01 = min(1.0, max(0.0, mwElapsed / mwTotal)).toFloat()
                val subDur = mwTotal / 3.0
                val stepIdx = min(2, max(0, floor(mwElapsed / subDur).toInt()))
                val subElapsed = mwElapsed - stepIdx.toDouble() * subDur
                val remInSub = max(0.0, subDur - subElapsed)
                val pip = if (remInSub <= 3.0 && remInSub > 0.05) max(1, min(3, ceil(remInSub).toInt())) else null
                val sloshRight = sin(mwElapsed * 2.4) >= 0
                BrushPhaseState(
                    stage = PacerStage.MOUTHWASH_BONUS,
                    quadrant = if (sloshRight) BrushQuadrant.UPPER_RIGHT else BrushQuadrant.UPPER_LEFT,
                    surface = BrushSurface.OUTER_CHEEK,
                    phaseIndex12 = 14 + stepIdx,
                    phaseElapsedSec = subElapsed,
                    phaseDurationSec = subDur,
                    countdownPip = pip,
                    preEcho01 = prog01,
                    upcomingQuadrantIndex = -1,
                    completedQuadrantsMask = 0b1111,
                    flossIsUpper = true,
                    flossContactIndex = 0,
                    flossStepIndex = 0,
                    mouthwashStepIndex = stepIdx,
                    mouthwashProgress01 = prog01,
                )
            }
            PacerStage.FLOSS_BONUS -> {
                val flossElapsed = max(0.0, elapsedSec - WatchTimings.BRUSH_SEC)
                val bonusTotal = max(2.0, WatchTimings.FLOSS_SEC)
                val halfDur = bonusTotal * 0.5
                val isUpper = flossElapsed < halfDur
                val archElapsed = if (isUpper) flossElapsed else min(halfDur, flossElapsed - halfDur)
                val halfNorm = min(0.999, max(0.0, archElapsed / halfDur))
                val contactProg = min(12.999, max(0.0, halfNorm * 13.0))
                val cIdx = min(12, max(0, floor(contactProg).toInt()))
                val gapFrac = contactProg - cIdx.toDouble()
                val stepIdx = when {
                    gapFrac < 0.30 -> 0
                    gapFrac < 0.65 -> 1
                    else -> 2
                }
                val remInHalf = max(0.0, halfDur - archElapsed)
                val pip = if (remInHalf <= 3.0 && remInHalf > 0.05) max(1, min(3, ceil(remInHalf).toInt())) else null
                val preEcho = if (remInHalf < 0.85) min(1.0, max(0.0, (0.85 - remInHalf) / 0.85)).toFloat() else 0f
                val activeQuad = if (isUpper) {
                    if (cIdx < 6) BrushQuadrant.UPPER_RIGHT else BrushQuadrant.UPPER_LEFT
                } else {
                    if (cIdx < 6) BrushQuadrant.LOWER_RIGHT else BrushQuadrant.LOWER_LEFT
                }
                BrushPhaseState(
                    stage = PacerStage.FLOSS_BONUS,
                    quadrant = activeQuad,
                    surface = BrushSurface.OUTER_CHEEK,
                    phaseIndex12 = if (isUpper) 12 else 13,
                    phaseElapsedSec = archElapsed,
                    phaseDurationSec = halfDur,
                    countdownPip = pip,
                    preEcho01 = preEcho,
                    upcomingQuadrantIndex = -1,
                    completedQuadrantsMask = 0b1111,
                    flossIsUpper = isUpper,
                    flossContactIndex = cIdx,
                    flossStepIndex = stepIdx,
                    mouthwashStepIndex = 0,
                    mouthwashProgress01 = 0f,
                )
            }
            PacerStage.BRUSHING -> {
                val clamped = min(WatchTimings.BRUSH_SEC - 0.001, max(0.0, elapsedSec))
                val qRaw = min(3, max(0, (clamped / 30.0).toInt()))
                val qElapsed = clamped - qRaw.toDouble() * 30.0
                val sRaw = min(2, max(0, (qElapsed / 10.0).toInt()))
                val sElapsed = qElapsed - sRaw.toDouble() * 10.0
                val remSurface = max(0.0, 10.0 - sElapsed)
                val pip = if (remSurface <= 3.0 && remSurface > 0.05) max(1, min(3, ceil(remSurface).toInt())) else null
                val preEcho = if (remSurface < 0.85) min(1.0, max(0.0, (0.85 - remSurface) / 0.85)).toFloat() else 0f
                val upcomingQuad = if (sRaw == 2 && remSurface < 0.85 && qRaw < 3) qRaw + 1 else -1
                var completedMask = 0
                for (i in 0 until qRaw) completedMask = completedMask or (1 shl i)
                BrushPhaseState(
                    stage = PacerStage.BRUSHING,
                    quadrant = BrushQuadrant.entries[qRaw],
                    surface = BrushSurface.entries[sRaw],
                    phaseIndex12 = qRaw * 3 + sRaw,
                    phaseElapsedSec = sElapsed,
                    phaseDurationSec = 10.0,
                    countdownPip = pip,
                    preEcho01 = preEcho,
                    upcomingQuadrantIndex = upcomingQuad,
                    completedQuadrantsMask = completedMask,
                    flossIsUpper = true,
                    flossContactIndex = 0,
                    flossStepIndex = 0,
                    mouthwashStepIndex = 0,
                    mouthwashProgress01 = 0f,
                )
            }
        }
    }
}
