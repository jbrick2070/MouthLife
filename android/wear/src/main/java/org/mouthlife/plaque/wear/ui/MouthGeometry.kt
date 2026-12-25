package org.mouthlife.plaque.wear.ui

import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** A point or a direction on the face, in the drawing's own units (pixels of the mouth's box). */
data class P(val x: Double, val y: Double) {
    operator fun plus(o: P) = P(x + o.x, y + o.y)
    operator fun minus(o: P) = P(x - o.x, y - o.y)
    operator fun times(k: Double) = P(x * k, y * k)
    fun unit(): P {
        val l = max(1e-9, sqrt(x * x + y * y))
        return P(x / l, y / l)
    }

    companion object {
        fun mix(a: P, b: P, f: Double) = P(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f)
    }
}

/** A tooth: its middle on the cheek-side line, which way the arch runs there (toward the back), and its size. */
data class Tooth(val index: Int, val edge: P, val along: P, val inward: P, val length: Double, val depth: Double) {
    /** A point in the tooth's own frame: x along the arch (toward the back), y in toward the tongue. */
    fun at(x: Double, y: Double): P = P(edge.x + along.x * x + inward.x * y, edge.y + along.y * x + inward.y * y)
}

/**
 * A gap between two teeth: where it opens on the cheek side and where it ends on the tongue side.
 * [index] 0 is between the quarter's two front teeth ... 5 between its back molars; -1 is the
 * middle gap between the arch's two front teeth (drawn with the right-hand quarter).
 */
data class Gap(val index: Int, val outer: P, val inner: P)

/** One jaw: the line along the cheek side of its teeth. */
data class Arch(val cx: Double, val cy: Double, val rx: Double, val ry: Double) {
    fun point(a: Double, out: Double = 0.0): P {
        val n = normal(a)
        return P(cx + cos(a) * rx + n.x * out, cy + sin(a) * ry + n.y * out)
    }

    /** Toward the cheek, as a unit vector. */
    fun normal(a: Double): P = P(ry * cos(a), rx * sin(a)).unit()
}

/**
 * The whole mouth from above, like a dental chart (twin of Swift `MouthMap`'s geometry): the upper
 * and lower jaw with a gap between their back teeth, seven teeth in each quarter shaped like real
 * ones. Screen-right is the wearer's right, as in a mirror (AGENTS invariant 2): angles are in
 * screen space (y down), so the upper right quarter runs from straight up (front) to the right
 * (back molar).
 */
object MouthGeometry {
    const val TEETH_PER_QUARTER = 7

    /** Each tooth's length along the arch and its depth toward the tongue (times its length). */
    val lengths = doubleArrayOf(1.0, 0.85, 0.9, 0.95, 0.95, 1.3, 1.3)
    val depths = doubleArrayOf(0.55, 0.6, 0.8, 0.88, 0.88, 0.82, 0.82)

    /** The drawing unit: sizes of marks and lines are shares of it. */
    fun unit(width: Double, height: Double): Double = min(width, height * 1.15)

    /** Where a quarter sits on its arch: the angle range from the middle front to the back molar. */
    fun angles(q: BrushQuadrant): Pair<Double, Double> = when (q) {
        BrushQuadrant.UPPER_RIGHT -> 1.5 * PI to 2.0 * PI
        BrushQuadrant.UPPER_LEFT -> 1.5 * PI to 1.0 * PI
        BrushQuadrant.LOWER_LEFT -> 0.5 * PI to 1.0 * PI
        BrushQuadrant.LOWER_RIGHT -> 0.5 * PI to 0.0
    }

    /**
     * The same on a face of this shape: on a flat mouth the rows end a little earlier at the back,
     * so the upper and lower back molars do not run into each other at the corners.
     */
    fun angles(q: BrushQuadrant, width: Double, height: Double): Pair<Double, Double> {
        val (front, back) = angles(q)
        val early = ((0.5 - height / max(1.0, width)) * 1.25).coerceIn(0.0, 0.16)
        return front to if (back > front) back - early else back + early
    }

