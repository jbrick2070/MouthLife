package org.mouthlife.plaque.wear.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

// The pictures on the faces, drawn as on the Apple Watch (twins of Swift `MirrorMouth`, `MouthMap`,
// `MouthPacer`, `FlossPacer`, `FlossPick`, `RinseCup` and `Toothbrush` in WatchFaces.swift). Every
// picture is a function of what it is given: no clock, no state of its own. Screen-right is the
// wearer's right, as in a mirror (AGENTS invariant 2). In ambient (`dimmed`) everything is drawn as
// outlines, with no glow.

private fun Path.polygon(points: List<P>): Path {
    points.forEachIndexed { i, p -> if (i == 0) moveTo(p.x.toFloat(), p.y.toFloat()) else lineTo(p.x.toFloat(), p.y.toFloat()) }
    close()
    return this
}

private fun Path.line(points: List<P>): Path {
    points.forEachIndexed { i, p -> if (i == 0) moveTo(p.x.toFloat(), p.y.toFloat()) else lineTo(p.x.toFloat(), p.y.toFloat()) }
    return this
}

private fun o(p: P) = Offset(p.x.toFloat(), p.y.toFloat())

/** A rounded rectangle's outline, sampled, in a tooth's own frame. */
internal fun roundedRect(l: Double, d: Double, r: Double): List<P> {
    val out = mutableListOf<P>()
    val corners = listOf(
        Triple(l / 2 - r, r, -PI / 2), Triple(l / 2 - r, d - r, 0.0),
        Triple(-l / 2 + r, d - r, PI / 2), Triple(-l / 2 + r, r, PI),
    )
    for ((cx, cy, a0) in corners) {
        for (k in 0..5) {
            val a = a0 + PI / 2 * k / 5
            out += P(cx + cos(a) * r, cy + sin(a) * r)
        }
    }
    return out
}

private fun quad(from: P, ctrl: P, to: P, out: MutableList<P>) {
    for (k in 1..8) {
        val t = k / 8.0
        val a = P.mix(from, ctrl, t)
        val b = P.mix(ctrl, to, t)
        out += P.mix(a, b, t)
    }
}

/** The tooth's outline: flat front teeth, a softly pointed canine, oval premolars, square-ish molars. */
fun toothOutline(t: Tooth): List<P> {
    val l = t.length
    val d = t.depth
    val local = when (t.index) {
        0, 1 -> roundedRect(l, d, min(l, d) * 0.4)
        2 -> mutableListOf(P(0.0, 0.0)).also {
            quad(P(0.0, 0.0), P(l * 0.42, d * 0.05), P(l / 2, d * 0.6), it)
            quad(P(l / 2, d * 0.6), P(l * 0.5, d), P(0.0, d), it)
            quad(P(0.0, d), P(-l * 0.5, d), P(-l / 2, d * 0.6), it)
            quad(P(-l / 2, d * 0.6), P(-l * 0.42, d * 0.05), P(0.0, 0.0), it)
        }
        3, 4 -> (0 until 24).map { k -> val a = 2 * PI * k / 24; P(cos(a) * l / 2, d / 2 + sin(a) * d / 2) }
        else -> roundedRect(l, d, min(l, d) * 0.3)
    }
    return local.map { t.at(it.x, it.y) }
}

internal fun bounds(points: List<P>): Rect {
    var l = Double.MAX_VALUE
    var tp = Double.MAX_VALUE
    var r = -Double.MAX_VALUE
    var b = -Double.MAX_VALUE
    for (p in points) {
        l = min(l, p.x); tp = min(tp, p.y); r = max(r, p.x); b = max(b, p.y)
    }
    return Rect(l.toFloat(), tp.toFloat(), r.toFloat(), b.toFloat())
}

/** A smooth line through points (curves through the midpoints). */
private fun smooth(pts: List<P>): Path {
    val p = Path()
    if (pts.isEmpty()) return p
    p.moveTo(pts[0].x.toFloat(), pts[0].y.toFloat())
    if (pts.size < 3) {
        pts.drop(1).forEach { p.lineTo(it.x.toFloat(), it.y.toFloat()) }
        return p
    }
    for (i in 1 until pts.size - 1) {
        val to = if (i == pts.size - 2) pts[i + 1] else P.mix(pts[i], pts[i + 1], 0.5)
        p.quadraticTo(pts[i].x.toFloat(), pts[i].y.toFloat(), to.x.toFloat(), to.y.toFloat())
    }
    return p
}

