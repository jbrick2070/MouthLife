package org.mouthlife.plaque.wear.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.delay
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchStageOutcome
import java.time.Instant
import java.time.ZoneId
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import kotlin.math.sqrt

// Purely decorative. Unlike the stamp on the reward row, this is earned by time alone.
internal fun WatchFaceState.rinseStars(zone: ZoneId = ZoneId.systemDefault()): Int {
    val r = ritual ?: return 0
    if (dimmed || r.stage != WatchRitualStage.DONE || r.rinseOutcome != WatchStageOutcome.TIMED) return 0
    val ended = r.completedAt ?: return 0
    val day = Instant.ofEpochSecond(floor(ended).toLong()).atZone(zone).toLocalDate().toEpochDay()
    return intArrayOf(6, 8, 5, 10, 7)[Math.floorMod(day, 5L).toInt()]
}

internal fun WatchFaceState.hasRinseSky(): Boolean = !dimmed && face() == WatchFace.ACTIVE &&
    ritual?.stage == WatchRitualStage.RINSE && !ritual.awaitingStart

internal fun rinseDrain(left: Float): Float = (1f - left / 4.5f).coerceIn(0f, 1f)

/**
 * The timer and TalkBack nodes still update once per second. Between ticks only this layer
 * samples the runtime's existing projection, at most 12 times per second. No background timer,
 * animation or sensor runs on a card, in the controls, on Pause, in ambient or with motion off.
 */
@Composable
internal fun RinseSky(state: WatchFaceState, round: Boolean, project: (() -> WatchRitual?)?) {
    if (!state.hasRinseSky()) return
    val r = requireNotNull(state.ritual)
    val art = remember { RinseArt() }
    val moving = !r.paused && !state.reduceMotion && project != null
    val elapsed = remember(r.sessionId, moving) { mutableFloatStateOf(r.stageElapsed.toFloat()) }
    if (moving) {
        LaunchedEffect(r.sessionId, project) {
            while (true) {
                delay(84)
                withFrameNanos {
                    val frame = project()
                    if (frame?.stage == WatchRitualStage.RINSE) elapsed.floatValue = frame.stageElapsed.toFloat()
                }
            }
        }
    }
    Canvas(Modifier.fillMaxSize().graphicsLayer()) {
        val t = if (state.reduceMotion) 0f else if (moving) elapsed.floatValue else r.stageElapsed.toFloat()
        val drain = if (state.reduceMotion) 0f else rinseDrain(r.rinseSec.toFloat() - t)
        with(art) { paint(t, drain, round) }
    }
}

/** Reuse the gradient shaders and contours. Coordinates are in a 200-unit square. */
private class RinseArt {
    private val middle = Offset(100f, 100f)
    private val night = Brush.radialGradient(
        0f to Color(0xFF03020A), .65f to Color(0xFF090518), .92f to Color(0xFF211049),
        1f to Color(0xFF0D0821), center = middle, radius = 102f,
    )
    private val clockShade = Brush.radialGradient(
        0f to Color(0xF8050312), .45f to Color(0xE6050312), 1f to Color.Transparent,
        center = Offset(30f, 32f), radius = 39f,
    )
    private val violet = Brush.radialGradient(
        .72f to Color(0xFF240E52), .79f to Color(0xFF492390), .84f to Color(0xFF9151D7),
        .87f to Color(0xFFE6B8FF), .89f to Color(0xFFB568F6), .93f to Color(0xFF6834C4),
        .97f to Color(0xFF37106B), 1f to Color(0xFF100727), center = middle, radius = 100f,
    )
    private val ribbon = Path().apply {
        moveTo(72f, 7f)
        cubicTo(29f, 19f, 2f, 56f, 3f, 103f)
        cubicTo(4f, 142f, 31f, 181f, 78f, 192f)
        cubicTo(36f, 174f, 12f, 142f, 22f, 99f)
        cubicTo(27f, 76f, 6f, 51f, 72f, 7f)
        close()
    }
    private val glint = Path().apply {
        moveTo(50f, 22f)
        cubicTo(26f, 36f, 6f, 67f, 9f, 109f)
        cubicTo(10f, 124f, 17f, 138f, 31f, 152f)
        cubicTo(9f, 121f, 15f, 98f, 15f, 80f)
        cubicTo(15f, 55f, 29f, 38f, 50f, 22f)
        close()
    }
    private val curl = Path().apply {
        moveTo(-98f, 3f)
        cubicTo(-80f, -76f, 35f, -89f, 45f, -9f)
        cubicTo(51f, 42f, -25f, 49f, -24f, 2f)
        cubicTo(-24f, -17f, -2f, -20f, 6f, -5f)
        cubicTo(-3f, -16f, -21f, -15f, -21f, 4f)
        cubicTo(-21f, 35f, 37f, 37f, 36f, -7f)
        cubicTo(35f, -66f, -63f, -64f, -98f, 3f)
        close()
    }
    private val foam = Stroke(1f)

