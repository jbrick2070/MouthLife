package org.mouthlife.plaque.wear.ui

import androidx.compose.ui.geometry.Rect
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

// Where the toothbrush is, as numbers: the drawing and the camera share them, so the camera can make
// room for the whole brush (twin of Swift `BrushShape`).

internal data class BrushShape(
    /** The rounded head's outline, and its four corners. */
    val head: List<P>,
    val corners: List<P>,
    /** Side view: each bristle from the tooth to the head. */
    val bristles: List<Pair<P, P>>,
    /** From above: the tufts. */
    val tufts: List<P>,
    /** The handle: a white neck from the head, then a thicker gold grip. */
    val neckStart: P,
    val gripStart: P,
    val handleEnd: P,
    val neckW: Double,
    val gripW: Double,
    val bristleW: Double,
    val tuftR: Double,
    val rim: Double,
)

/** The brush on a quarter's [teeth] at tooth [position] (0 front ... 6 back molar, in between while gliding). */
internal fun brushShape(teeth: List<Tooth>, surface: BrushSurface, position: Double, u: Double, density: Double, size: Double = 1.0): BrushShape {
    val p = min((teeth.size - 1).toDouble(), max(0.0, position))
    val i0 = floor(p).toInt()
    val i1 = min(teeth.size - 1, i0 + 1)
    val f = p - i0
    val a = teeth[i0]
    val b = teeth[i1]
    val edge = P.mix(a.edge, b.edge, f)
    val along = P.mix(a.along, b.along, f).unit()
    val inward = P.mix(a.inward, b.inward, f).unit()
    val depth = a.depth + (b.depth - a.depth) * f
    fun pt(x: Double, y: Double) = P(edge.x + along.x * x + inward.x * y, edge.y + along.y * x + inward.y * y)
    // sized by the quarter's average tooth, so it does not grow on the molars
    val s = teeth.map { it.length }.average() * size
    val headL = s * 1.45
    val gap = u * 0.004
    val bristles = mutableListOf<Pair<P, P>>()
    val tufts = mutableListOf<P>()
    val top: Double
    val thick: Double
    val corner: Double
    val handleStart: P
    val handleEnd: P
    if (surface == BrushSurface.CHEWING_GROOVES) {
        thick = s * 0.62
        val cy = depth / 2
        top = cy - thick / 2
        corner = thick * 0.4
        handleStart = pt(-headL / 2, cy)
        handleEnd = pt(-headL / 2 - s * HANDLE, cy)
        for (row in listOf(-1.0, 1.0)) for (k in 0 until 4) tufts += pt((k - 1.5) * headL * 0.22, cy + row * thick * 0.22)
    } else {
        val outside = surface == BrushSurface.OUTER_CHEEK
        thick = s * 0.42
        val bristleL = s * 0.38
        val sign = if (outside) -1.0 else 1.0
        val base = if (outside) -gap else depth + gap
        val y0 = base + sign * bristleL
        val y1 = y0 + sign * thick
        top = min(y0, y1)
        corner = thick * 0.45
        val mid = (y0 + y1) / 2
        handleStart = pt(-headL / 2, mid)
        handleEnd = pt(-headL / 2 - s * HANDLE, mid + sign * s * 0.28)
        for (k in 0 until 4) {
            val x = (k - 1.5) * headL * 0.24
            bristles += pt(x, base) to pt(x, y0)
        }
    }
    val neckW = s * 0.22
    return BrushShape(
        head = roundedRect(headL, thick, corner).map { pt(it.x, top + it.y) },
        corners = listOf(pt(-headL / 2, top), pt(headL / 2, top), pt(headL / 2, top + thick), pt(-headL / 2, top + thick)),
        bristles = bristles,
        tufts = tufts,
        neckStart = handleStart,
        gripStart = P.mix(handleStart, handleEnd, GRIP_FROM),
        handleEnd = handleEnd,
        neckW = neckW,
        gripW = neckW * 1.12,
        bristleW = s * 0.15,
        tuftR = s * 0.085,
        rim = max(1.2 * density, u * 0.012) * 2,
    )
}

/** The handle's length past the head (times a tooth), and where its gold grip begins. */
private const val HANDLE = 1.15
private const val GRIP_FROM = 0.42

/** The outside brush's size with the camera pulled back from a quarter. */
internal const val BRUSH_PULLED_BACK = 0.7

/**
 * A quarter as the camera frames it: its teeth with room for the side marks, and the box round the
 * outside brush over its whole sweep, at full size and at the pulled-back camera's.
 */
internal data class Framing(val teeth: Rect, val reach: Rect, val farReach: Rect)

private data class FramingKey(val quadrant: BrushQuadrant, val w: Double, val h: Double, val density: Double)

private val framings = ConcurrentHashMap<FramingKey, Framing>()

private data class ViewKey(val w: Double, val h: Double, val density: Double)

private val pulledBackBoxes = ConcurrentHashMap<ViewKey, Rect>()

/** What the pulled-back camera shows: the mouth's frame and the smaller brush beside every quarter. */
internal fun pulledBackBox(w: Double, h: Double, density: Double): Rect =
    pulledBackBoxes.getOrPut(ViewKey(w, h, density)) {
        val reaches = BrushQuadrant.entries.map { framing(it, w, h, density).farReach }
        Rect(
            min(0f, reaches.minOf { it.left }),
            min(0f, reaches.minOf { it.top }),
            max(w.toFloat(), reaches.maxOf { it.right }),
            max(h.toFloat(), reaches.maxOf { it.bottom }),
        )
    }

/** The box round the outside brush at every place of its sweep, its rim included. */
internal fun brushReach(q: BrushQuadrant, w: Double, h: Double, density: Double): Rect = framing(q, w, h, density).reach

internal fun framing(q: BrushQuadrant, w: Double, h: Double, density: Double): Framing =
    framings.getOrPut(FramingKey(q, w, h, density)) {
        val u = MouthGeometry.unit(w, h)
        val teeth = MouthGeometry.teeth(q, w, h)
        fun reachOf(size: Double): Rect {
            var l = Double.MAX_VALUE
            var t = Double.MAX_VALUE
            var r = -Double.MAX_VALUE
            var b = -Double.MAX_VALUE
            fun include(p: P, by: Double) {
                l = min(l, p.x - by); t = min(t, p.y - by); r = max(r, p.x + by); b = max(b, p.y + by)
            }
            for (step in 0..(teeth.size - 1) * 10) {
                val brush = brushShape(teeth, BrushSurface.OUTER_CHEEK, step / 10.0, u, density, size)
                brush.corners.forEach { include(it, brush.rim) }
                include(brush.handleEnd, brush.neckW / 2 + brush.rim)
            }
            return Rect(l.toFloat(), t.toFloat(), r.toFloat(), b.toFloat())
        }
        val bounds = bounds(teeth.flatMap { toothOutline(it) })
        val side = (u * 0.1).toFloat()
        val tongue = (u * 0.06).toFloat()
        Framing(
            Rect(bounds.left - side, bounds.top - if (q.isUpper) side else tongue, bounds.right + side, bounds.bottom + if (q.isUpper) tongue else side),
            reachOf(1.0),
            reachOf(BRUSH_PULLED_BACK),
        )
    }
