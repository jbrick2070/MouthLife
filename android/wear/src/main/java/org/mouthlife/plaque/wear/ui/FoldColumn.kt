package org.mouthlife.plaque.wear.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// The scrolling faces' one column (Ready, Done, the controls), laid out so that its first, unscrolled
// screen shows only whole pieces: nothing half under the round glass, nothing half behind Ready's
// edge button, nothing cut by the edge of the scrolling part (W3c). A piece that would be cut there
// starts below the first screen instead, with everything after it, and is reached by scrolling, as
// the rest of the column is. When nothing needs to move, the pieces sit exactly where a Compose
// Column with the same padding and spacing puts them.

/** What a piece of a [FoldColumn] is to the first screen. */
internal enum class PieceRole {
    /** The smile: shrinks (no smaller than [Piece.minWidth], else out of sight when [Piece.hide]) so the pieces that stay fit. */
    PICTURE,

    /** A picture that steps aside when, even without the smile, the pieces that stay do not fit. */
    EXTRA,

    /** Stays on the first screen: the smile shrinks to make room for it, then the extras step aside. */
    STAY,

    /** On the first screen when it fits there whole; else it, and everything after it, starts below. */
    FOLD,

    /** Done's OK: at the bottom of the first screen when it fits under the rest, else last, below it. */
    BOTTOM,
}

/** What must fit across the glass where a piece sits: its one line, its longest word, or its whole box. */
internal enum class PieceFit { LINE, WORDS, BOX, NONE }

/**
 * One piece of a [FoldColumn], given through `Modifier.layoutId`. Sizes in dp.
 *
 * @property text words the first screen must show whole, away from the faded edges ([Fold.firstTop],
 *   [Fold.firstBottom]); a picture only has to be inside the scrolling part.
 * @property corner a [PieceFit.BOX] piece's corner radius, for whether its box is on the glass.
 * @property fullWidth measured and centred across the whole column, not inside its side padding.
 * @property group pieces with the same non-zero group are centred together, as one column of them
 *   would be (Done's reward and status lines), so their pixels match that column's.
 */
internal data class Piece(
    val role: PieceRole,
    val fit: PieceFit = PieceFit.NONE,
    val text: Boolean = false,
    val minWidth: Float = 0f,
    val maxWidth: Float = 0f,
    val maxHeight: Float = 0f,
    val hide: Boolean = false,
    val corner: Float = 0f,
    val fullWidth: Boolean = false,
    val group: Int = 0,
)

/**
 * How a [FoldColumn] is laid out. Lengths in dp; [top] is the screen's y of the column's top when
 * it is not scrolled, and [firstTop] / [firstBottom] are column-local: on the first screen, words
 * lie between them (below the fade under the clock, above the fade or the edge button at the bottom).
 */
internal data class Fold(
    val screen: WearScreen,
    val top: Float,
    val minHeight: Float,
    val firstTop: Float,
    val firstBottom: Float,
    val padH: Float,
    val padTop: Float,
    val padBottom: Float,
    val spacing: Float,
    /** The first screen's pieces are centred in the column when there is room (Ready). */
    val center: Boolean,
    /** Each piece is no wider than the round glass where it sits on the first screen (round Done). */
    val glass: Boolean,
    /** Pieces that would be cut on the first screen start below it instead. */
    val fold: Boolean,
    /** Kept clear of the glass's edge by [glass] pieces. */
    val inset: Float = 0f,
)