/**
 * The camera: the whole mouth at zoom 0, close on the quarter at zoom 1 (its teeth with room for the
 * side marks). Both keep the whole outside brush in view. Pulled back, where the brush is smaller
 * ([BRUSH_PULLED_BACK]), the mouth is drawn in a little to make it room on every side: one view for
 * all four quarters, and for floss and the rinse ([focus] null), so nothing moves when the quarter
 * changes or brushing gives way to floss. Close up the view may pass the mouth's frame only as far
 * as the brush reaches: only plain background lies out there. Returns (scale, focus x, focus y).
 */
internal fun camera(focus: BrushQuadrant?, zoom: Float, w: Double, h: Double, density: Double): Triple<Double, Double, Double> {
    if (w <= 1 || h <= 1) return Triple(1.0, w / 2, h / 2)
    // pulled back: the mouth's frame and the brush beside every quarter
    val whole = pulledBackBox(w, h, density)
    val away = min(w / (whole.right - whole.left), h / (whole.bottom - whole.top))
    val awayX = (whole.left + whole.right) / 2.0
    val awayY = (whole.top + whole.bottom) / 2.0
    if (focus == null || zoom <= 0.0005f) return Triple(away, awayX, awayY)
    val (teeth, reach) = framing(focus, w, h, density)
    val left = min(teeth.left, reach.left).toDouble()
    val top = min(teeth.top, reach.top).toDouble()
    val right = max(teeth.right, reach.right).toDouble()
    val bottom = max(teeth.bottom, reach.bottom).toDouble()
    val close = min(2.0, max(1.0, min(w / (right - left), h / (bottom - top))))
    val halfW = w / (2 * close)
    val halfH = h / (2 * close)
    val fx = min(max((left + right) / 2, halfW + min(0.0, reach.left.toDouble())), w - halfW + max(0.0, reach.right - w))
    val fy = min(max((top + bottom) / 2, halfH + min(0.0, reach.top.toDouble())), h - halfH + max(0.0, reach.bottom - h))
    // Scale and shift both run straight from the far view to the near one, so every point does
    // too: a brush in view at both ends stays in view on the way.
    val z = zoom.toDouble()
    val k = away + (close - away) * z
    fun focusAt(half: Double, far: Double, near: Double): Double {
        val shift = (half - away * far) * (1 - z) + (half - close * near) * z
        return (half - shift) / k
    }
    return Triple(k, focusAt(w / 2, awayX, fx), focusAt(h / 2, awayY, fy))
}

private inline fun DrawScope.withCamera(focus: BrushQuadrant?, zoom: Float, block: DrawScope.() -> Unit) {
    val w = size.width.toDouble()
    val h = size.height.toDouble()
    val (k, cx, cy) = camera(focus, zoom, w, h, density.toDouble())
    withTransform({
        translate((w / 2).toFloat(), (h / 2).toFloat())
        scale(k.toFloat(), k.toFloat(), Offset.Zero)
        translate(-cx.toFloat(), -cy.toFloat())
    }, block)
}

// ---- The smile (Ready, Done)

/** The four quarters of the mouth as a big smile: all four bright, a curve and two eyes. */
@Composable
fun SmileMouth(dimmed: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val w = min(size.width, size.height)
        val cx = size.width / 2
        val cy = size.height / 2
        // the phone's quarter arcs (in turns of pi), screen-left = the wearer's left
        val spans = listOf(1.05 to 1.45, 1.55 to 1.95, 0.95 to 0.55, 0.45 to 0.05)
        for ((i, span) in spans.withIndex()) {
            val upper = i < 2
            val ccy = cy + (if (upper) -1 else 1) * size.height * 0.04f
            val rx = size.width * 0.42
            val ry = size.height * 0.42
            val pts = (0..24).map { k ->
                val a = (span.first + (span.second - span.first) * k / 24) * PI
                P(cx + cos(a) * rx, ccy + sin(a) * ry)
            }
            val path = Path().line(pts)
            val core = Stroke(width = w * 0.1f, cap = StrokeCap.Round)
            if (dimmed) {
                drawPath(path, WatchLook.gold.copy(alpha = 0.85f), style = core)
            } else {
                drawPath(path, WatchLook.gold.copy(alpha = 0.18f), style = Stroke(width = w * 0.2f, cap = StrokeCap.Round))
                drawPath(path, WatchLook.gold.copy(alpha = 0.3f), style = Stroke(width = w * 0.14f, cap = StrokeCap.Round))
                drawPath(path, WatchLook.gold, style = core)
            }
        }
        val r = w * 0.2f
        val c = Offset(cx, cy - size.height * 0.08f)
        drawArc(
            color = if (dimmed) Color.White else WatchLook.lavender,
            startAngle = 25f, sweepAngle = 130f, useCenter = false,
            topLeft = Offset(c.x - r, c.y - r), size = Size(2 * r, 2 * r),
            style = Stroke(width = w * 0.07f, cap = StrokeCap.Round),
        )
        for (side in listOf(-1f, 1f)) {
            drawCircle(Color.White, radius = w * 0.035f, center = Offset(cx + side * w * 0.17f, cy - size.height * 0.16f + w * 0.035f))
        }
    }
}