    fun DrawScope.paint(t: Float, drain: Float, round: Boolean) {
        val sx = size.width / 200f
        val sy = size.height / 200f
        scale(sx, sy, Offset.Zero) {
            drawRect(night, size = Size(200f, 200f))
            val flow = sin(t * 1.65f)
            val fade = 1f - drain * drain * (3f - 2f * drain)
            for (side in 0..1) {
                val sign = if (side == 0) 1f else -1f
                scale(sign, 1f, middle) {
                    rotate(sign * flow * 10f + drain * 46f, middle) {
                        translate(flow * sign * 2.5f) {
                            drawPath(ribbon, violet, alpha = fade * .82f)
                            drawPath(glint, Color(0xFFE6C2FF), alpha = fade * .44f)
                        }
                    }
                    for (i in 0..3) {
                        val k = i * 1.93f + side
                        val y = 54f + 26f * i + 7f * sin(k + t * 1.15f)
                        val dy = y - 100f
                        val inset = if (round) 100f - sqrt(96f * 96f - dy * dy) else 4f
                        val x = inset + 7f + 5f * cos(k + t * .92f)
                        val b = Offset(x, y)
                        val radius = 1.6f + i * .42f
                        drawCircle(Color(0xFFC6BDFF), radius, b, alpha = fade * .82f, style = foam)
                        drawCircle(Color.White, .85f, b - Offset(radius * .36f, radius * .48f), alpha = fade)
                    }
                    val gleam = sin(2.2f * t + side * 2f)
                    star(Offset(if (round) 30f else 9f, 44f + 3f * flow * sign), 4f + gleam, Color(0xFFFFEDFF), fade)
                    dot(Offset(41f, 168f + 3f * sign * flow), 2.7f, Color(0xFFD6C9FF), fade)
                }
            }
            // Leave the square watch's left-aligned timer clear throughout the swing.
            if (!round) drawCircle(clockShade, 39f, Offset(30f, 32f))
            if (drain > 0f) {
                val radius = 1f - .90f * drain * drain
                translate(100f, 82f) {
                    scale(radius, radius * .32f, Offset.Zero) {
                        rotate(250f * drain, Offset.Zero) {
                            for (angle in 0..2) rotate(120f * angle, Offset.Zero) {
                                drawPath(curl, Color(0xFFBE8CFF), alpha = .56f * (drain * 4f).coerceAtMost(1f))
                            }
                        }
                    }
                }
            }
        }
    }
}

// A five-pointed star and, for the tiny lights, a dot. Both are sized to light about
// 0.78 * radius * radius, so the sky is no brighter for the shape.
private val starPath by lazy {
    Path().apply {
        for (i in 0 until 10) {
            val a = i * PI / 5 - PI / 2
            val r = if (i % 2 == 0) .833 else .833 * .382
            val x = (r * cos(a)).toFloat()
            val y = (r * sin(a)).toFloat()
            if (i == 0) moveTo(x, y) else lineTo(x, y)
        }
        close()
    }
}

private fun DrawScope.star(at: Offset, radius: Float, color: Color, opacity: Float = 1f) {
    translate(at.x, at.y) {
        scale(radius, radius, Offset.Zero) { drawPath(starPath, color, alpha = opacity) }
    }
}

private fun DrawScope.dot(at: Offset, radius: Float, color: Color, opacity: Float = 1f) {
    drawCircle(color, radius * .5f, at, alpha = opacity)
}

/** Attached to the smile so the constellation scrolls away with it, never behind the reward text. */
internal fun Modifier.rinseConstellation(points: Int): Modifier = if (points <= 0) this else drawWithCache {
    val r = size.height * .1f
    // the same burst on both sides of the smile, its glow kept small enough to stay on the glass
    val sides = listOf(-size.width * .088f, size.width * 1.088f).map { x ->
        val at = Offset(x, size.height * .60f)
        at to Brush.radialGradient(
            0f to Color(0xFFF0A344), .37f to Color(0xFF953961), .66f to Color(0xFF411D6D),
            1f to Color.Transparent, center = at, radius = r * 1.5f,
        )
    }
    onDrawBehind {
        for ((at, halo) in sides) {
            drawCircle(halo, r * 1.5f, at)
            star(at, r * 1.1f, Color(0xFFFFEC9F))
            for (i in 0 until points) {
                val a = 2.0 * PI * i / points
                val spot = at + Offset(cos(a).toFloat(), sin(a).toFloat()) * (r * 1.36f)
                dot(spot, r * .3f, Color(0xFFFFCC69))
            }
        }
    }
}