    /** The two jaws, the upper a touch wider, with a clear gap between their back teeth. */
    fun arch(upper: Boolean, width: Double, height: Double): Arch {
        val half = unit(width, height) * 0.03
        return Arch(width / 2, height / 2 + if (upper) -half else half, width * if (upper) 0.44 else 0.42, height * 0.4)
    }

    /** The seven teeth of a quarter, placed by distance along the arch so the gaps are even. */
    fun teeth(q: BrushQuadrant, width: Double, height: Double): List<Tooth> {
        val u = unit(width, height)
        val arch = arch(q.isUpper, width, height)
        val (front, back) = angles(q, width, height)
        val n = 48
        val pts = (0..n).map { arch.point(front + (back - front) * it / n) }
        val acc = DoubleArray(n + 1)
        for (k in 1..n) {
            val d = pts[k] - pts[k - 1]
            acc[k] = acc[k - 1] + sqrt(d.x * d.x + d.y * d.y)
        }
        val gap = max(0.8, u * 0.009)
        val scale = (acc[n] - gap * (TEETH_PER_QUARTER - 0.5)) / lengths.sum()
        val dir = if (back > front) 1.0 else -1.0
        var s = gap / 2
        val out = ArrayList<Tooth>(TEETH_PER_QUARTER)
        for (i in 0 until TEETH_PER_QUARTER) {
            val len = lengths[i] * scale
            val mid = s + len / 2
            s += len + gap
            var k = 1
            while (k < n && acc[k] < mid) k++
            val f = (mid - acc[k - 1]) / max(1e-9, acc[k] - acc[k - 1])
            val a = front + (back - front) * (k - 1 + f) / n
            val nrm = arch.normal(a)
            val t = P(-sin(a) * arch.rx * dir, cos(a) * arch.ry * dir).unit()
            out += Tooth(i, arch.point(a), t, P(-nrm.x, -nrm.y), len, len * depths[i])
        }
        return out
    }

    fun gaps(q: BrushQuadrant, teeth: List<Tooth>, arch: Arch, over: Double): List<Gap> {
        val out = mutableListOf<Gap>()
        for (i in 0 until teeth.size - 1) {
            val a = teeth[i]
            val b = teeth[i + 1]
            val edge = P.mix(a.at(a.length / 2, 0.0), b.at(-b.length / 2, 0.0), 0.5)
            val inward = P((a.inward.x + b.inward.x) / 2, (a.inward.y + b.inward.y) / 2)
            val deep = (a.depth + b.depth) / 2 + over
            out += Gap(i, edge - inward * over, edge + inward * deep)
        }
        if (q.isPatientRight) {
            val (front, _) = angles(q)
            val mid = arch.point(front)
            val nrm = arch.normal(front)
            val deep = teeth[0].depth + over
            out += Gap(-1, mid + nrm * over, mid - nrm * deep)
        }
        return out
    }

    /**
     * The floss order along an arch, as the phone flosses it: 0 the back gap on the right (screen
     * right, the wearer's right in the mirror), 6 the middle gap, 12 the back gap on the left.
     */
    fun contactIndex(gap: Int, right: Boolean): Int = if (gap < 0) 6 else if (right) 5 - gap else 7 + gap

    /** The arch's 13 gaps in floss order. */
    fun flossGapsInOrder(upper: Boolean, width: Double, height: Double): List<Gap> {
        val u = unit(width, height)
        val over = max(1.5, u * 0.014)
        val byContact = HashMap<Int, Gap>()
        for (q in BrushQuadrant.entries) {
            if (q.isUpper != upper) continue
            val arch = arch(upper, width, height)
            for (g in gaps(q, teeth(q, width, height), arch, over)) byContact[contactIndex(g.index, q.isPatientRight)] = g
        }
        return (0..12).mapNotNull { byContact[it] }
    }
}