// ---- The mouth from above

/**
 * The whole mouth from above, like a dental chart: two jaws, seven teeth in each quarter, the
 * tongue. The quarter being brushed lights its teeth ("outside" adds a gold line on the cheek side,
 * "inside" a dashed line on the tongue side, "chewing" the grooves on top); floss puts a thread in
 * every gap of its arch; quarters already brushed turn clean ivory. [zoom] moves the camera from
 * the whole mouth (0) to close on [focus] (1).
 */
@Composable
fun MouthMap(mode: MouthMode, dimmed: Boolean, focus: BrushQuadrant?, zoom: () -> Float, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        withCamera(focus, zoom()) {
            val w = size.width.toDouble()
            val h = size.height.toDouble()
            val u = MouthGeometry.unit(w, h)
            if (!dimmed) drawTongue(w, h, u)
            if (mode is MouthMode.Rinse) drawWater(w, h, u, dimmed)
            for (q in BrushQuadrant.entries) drawQuarter(q, mode, dimmed, w, h, u)
        }
    }
}

private fun DrawScope.drawTongue(w: Double, h: Double, u: Double) {
    val lower = MouthGeometry.arch(false, w, h)
    val frontDepth = MouthGeometry.teeth(BrushQuadrant.LOWER_RIGHT, w, h)[0].depth
    val tipY = lower.cy + lower.ry - frontDepth - max(2.0 * density, u * 0.02)
    val baseY = lower.cy + lower.ry * 0.3
    val bw = lower.rx * 0.38
    val rise = tipY - baseY
    val cx = lower.cx
    val p = Path().apply {
        moveTo((cx - bw).toFloat(), baseY.toFloat())
        cubicTo((cx - bw).toFloat(), (tipY - rise * 0.2).toFloat(), (cx - bw * 0.6).toFloat(), tipY.toFloat(), cx.toFloat(), tipY.toFloat())
        cubicTo((cx + bw * 0.6).toFloat(), tipY.toFloat(), (cx + bw).toFloat(), (tipY - rise * 0.2).toFloat(), (cx + bw).toFloat(), baseY.toFloat())
        quadraticTo(cx.toFloat(), (baseY - rise * 0.35).toFloat(), (cx - bw).toFloat(), baseY.toFloat())
        close()
    }
    drawPath(p, WatchLook.tongue.copy(alpha = 0.4f))
    drawLine(
        WatchLook.tongue.copy(alpha = 0.5f),
        Offset(cx.toFloat(), (baseY + rise * 0.05).toFloat()), Offset(cx.toFloat(), (tipY - rise * 0.35).toFloat()),
        strokeWidth = max(1.0 * density, u * 0.009).toFloat(), cap = StrokeCap.Round,
    )
}