@Composable
internal fun FoldColumn(fold: Fold, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Layout(content, modifier) { measurables, constraints ->
        val d = density
        fun px(dp: Float) = dp.dp.roundToPx()
        val w = constraints.maxWidth
        val padL = px(fold.padH)
        val cw = max(0, w - 2 * padL)
        val padT = px(fold.padTop)
        val padB = px(fold.padBottom)
        val sp = px(fold.spacing)
        val minH = px(fold.minHeight)
        val firstTop = fold.firstTop * d
        val firstBottom = fold.firstBottom * d
        val pieces = measurables.map { it.layoutId as? Piece ?: Piece(PieceRole.FOLD) }
        val n = pieces.size
        val screen = fold.screen

        /** How wide the glass lets a piece be across a column-local band, in px. */
        fun glassAt(top: Int, bottom: Int): Int =
            if (!fold.glass) cw
            else min(cw, floor(screen.glassWidth(fold.top + top / d, fold.top + bottom / d, fold.inset) * d).toInt())

        // without the glass every width is the column's: measure once, up front, as a Column would
        val early: List<Placeable?> = if (fold.glass) List(n) { null } else measurables.mapIndexed { i, m ->
            when (pieces[i].role) {
                PieceRole.PICTURE -> null
                else -> m.measure(Constraints(maxWidth = if (pieces[i].fullWidth) w else cw))
            }
        }

        val heightMemo = HashMap<Long, Int>()
        fun heightAt(i: Int, width: Int): Int = early[i]?.height
            ?: heightMemo.getOrPut(i.toLong() shl 32 or width.toLong()) { measurables[i].minIntrinsicHeight(width) }

        /** Whether piece [i], laid out at [y] with [width] x [h], is whole on the first screen. */
        fun onFirstScreen(i: Int, y: Int, width: Int, h: Int): Boolean {
            val p = pieces[i]
            if (y + h > (if (p.text) firstBottom else minH.toFloat()) + 0.5f) return false
            if (p.text && y < firstTop - 0.5f) return false
            return when (p.fit) {
                // (a piece wider than the column is already narrowed to it, wherever it sits)
                PieceFit.LINE -> !fold.glass || min(cw, measurables[i].maxIntrinsicWidth(Constraints.Infinity)) <= width
                PieceFit.WORDS -> !fold.glass || min(cw, measurables[i].minIntrinsicWidth(Constraints.Infinity)) <= width
                PieceFit.BOX -> {
                    if (!screen.round) return true
                    val bw = if (p.fullWidth) w else early[i]?.width ?: width
                    val left = (w - bw) / 2f / d
                    screen.contains(DpBox(left, fold.top + y / d, left + bw / d, fold.top + (y + h) / d, p.corner))
                }
                PieceFit.NONE -> true
            }
        }

        /** Where everything goes; [first] counts the pieces on the first screen, [ok] that every piece that stays is whole there. */
        class Plan(val widths: IntArray, val heights: IntArray, val ys: IntArray, val shown: BooleanArray, val height: Int, val ok: Boolean, val first: Int)

        fun picture(i: Int, width: Float): IntSize {
            val p = pieces[i]
            if (width <= 0f) return IntSize.Zero
            val h = if (width >= p.maxWidth) p.maxHeight else p.maxHeight * width / p.maxWidth
            return IntSize(px(width), px(h))
        }

        // ---- top to bottom (Done, the controls): positions do not depend on what follows
        fun planDown(pictureWidth: Float, extras: Boolean): Plan {
            val widths = IntArray(n) { cw }
            val heights = IntArray(n)
            val ys = IntArray(n)
            val shown = BooleanArray(n) { true }
            var ok = true
            var folded = false
            var y = padT
            var any = false
            var bottom = -1
            var first = 0
            for (i in 0 until n) {
                val p = pieces[i]
                if (p.role == PieceRole.BOTTOM) { bottom = i; continue }
                if (p.role == PieceRole.EXTRA && !extras) { shown[i] = false; continue }
                var top = if (any) y + sp else y
                if (p.role == PieceRole.PICTURE) {
                    val s = picture(i, pictureWidth)
                    if (s.width == 0) { shown[i] = false; continue }
                    widths[i] = s.width
                    heights[i] = s.height
                } else if (fold.glass && !folded) {
                    // the glass narrows towards the bottom: a narrower piece may wrap taller, so settle it
                    var width = cw
                    var h = heightAt(i, width)
                    for (step in 0 until 4) {
                        val g = max(1, glassAt(top, top + h))
                        if (g >= width) break
                        width = g
                        h = heightAt(i, width)
                    }
                    widths[i] = width
                    heights[i] = h
                } else {
                    widths[i] = if (p.fullWidth) w else cw
                    heights[i] = heightAt(i, widths[i])
                }
                if (!folded && !onFirstScreen(i, top, widths[i], heights[i])) {
                    if (p.role == PieceRole.FOLD && fold.fold) {
                        folded = true
                        top = max(top, minH)
                        widths[i] = cw
                        heights[i] = heightAt(i, cw)
                    } else {
                        ok = false
                    }
                }
                ys[i] = top
                y = top + heights[i]
                any = true
                if (!folded) first++
            }
            var end = y
            if (bottom >= 0) {
                val h = early[bottom]?.height ?: measurables[bottom].minIntrinsicHeight(w)
                heights[bottom] = h
                widths[bottom] = w
                val atBottom = minH - padB - h
                ys[bottom] = when {
                    !folded && y <= atBottom -> atBottom.also { first++ }
                    fold.fold && !folded -> max(y, minH)
                    else -> y
                }
                end = ys[bottom] + h
            }
            return Plan(widths, heights, ys, shown, max(minH, end + padB), ok, first)
        }

        // ---- centred (Ready): the first screen's pieces as one centred group, the rest below it
        fun planCentred(pictureWidth: Float, extras: Boolean): Plan {
            val widths = IntArray(n) { cw }
            val heights = IntArray(n)
            val ys = IntArray(n)
            val shown = BooleanArray(n) { true }
            for (i in 0 until n) {
                if (pieces[i].role == PieceRole.PICTURE) {
                    val s = picture(i, pictureWidth)
                    shown[i] = s.width > 0
                    widths[i] = s.width
                    heights[i] = s.height
                } else if (pieces[i].role == PieceRole.EXTRA && !extras) {
                    shown[i] = false
                } else {
                    heights[i] = heightAt(i, cw)
                }
            }
            val inner = max(0, minH - padT - padB)
            val lastStay = pieces.indexOfLast { it.role != PieceRole.FOLD && it.role != PieceRole.BOTTOM }
            fun groupHeight(k: Int): Int {
                var total = 0
                var count = 0
                for (i in 0 until k) if (shown[i]) { total += heights[i]; count++ }
                return total + max(0, count - 1) * sp
            }
            fun place(k: Int): Boolean {
                val group = groupHeight(k)
                val room = if (k == n) max(inner, group) else inner
                var y = padT + if (group < room) ((room - group) / 2f).roundToInt() else 0
                var ok = group <= inner || k == n && !fold.fold
                var any = false
                for (i in 0 until k) {
                    if (!shown[i]) continue
                    if (any) y += sp
                    ys[i] = y
                    if (!onFirstScreen(i, y, widths[i], heights[i])) ok = false
                    y += heights[i]
                    any = true
                }
                // what does not fit starts below the first screen
                var below = max(y, minH)
                for (i in k until n) {
                    if (!shown[i]) continue
                    ys[i] = below
                    below += heights[i] + sp
                }
                return ok
            }
            var k = n
            var ok = place(k)
            if (fold.fold) {
                while (!ok && k > lastStay + 1) {
                    k--
                    ok = place(k)
                }
            }
            var end = 0
            for (i in 0 until n) if (shown[i]) end = max(end, ys[i] + heights[i])
            val first = (0 until k).count { shown[it] }
            return Plan(widths, heights, ys, shown, max(minH, end + padB), ok, first)
        }

        fun planFor(pictureWidth: Float, extras: Boolean) =
            if (fold.center) planCentred(pictureWidth, extras) else planDown(pictureWidth, extras)

        // the smile that lets every piece that stays fit and shows the most pieces on the first screen,
        // the largest such; else the smallest (or none), and then without the extras
        val pictureIndex = pieces.indexOfFirst { it.role == PieceRole.PICTURE }
        val options = buildList {
            if (pictureIndex < 0) add(0f to true) else {
                val p = pieces[pictureIndex]
                var s = p.maxWidth
                while (s > p.minWidth) { add(s to true); s -= 1f }
                add(p.minWidth to true)
                if (p.hide) add(0f to true)
            }
            if (pieces.any { it.role == PieceRole.EXTRA }) add(last().first to false)
        }
        val all = pieces.size
        var best: Plan? = null
        for ((width, extras) in options) {
            val candidate = planFor(width, extras)
            if (candidate.ok && (best == null || candidate.first > best.first)) best = candidate
            if (best != null && best.first == all) break
        }
        val plan = best ?: options.last().let { (width, extras) -> planFor(width, extras) }

        val placeables = measurables.mapIndexed { i, m ->
            if (!plan.shown[i]) return@mapIndexed null
            val p = pieces[i]
            when {
                p.role == PieceRole.PICTURE -> m.measure(Constraints.fixed(plan.widths[i], plan.heights[i]))
                early[i] != null && (plan.widths[i] == cw || p.fullWidth) -> early[i]
                else -> m.measure(Constraints(maxWidth = plan.widths[i]))
            }
        }
        val groupWidth = HashMap<Int, Int>()
        for (i in 0 until n) {
            val g = pieces[i].group
            val pl = placeables[i] ?: continue
            if (g != 0) groupWidth[g] = max(groupWidth[g] ?: 0, pl.width)
        }
        layout(w, plan.height) {
            for (i in 0 until n) {
                val pl = placeables[i] ?: continue
                val p = pieces[i]
                val center = Alignment.CenterHorizontally
                val gw = groupWidth[p.group]
                val x = when {
                    p.fullWidth -> center.align(pl.width, w, layoutDirection)
                    gw != null -> padL + center.align(gw, cw, layoutDirection) + center.align(pl.width, gw, layoutDirection)
                    else -> padL + center.align(pl.width, cw, layoutDirection)
                }
                pl.place(x, plan.ys[i])
            }
        }
    }
}

/** A piece's `layoutId` for a [FoldColumn]. */
internal fun Modifier.piece(piece: Piece): Modifier = layoutId(piece)
