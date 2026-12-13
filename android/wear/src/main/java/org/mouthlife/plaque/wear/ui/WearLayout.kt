package org.mouthlife.plaque.wear.ui

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

// Where each piece of a face goes, worked out from the screen (round or square, its size in dp) and
// the font scale, as the Apple Watch faces are sized from the screen width (`WatchDoneLayout`). Kept
// as numbers so the §2 and §7 rules are checked directly (WearLayoutTest), not only by eye.

/**
 * The largest font scale Wear OS's own settings offer (Settings, Display, Font size), the size the
 * faces are checked at besides 1.0 (docs/wearos-plan.md §6.3, §7).
 */
const val LARGEST_FONT_SCALE = 1.24f

/** The smallest a word may shrink to fit its line before it wraps (§7). */
const val MIN_TEXT_SCALE = 0.6f

/**
 * The smallest essential text is ever drawn (dp, which is sp at font scale 1.0): Google's Wear OS
 * quality guideline WO-V14 asks for 12 sp. On the smallest watches 0.6 of the Start / Resume pill's
 * size is less than that, so the floor is whichever is larger.
 */
const val MIN_TEXT_DP = 12f

/**
 * The smallest [sizeDp] may shrink to fit: [minScale] of it, never under [MIN_TEXT_DP] (WO-V14),
 * and never above [sizeDp] itself (text drawn smaller than 12 dp by design does not grow).
 */
fun textFloor(sizeDp: Float, minScale: Float = MIN_TEXT_SCALE): Float = min(sizeDp, max(sizeDp * minScale, MIN_TEXT_DP))

/** A finger's size: every target is at least this big (§7). */
const val MIN_TARGET_DP = 48f

/** A rectangle in dp, with the corner radius it is drawn with. */
data class DpBox(val left: Float, val top: Float, val right: Float, val bottom: Float, val corner: Float = 0f) {
    val width: Float get() = right - left
    val height: Float get() = bottom - top
    val centerX: Float get() = (left + right) / 2
}

/** A watch screen in dp: round or square (docs/wearos-plan.md §6.3 sizes). */
data class WearScreen(val widthDp: Float, val heightDp: Float, val round: Boolean) {
    /** The smaller side: every size on a face is a share of it. */
    val unit: Float get() = min(widthDp, heightDp)

    /** Whether [box] (with its rounded corners) is wholly on the glass. */
    fun contains(box: DpBox, tolerance: Float = 0.5f): Boolean {
        if (box.left < -tolerance || box.top < -tolerance || box.right > widthDp + tolerance || box.bottom > heightDp + tolerance) return false
        if (!round) return true
        val cx = widthDp / 2
        val cy = heightDp / 2
        val r = unit / 2
        val c = min(box.corner, min(box.width, box.height) / 2)
        for (x in listOf(box.left + c, box.right - c)) {
            for (y in listOf(box.top + c, box.bottom - c)) {
                if (hypot(x - cx, y - cy) + c > r + tolerance) return false
            }
        }
        return true
    }

    /**
     * How wide the glass is all the way across the band from [top] to [bottom] (dp, screen y),
     * keeping [inset] from its edge: on a round screen, the chord at the band's end farther from
     * the centre (0 where the band leaves the circle); on a square one, the width.
     */
    fun glassWidth(top: Float, bottom: Float, inset: Float = 0f): Float {
        if (!round) return max(0f, widthDp - 2 * inset)
        val r = unit / 2 - inset
        val cy = heightDp / 2
        val dy = max(abs(top - cy), abs(bottom - cy))
        return if (dy >= r) 0f else 2 * sqrt(r * r - dy * dy)
    }

    companion object {
        val SMALL_ROUND = WearScreen(192f, 192f, true)
        val LARGE_ROUND = WearScreen(227f, 227f, true)
        val SQUARE = WearScreen(180f, 180f, false)
        val ALL = listOf(SMALL_ROUND, LARGE_ROUND, SQUARE)
    }
}

/** The height kept at the top for the system clock (Wear OS `TimeText`); nothing scrolls under it. */
fun clockRow(screen: WearScreen): Float = if (screen.round) max(22f, 0.12f * screen.unit) else max(20f, 0.11f * screen.unit)

/**
 * The running face's pieces, top to bottom: the clock's row, the stage time (and "1/4"), the mouth,
 * the progress bar, then one row with the big word (or Start / Resume) and "⋯". The running face does
 * not scroll (wet hands), so on a round screen the row sits where the glass is still wide enough.
 * Sizes do not follow the font scale (they are already large), as on the Apple Watch.
 */