/** The rinse: still water filling the lower mouth, with one clear wavy waterline. */
private fun DrawScope.drawWater(w: Double, h: Double, u: Double, dimmed: Boolean) {
    val cx = w / 2
    val cy = h / 2
    val rx = w * 0.42 - u * 0.1
    val ry = h * 0.4 - u * 0.1
    if (rx <= 4 || ry <= 4) return
    val mouth = Path().apply { addOval(Rect((cx - rx).toFloat(), (cy - ry).toFloat(), (cx + rx).toFloat(), (cy + ry).toFloat())) }
    val level = cy - ry * 0.15
    val amp = max(1.2 * density, u * 0.018)
    val wavePts = (0..32).map { k -> P(cx - rx + 2 * rx * k / 32, level + sin(k / 32.0 * PI * 5) * amp) }
    val wave = Path().line(wavePts)
    val water = Path().polygon(wavePts + listOf(P(cx + rx, cy + ry), P(cx - rx, cy + ry)))
    clipPath(mouth) {
        if (!dimmed) {
            drawPath(water, WatchLook.rinse.copy(alpha = 0.32f))
            for ((fx, fy, fr) in listOf(Triple(-0.35, 0.3, 0.022), Triple(0.1, 0.5, 0.016), Triple(0.4, 0.25, 0.019))) {
                val r = u * fr
                drawCircle(
                    Color.White.copy(alpha = 0.7f), radius = r.toFloat(),
                    center = Offset((cx + rx * fx).toFloat(), (level + (cy + ry - level) * fy).toFloat()),
                    style = Stroke(width = max(1.0 * density, u * 0.008).toFloat()),
                )
            }
        }
        drawPath(wave, if (dimmed) Color.White else WatchLook.rinse, style = Stroke(width = max(1.5 * density, u * 0.018).toFloat(), cap = StrokeCap.Round))
    }
}

private fun DrawScope.drawQuarter(q: BrushQuadrant, mode: MouthMode, dimmed: Boolean, w: Double, h: Double, u: Double) {
    val arch = MouthGeometry.arch(q.isUpper, w, h)
    val teeth = MouthGeometry.teeth(q, w, h)
    val outlines = teeth.map { Path().polygon(toothOutline(it)) }
    val (front, back) = MouthGeometry.angles(q, w, h)
    val thin = max(1.0 * density, u * 0.009).toFloat()
    val mark = max(1.3 * density, u * 0.013).toFloat()

    var fill = WatchLook.idleFill
    var line = WatchLook.idleLine
    var lineWidth = thin
    var lit = false
    var done = false
    var surface: BrushSurface? = null
    var isNext = false
    var flossContact: Int? = null
    var rinseStep: Int? = null
    when (mode) {
        is MouthMode.Brushing -> {
            if (q == mode.quadrant) {
                fill = WatchLook.surface(mode.surface)
                line = fill
                lineWidth = mark
                lit = true
                surface = mode.surface
            } else if (mode.doneMask and (1 shl q.ordinal) != 0) {
                done = true
                fill = WatchLook.cleanTooth
            }
            isNext = q == mode.next
        }
        is MouthMode.Floss -> {
            if (q.isUpper == mode.upper) {
                fill = WatchLook.flossArch
                flossContact = mode.contact
            } else {
                fill = WatchLook.idleFill.copy(alpha = 0.55f)
                line = WatchLook.idleLine.copy(alpha = 0.35f)
            }
        }
        is MouthMode.Rinse -> rinseStep = mode.step
        MouthMode.Clean -> {
            fill = WatchLook.gold
            line = fill
            lit = true
        }
    }

    // outside: a solid gold line just off the cheek side of the teeth
    if (surface == BrushSurface.OUTER_CHEEK) {
        val off = max(1.2 * density, u * 0.013) + mark
        val band = Path().line((0..24).map { arch.point(front + (back - front) * it / 24, off) })
        drawPath(band, WatchLook.outside, style = Stroke(width = mark * 1.5f, cap = StrokeCap.Round))
    }

    // the quarter being brushed glows: two soft wide outlines
    if (surface != null && !dimmed) {
        for ((width, alpha) in listOf(u * 0.05 to 0.18f, u * 0.028 to 0.32f)) {
            for (path in outlines) drawPath(path, fill.copy(alpha = alpha), style = Stroke(width = width.toFloat(), join = StrokeJoin.Round))
        }
    }

    val shadowDy = max(1.0 * density, u * 0.009).toFloat()
    for ((t, path) in teeth.zip(outlines)) {
        if (dimmed) {
            // ambient: only the quarter being brushed is bright, in a bold line
            drawPath(path, line, style = Stroke(width = if (lit) lineWidth * 1.5f else lineWidth))
        } else {
            val shadow = Path().apply { addPath(path, Offset(0f, shadowDy)) }
            drawPath(shadow, Color.Black.copy(alpha = 0.45f))
            drawPath(path, fill)
            val b = path.getBounds()
            drawPath(path, Brush.verticalGradient(listOf(Color.White.copy(alpha = if (lit) 0.36f else if (done) 0.22f else 0.14f), Color.Transparent), startY = b.top, endY = b.bottom))
        }
        if (surface == BrushSurface.CHEWING_GROOVES) drawGroove(t, path, u)
    }

    // inside: a dashed line along the tongue side of the teeth
    if (surface == BrushSurface.INNER_TONGUE) {
        val off = max(1.2 * density, u * 0.013) + mark / 2
        val pts = listOf(teeth.first().at(-teeth.first().length / 2, teeth.first().depth + off)) +
            teeth.map { it.at(0.0, it.depth + off) } +
            listOf(teeth.last().at(teeth.last().length / 2, teeth.last().depth + off))
        val dash = PathEffect.dashPathEffect(floatArrayOf(max(3.0 * density, u * 0.03).toFloat(), max(1.8 * density, u * 0.018).toFloat()))
        drawPath(smooth(pts), WatchLook.inside, style = Stroke(width = mark * 1.35f, cap = StrokeCap.Butt, pathEffect = dash))
    }

    // here next: a faint dashed outline round the next quarter, while the mouth is pulled back
    if (isNext) {
        val dash = PathEffect.dashPathEffect(floatArrayOf(max(2.0 * density, u * 0.02).toFloat(), max(1.5 * density, u * 0.015).toFloat()))
        for (path in outlines) {
            drawPath(path, WatchLook.gold.copy(alpha = if (dimmed) 0.5f else 0.6f), style = Stroke(width = thin * 1.3f, cap = StrokeCap.Round, join = StrokeJoin.Round, pathEffect = dash))
        }
    }

    // floss: a thread in every gap (gold once flossed, white where the pick is, faint ahead)
    flossContact?.let { contact ->
        val thread = max(1.6 * density, u * 0.018).toFloat()
        val over = max(1.5 * density, u * 0.014)
        for (gap in MouthGeometry.gaps(q, teeth, arch, over)) {
            val k = MouthGeometry.contactIndex(gap.index, q.isPatientRight)
            val color = when {
                k < contact -> WatchLook.gold.copy(alpha = if (dimmed) 0.75f else 1f)
                k == contact -> Color.White
                else -> WatchLook.gold.copy(alpha = if (dimmed) 0.25f else 0.32f)
            }
            drawLine(color, o(gap.outer), o(gap.inner), strokeWidth = thread, cap = StrokeCap.Round)
        }
    }

    // rinse, the middle step: little drops pushed between the teeth
    if (rinseStep == 1 && !dimmed) {
        val r = max(1.2 * density, u * 0.012).toFloat()
        for (gap in MouthGeometry.gaps(q, teeth, arch, 0.0)) drawCircle(WatchLook.rinse, r, o(P.mix(gap.outer, gap.inner, 0.5)))
    }
}

/** The chewing tops: a Y groove on the molars, a short groove on the premolars, a bright edge in front. */
private fun DrawScope.drawGroove(t: Tooth, outline: Path, u: Double) {
    val l = t.length
    val d = t.depth
    val width = max(1.0 * density, u * 0.009).toFloat()
    val color = Color.White.copy(alpha = 0.9f)
    val stroke = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round)
    when (t.index) {
        5, 6 -> {
            drawPath(Path().line(listOf(t.at(-l * 0.25, d * 0.22), t.at(0.0, d * 0.5), t.at(l * 0.25, d * 0.22))), color, style = stroke)
            drawPath(Path().line(listOf(t.at(0.0, d * 0.5), t.at(0.0, d * 0.8))), color, style = stroke)
        }
        3, 4 -> drawPath(Path().line(listOf(t.at(-l * 0.22, d * 0.5), t.at(l * 0.22, d * 0.5))), color, style = stroke)
        else -> drawPath(outline, color, style = Stroke(width = width))
    }
}

// ---- The brush and the floss pick

/**
 * The toothbrush on the quarter being brushed, at tooth [position] (0 front ... 6 back molar, in
 * between while gliding): from the side on the outside and the inside (bristles against the teeth),
 * from above on the chewing tops. It follows the mouth's camera, close up and pulled back.
 */