data class ActiveLayout(
    val clockRow: Float,
    val timer: DpBox,
    val timerSize: Float,
    val quarterSize: Float,
    val mouth: DpBox,
    val bar: DpBox,
    val word: DpBox,
    val more: DpBox,
    val wordSize: Float,
    val titleSize: Float,
    val countdownSize: Float,
) {
    companion object {
        fun of(screen: WearScreen): ActiveLayout {
            val w = screen.widthDp
            val h = screen.heightDp
            val u = screen.unit
            val clock = clockRow(screen)
            val timerH = 0.125f * u
            val timer = if (screen.round) {
                DpBox(w / 2 - 0.27f * u, clock, w / 2 + 0.27f * u, clock + timerH)
            } else {
                DpBox(0.05f * u, clock, w - 0.05f * u, clock + timerH)
            }
            val rowH = max(MIN_TARGET_DP, 0.24f * u)
            // on a round screen the row is a pill with round ends, as wide as the glass allows there
            val corner = if (screen.round) rowH / 2 else max(12f, 0.07f * u)
            val (rowLeft, rowRight, rowBottom) = if (screen.round) {
                Triple(w / 2 - 0.37f * u, w / 2 + 0.37f * u, h - 0.12f * u)
            } else {
                Triple(0.04f * u, w - 0.04f * u, h - 0.03f * u)
            }
            val rowTop = rowBottom - rowH
            val gap = 0.03f * u
            val more = DpBox(rowRight - rowH, rowTop, rowRight, rowBottom, corner)
            val word = DpBox(rowLeft, rowTop, more.left - gap, rowBottom, corner)
            val barH = max(4f, 0.025f * u)
            val barBottom = rowTop - 0.035f * u
            val barHalf = if (screen.round) 0.3f * u else w / 2 - 0.06f * u
            val bar = DpBox(w / 2 - barHalf, barBottom - barH, w / 2 + barHalf, barBottom, barH / 2)
            val mouthHalf = if (screen.round) 0.43f * u else w / 2
            val mouth = DpBox(w / 2 - mouthHalf, timer.bottom, w / 2 + mouthHalf, bar.top - 0.015f * u)
            return ActiveLayout(
                clockRow = clock,
                timer = timer,
                timerSize = 0.105f * u,
                quarterSize = 0.075f * u,
                mouth = mouth,
                bar = bar,
                word = word,
                more = more,
                wordSize = 0.12f * u,
                titleSize = 0.15f * u,
                countdownSize = 0.22f * u,
            )
        }
    }
}

/** Ready's Start along the bottom edge: on a round screen its bottom follows the glass (Wear OS's edge button). */
fun edgeButton(screen: WearScreen): DpBox {
    val u = screen.unit
    val h = max(MIN_TARGET_DP, 0.25f * u)
    return if (screen.round) DpBox(0f, screen.heightDp - h, screen.widthDp, screen.heightDp, h / 2) else DpBox(0.04f * u, screen.heightDp - h, screen.widthDp - 0.04f * u, screen.heightDp, 0.1f * u)
}

/**
 * The Done face's sizes (§2.2), from the screen and the font scale; sizes are in dp, after scaling.
 *
 * Under the clock's row (nothing scrolls under the time) the face is one column: the smile (70% of
 * the width), "Done!" / "Good try!", the reward (the largest words, about w * 0.18, not growing with
 * the text size so "+100 F⁻ ★" stays on one line), the status line (never below w * 0.10, room for
 * two lines), "All clean!", and OK, a full-width button at the bottom. When the pieces do not fit
 * (on a watch they rarely do: a 192 dp circle holds far less than the Apple Watch's 41 mm
 * rectangle), the column scrolls with OK last, rather than any word shrinking, and the first screen
 * keeps the smile, the title and the reward. On a round screen that first screen shows whole pieces
 * only, each inside the glass where it sits ([FoldColumn], W3c): the smile shrinks (no smaller than
 * [smileMinWidth]) to keep the title and the reward clear of the curve, or to make room for one more
 * whole piece, then the reward's number (to 0.8, and only where it would otherwise be cut, as far as
 * 0.6); a status line or OK that would be cut by the glass
 * or the bottom edge starts below the first screen.
 */
data class DoneLayout(
    val clockRow: Float,
    val viewport: DpBox,
    val smileWidth: Float,
    val smileHeight: Float,
    /**
     * The smallest the smile shrinks to on a round screen, so the title and the reward stay inside
     * the glass on the first screen (W3c): half the width, the first Apple build's size.
     */
    val smileMinWidth: Float,
    val titleSize: Float,
    val rewardSize: Float,
    val statusSize: Float,
    val okWidth: Float,
    val okHeight: Float,
    val okSize: Float,
    /** Room under OK at the end of the column, so a round screen's glass never cuts its ends. */
    val okBottom: Float,
    val padding: Float,
    val gap: Float,
    /** How far words keep from the round glass's edge (dp). */
    val textInset: Float,
) {
    /** Where OK lies once the column is scrolled to its end (or when everything fits). */
    val okAtEnd: DpBox
        get() = DpBox(
            viewport.centerX - okWidth / 2, viewport.bottom - okBottom - okHeight,
            viewport.centerX + okWidth / 2, viewport.bottom - okBottom, okHeight / 2,
        )

    companion object {
        /** The smile's frame, width to height, as on the Apple Watch's Done face. */
        const val SMILE_ASPECT = 1.85f

        fun of(screen: WearScreen, fontScale: Float): DoneLayout {
            val w = screen.widthDp
            val h = screen.heightDp
            val u = screen.unit
            val s = fontScale
            val clock = clockRow(screen)
            val smileWidth = 0.7f * u
            return DoneLayout(
                clockRow = clock,
                viewport = DpBox(0f, clock, w, h),
                smileWidth = smileWidth,
                smileHeight = smileWidth / SMILE_ASPECT,
                smileMinWidth = if (screen.round) 0.5f * u else smileWidth,
                titleSize = 0.12f * u * s,
                rewardSize = 0.18f * u * min(s, 1f),
                statusSize = max(0.10f * u, 0.105f * u * s),
                okWidth = if (screen.round) 0.7f * u else w - 0.1f * u,
                okHeight = max(MIN_TARGET_DP, 0.24f * u),
                okSize = max(16f, 0.11f * u) * min(s, 1.2f),
                okBottom = if (screen.round) 0.09f * u else 0.03f * u,
                padding = if (screen.round) 0.1f * u else 0.05f * u,
                gap = 0.02f * u,
                textInset = if (screen.round) 0.01f * u else 0f,
            )
        }
    }
}