@Composable
fun MouthPacer(quadrant: BrushQuadrant, surface: BrushSurface, position: () -> Float, focus: BrushQuadrant?, zoom: () -> Float, dimmed: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        withCamera(focus, zoom()) {
            val w = size.width.toDouble()
            val h = size.height.toDouble()
            val u = MouthGeometry.unit(w, h)
            val brush = brushShape(MouthGeometry.teeth(quadrant, w, h), surface, position().toDouble(), u, density.toDouble(), brushSize(surface, focus, zoom()))
            val head = Path().polygon(brush.head)
            val neck = Path().line(listOf(brush.neckStart, brush.gripStart))
            val grip = Path().line(listOf(brush.gripStart, brush.handleEnd))
            val bristles = Path()
            for ((from, to) in brush.bristles) {
                bristles.moveTo(from.x.toFloat(), from.y.toFloat())
                bristles.lineTo(to.x.toFloat(), to.y.toFloat())
            }
            val tufts = brush.tufts.map { o(it) }
            val r = brush.tuftR.toFloat()
            val neckW = brush.neckW.toFloat()
            val gripW = brush.gripW.toFloat()
            val bristleW = brush.bristleW.toFloat()
            if (dimmed) {
                val line = max(1.3 * density, u * 0.015).toFloat()
                drawPath(head, Color.White, style = Stroke(width = line, join = StrokeJoin.Round))
                drawPath(neck, Color.White, style = Stroke(width = line, cap = StrokeCap.Round))
                drawPath(grip, Color.White, style = Stroke(width = line, cap = StrokeCap.Round))
                drawPath(bristles, Color.White, style = Stroke(width = line, cap = StrokeCap.Round))
                tufts.forEach { drawCircle(Color.White, r, it, style = Stroke(width = line * 0.8f)) }
                return@withCamera
            }
            // a dark rim round everything, so the brush never melts into a tooth
            val rim = brush.rim.toFloat()
            drawPath(neck, WatchLook.background, style = Stroke(width = neckW + rim, cap = StrokeCap.Round))
            drawPath(grip, WatchLook.background, style = Stroke(width = gripW + rim, cap = StrokeCap.Round))
            drawPath(bristles, WatchLook.background, style = Stroke(width = bristleW + rim, cap = StrokeCap.Round))
            drawPath(head, WatchLook.background, style = Stroke(width = rim, join = StrokeJoin.Round))
            drawPath(bristles, WatchLook.bristle, style = Stroke(width = bristleW, cap = StrokeCap.Round))
            drawPath(neck, Color.White, style = Stroke(width = neckW, cap = StrokeCap.Round))
            drawPath(grip, WatchLook.gold, style = Stroke(width = gripW, cap = StrokeCap.Round))
            if (surface == BrushSurface.CHEWING_GROOVES) {
                // a see-through head, so the grooves still show between the tufts
                drawPath(head, WatchLook.background.copy(alpha = 0.4f))
                drawPath(head, Color.White, style = Stroke(width = max(1.2 * density, u * 0.012).toFloat(), join = StrokeJoin.Round))
                tufts.forEach { drawCircle(WatchLook.bristle, r, it) }
            } else {
                drawPath(head, Color.White)
            }
        }
    }
}

/**
 * The brush's size. On the outside with the camera pulled back from a quarter, a full one would be
 * cut off at the front teeth, so it is smaller there and grows as the camera closes in.
 */
internal fun brushSize(surface: BrushSurface, focus: BrushQuadrant?, zoom: Float): Double {
    if (focus == null || surface != BrushSurface.OUTER_CHEEK) return 1.0
    return BRUSH_PULLED_BACK + (1 - BRUSH_PULLED_BACK) * zoom.toDouble().coerceIn(0.0, 1.0)
}

/**
 * Close on a quarter the neighbouring teeth fade out softly at the edge instead of being chopped:
 * background-to-clear strips, drawn over the mouth and under the brush.
 */
@Composable
fun MouthEdges(zoom: () -> Float, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val strength = zoom().coerceIn(0f, 1f)
        if (strength <= 0f) return@Canvas
        val solid = WatchLook.background.copy(alpha = strength)
        val clear = WatchLook.background.copy(alpha = 0f)
        val x = size.width * 0.07f
        val y = size.height * 0.11f
        drawRect(Brush.horizontalGradient(listOf(solid, clear), startX = 0f, endX = x), size = Size(x, size.height))
        drawRect(Brush.horizontalGradient(listOf(clear, solid), startX = size.width - x, endX = size.width), topLeft = Offset(size.width - x, 0f), size = Size(x, size.height))
        drawRect(Brush.verticalGradient(listOf(solid, clear), startY = 0f, endY = y), size = Size(size.width, y))
        drawRect(Brush.verticalGradient(listOf(clear, solid), startY = size.height - y, endY = size.height), topLeft = Offset(0f, size.height - y), size = Size(size.width, y))
    }
}

/** The floss pick on the arch being flossed, at gap [position] (0 back right ... 6 middle ... 12 back left). */
@Composable
fun FlossPacer(upper: Boolean, position: () -> Float, dimmed: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        // the mouth's pulled-back camera (floss has no quarter to close in on)
        withCamera(null, 0f) {
            val w = size.width.toDouble()
            val h = size.height.toDouble()
            val u = MouthGeometry.unit(w, h)
            val gaps = MouthGeometry.flossGapsInOrder(upper, w, h)
            if (gaps.size != 13) return@withCamera
            val p = min(12.0, max(0.0, position().toDouble()))
            val i0 = floor(p).toInt()
            val i1 = min(12, i0 + 1)
            val f = p - i0
            val outer = P.mix(gaps[i0].outer, gaps[i1].outer, f)
            val inner = P.mix(gaps[i0].inner, gaps[i1].inner, f)
            val dir = (inner - outer).unit()
            val handleEnd = inner + dir * (u * 0.13)
            val r = max(1.6 * density, u * 0.02).toFloat()
            if (dimmed) {
                drawLine(Color.White, o(inner), o(handleEnd), strokeWidth = max(1.0 * density, u * 0.012).toFloat(), cap = StrokeCap.Round)
                for (q in listOf(outer, inner)) drawCircle(Color.White, r, o(q), style = Stroke(width = max(1.0 * density, u * 0.01).toFloat()))
            } else {
                // a dark rim first, so the pick never melts into the teeth
                drawLine(WatchLook.background, o(inner), o(handleEnd), strokeWidth = (u * 0.05).toFloat(), cap = StrokeCap.Round)
                drawLine(WatchLook.brightPurple, o(inner), o(handleEnd), strokeWidth = (u * 0.032).toFloat(), cap = StrokeCap.Round)
                for (q in listOf(outer, inner)) {
                    drawCircle(WatchLook.background, r + (u * 0.008).toFloat(), o(q))
                    drawCircle(WatchLook.brightPurple, r, o(q))
                }
            }
        }
    }
}

// ---- Small pictures

/** A floss pick, for the floss title and the routine preview. */
@Composable
fun FlossPickIcon(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height)
        val ox = (size.width - s) / 2
        val oy = (size.height - s) / 2
        fun pt(x: Float, y: Float) = Offset(ox + x * s, oy + y * s)
        val stroke = Stroke(width = s * 0.1f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val body = Path().apply {
            pt(0.25f, 0.2f).let { moveTo(it.x, it.y) }
            pt(0.25f, 0.42f).let { lineTo(it.x, it.y) }
            val c = pt(0.25f, 0.6f)
            val e = pt(0.55f, 0.62f)
            quadraticTo(c.x, c.y, e.x, e.y)
            pt(0.86f, 0.92f).let { lineTo(it.x, it.y) }
        }
        drawPath(body, WatchLook.brightPurple, style = stroke)
        val arm = Path().apply {
            pt(0.25f, 0.2f).let { moveTo(it.x, it.y) }
            pt(0.62f, 0.2f).let { lineTo(it.x, it.y) }
            pt(0.62f, 0.38f).let { lineTo(it.x, it.y) }
        }
        drawPath(arm, WatchLook.brightPurple, style = stroke)
        drawLine(Color.White, pt(0.25f, 0.3f), pt(0.62f, 0.3f), strokeWidth = s * 0.035f, cap = StrokeCap.Round)
    }
}

/** A cup of rinse (in ambient, the cup and its waterline as outlines). */
@Composable
fun RinseCupIcon(dimmed: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height)
        val ox = (size.width - s) / 2
        val oy = (size.height - s) / 2
        fun pt(x: Float, y: Float) = Offset(ox + x * s, oy + y * s)
        fun poly(pts: List<Offset>) = Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) }; close() }
        val cup = poly(listOf(pt(0.2f, 0.2f), pt(0.8f, 0.2f), pt(0.7f, 0.88f), pt(0.3f, 0.88f)))
        if (dimmed) {
            drawLine(WatchLook.rinse, pt(0.25f, 0.48f), pt(0.75f, 0.48f), strokeWidth = s * 0.05f, cap = StrokeCap.Round)
            drawPath(cup, Color.White.copy(alpha = 0.8f), style = Stroke(width = s * 0.04f))
            return@Canvas
        }
        drawPath(cup, Color.White.copy(alpha = 0.18f))
        drawPath(poly(listOf(pt(0.25f, 0.48f), pt(0.75f, 0.48f), pt(0.7f, 0.88f), pt(0.3f, 0.88f))), WatchLook.rinse)
        drawPath(cup, Color.White.copy(alpha = 0.8f), style = Stroke(width = s * 0.04f))
    }
}

/**
 * A little toothbrush, for the brush title and the routine preview: gold grip and neck, a white head
 * and four tufts on its side. The same shapes on a 24-unit square as res/drawable/brush_mark.xml.
 */
@Composable
fun ToothbrushIcon(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height)
        val ox = (size.width - s) / 2
        val oy = (size.height - s) / 2
        fun pt(x: Float, y: Float) = Offset(ox + x / 24f * s, oy + y / 24f * s)
        for (i in 0..3) {
            val x = 14.6f + 1.65f * i
            val y = 9.4f - 1.65f * i
            drawLine(WatchLook.bristle, pt(x - 1f, y - 1f), pt(x - 3.5f, y - 3.5f), strokeWidth = s * 1.5f / 24f)
        }
        drawLine(WatchLook.outside, pt(3.9f, 20.1f), pt(11.2f, 12.8f), strokeWidth = s * 3.3f / 24f, cap = StrokeCap.Round)
        drawLine(WatchLook.outside, pt(11.2f, 12.8f), pt(15.2f, 8.8f), strokeWidth = s * 1.9f / 24f, cap = StrokeCap.Round)
        drawLine(Color.White, pt(14.8f, 9.2f), pt(20.6f, 3.4f), strokeWidth = s * 2.9f / 24f, cap = StrokeCap.Round)
    }
}

/** A small "next" chevron for the routine preview. */
@Composable
fun ChevronIcon(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height)
        val cx = size.width / 2
        val cy = size.height / 2
        val path = Path().apply {
            moveTo(cx - s * 0.18f, cy - s * 0.35f)
            lineTo(cx + s * 0.18f, cy)
            lineTo(cx - s * 0.18f, cy + s * 0.35f)
        }
        drawPath(path, WatchLook.soft, style = Stroke(width = s * 0.16f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** A play triangle, for Start and Resume. */
@Composable
fun PlayIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height)
        val cx = size.width / 2
        val cy = size.height / 2
        val path = Path().apply {
            moveTo(cx - s * 0.32f, cy - s * 0.4f)
            lineTo(cx + s * 0.42f, cy)
            lineTo(cx - s * 0.32f, cy + s * 0.4f)
            close()
        }
        drawPath(path, color, style = Stroke(width = s * 0.12f, join = StrokeJoin.Round))
        drawPath(path, color)
    }
}

/** "⋯": three dots. */
@Composable
fun MoreIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height)
        for (k in -1..1) drawCircle(color, s * 0.1f, Offset(size.width / 2 + k * s * 0.32f, size.height / 2))
    }
}

/** A close cross, for leaving the controls. */
@Composable
fun CloseIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height) * 0.36f
        val c = Offset(size.width / 2, size.height / 2)
        val w = s * 0.32f
        drawLine(color, c + Offset(-s, -s), c + Offset(s, s), strokeWidth = w, cap = StrokeCap.Round)
        drawLine(color, c + Offset(-s, s), c + Offset(s, -s), strokeWidth = w, cap = StrokeCap.Round)
    }
}

/** A star (five points, never four), for a Habit Stamp. */
@Composable
fun StarIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val r = min(size.width, size.height) / 2
        val c = Offset(size.width / 2, size.height / 2 + r * 0.06f)
        val path = Path()
        for (k in 0 until 10) {
            val a = -PI / 2 + k * PI / 5
            val rr = if (k % 2 == 0) r else r * 0.45f
            val p = c + Offset((cos(a) * rr).toFloat(), (sin(a) * rr).toFloat())
            if (k == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y)
        }
        path.close()
        drawPath(path, color, style = Stroke(width = r * 0.12f, join = StrokeJoin.Round))
        drawPath(path, color)
    }
}

/** A filled circle with a check, for "saved, nothing more to earn today". */
@Composable
fun CheckIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val r = min(size.width, size.height) / 2
        val c = Offset(size.width / 2, size.height / 2)
        drawCircle(color, r, c)
        val path = Path().apply {
            moveTo(c.x - r * 0.45f, c.y + r * 0.02f)
            lineTo(c.x - r * 0.12f, c.y + r * 0.35f)
            lineTo(c.x + r * 0.5f, c.y - r * 0.32f)
        }
        drawPath(path, WatchLook.background, style = Stroke(width = r * 0.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}
