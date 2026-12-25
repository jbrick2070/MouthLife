package org.mouthlife.plaque.wear.ui

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.modifiers.TextAutoSizeLayoutScope
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.TextUnit
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
import androidx.wear.compose.foundation.rotary.rotaryScrollable
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScrollIndicator
import androidx.wear.compose.material3.TimeSource
import androidx.wear.compose.material3.TimeText
import androidx.wear.compose.material3.timeTextCurvedText
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchWord
import kotlin.math.max
import kotlin.math.min

// The Wear OS faces in Jetpack Compose: Ready, the running face (brushing, floss, rinse and their
// Start cards), the controls and Done. Each is a function of (WatchFaceState, the frame's moment),
// as the Apple Watch faces are (WatchFaces.swift), so they draw on the JVM in tests and every frame
// shows its own moment (AGENTS invariant 8: the runtime draws each frame from its own time,
// `WatchRuntime.faceState(frameUptime = ...)`).
// Built to docs/wearos-plan.md §2: a stage title is a picture and a word, never a button's shape;
// the Done face fills the screen and scrolls below the clock with OK always at the bottom. The
// screen stays fully on while a stage runs (Q8, W4); `dimmed` draws the ambient outlines when the
// system shows its dimmed screen anyway (a still of the current moment, redrawn at each ambient tick).

/** Test tags of the pieces the tests look for. */
object FaceTags {
    const val STAGE_TITLE = "stageTitle"
    const val DONE_SCROLL = "doneScroll"
    const val READY_SCROLL = "readyScroll"
    const val CONTROLS_SCROLL = "controlsScroll"
    const val OK = "ok"
    const val READY_BUTTON = "readyButton"
    const val START = "start"
    const val MORE = "more"
    const val ACTIVE_STATUS = "activeStatus"
}

/** The watch app's one screen: Ready, the running face, the controls or Done, under the clock. */
@Composable
fun WatchRoot(
    state: WatchFaceState,
    onAction: (FaceAction) -> Unit,
    modifier: Modifier = Modifier,
    timeSource: TimeSource? = null,
    projectRinse: (() -> WatchRitual?)? = null,
) {
    MaterialTheme {
        CompositionLocalProvider(LocalWatchLanguage provides state.language) {
            BoxWithConstraints(modifier.fillMaxSize().background(WatchLook.background)) {
                val screen = WearScreen(maxWidth.value, maxHeight.value, LocalConfiguration.current.isScreenRound)
                RinseSky(state, screen.round, projectRinse)
                when (state.face()) {
                    WatchFace.READY -> ReadyFace(state, screen, onAction)
                    WatchFace.ACTIVE -> ActiveFace(state, screen, onAction)
                    WatchFace.CONTROLS -> ControlsFace(state, screen, onAction)
                    WatchFace.DONE -> DoneFace(state, screen, onAction)
                }
                // the system clock in its row at the top; nothing scrolls under it
                if (timeSource != null) {
                    TimeText(timeSource = timeSource) { time -> timeTextCurvedText(time) }
                } else {
                    TimeText { time -> timeTextCurvedText(time) }
                }
            }
        }
    }
}

// ---- Shared pieces

private fun Modifier.place(box: DpBox): Modifier = offset(box.left.dp, box.top.dp).size(box.width.dp, box.height.dp)

/**
 * A size in dp as the text size that draws at exactly that size in this density: converted through
 * its own font scaling, which on API 34 and later is non-linear (W3d; dividing by the font scale drew
 * large text smaller than meant). The faces draw their text in [textDensity], where this is plain sp.
 */
internal fun Density.fixed(sizeDp: Float): TextUnit = sizeDp.dp.toSp()

/**
 * The density the faces' text is drawn in: the screen's, without the font scale. The layouts apply
 * the font scale themselves where words should grow (WearLayout), and the running face's sizes do
 * not grow at all, so every size given in dp is drawn at exactly that size at every font scale (W3d).
 * Android's non-linear font scaling would otherwise apply on top: to the font size, and to a line
 * height in sp in proportion to the font size as shrunk to fit (a two-line "Between teeth" drew
 * smaller at font 1.24 than at 1.0 though its sizes are the same).
 */
@Composable
private fun textDensity(): Density {
    val d = LocalDensity.current
    return remember(d.density) { Density(d.density, 1f) }
}

/** The coach language the face's words are drawn in, for how lines break ([ChineseWords]). */
internal val LocalWatchLanguage = staticCompositionLocalOf { CoachLanguage.ENGLISH }

/**
 * [text] as drawn in the face's language: in Chinese each word's characters are joined, so a line
 * breaks only between words (W3d). TalkBack still reads the copy as written.
 */
@Composable
private fun drawn(text: String): Pair<String, Modifier> {
    val lang = LocalWatchLanguage.current
    val shown = remember(text, lang) { ChineseWords.keepWhole(text, lang) }
    if (shown == text) return text to Modifier
    return shown to Modifier.clearAndSetSemantics { this.text = AnnotatedString(text) }
}

/**
 * Lines break between words, and in Japanese and Korean between phrases (Android's phrase-based
 * breaking), never inside one; balanced, so a centred two-line label has two even lines.
 */
internal val Lines = LineBreak(LineBreak.Strategy.Balanced, LineBreak.Strictness.Strict, LineBreak.WordBreak.Phrase)

/**
 * One or two lines of text at [sizeDp], shrinking (to [minScale], §7: 0.6, and never under 12 dp,
 * WO-V14: [textFloor]) only when a word does not fit its line; then it wraps (up to [maxLines]).
 */
@Composable
private fun FitText(
    text: String,
    sizeDp: Float,
    color: Color,
    modifier: Modifier = Modifier,
    weight: FontWeight = FontWeight.Black,
    maxLines: Int = 1,
    align: TextAlign = TextAlign.Center,
    minScale: Float = MIN_TEXT_SCALE,
    shadow: Shadow? = null,
    digits: Boolean = false,
    glass: GlassSpot? = null,
) {
    val d = textDensity()
    val (shown, words) = drawn(text)
    val size = d.fixed(sizeDp)
    val style = TextStyle(
        color = color,
        fontSize = size,
        fontWeight = weight,
        textAlign = align,
        // (in ems, so it shrinks with the letters: two lines stay together in the pill's middle)
        lineHeight = 1.12.em,
        shadow = shadow,
        fontFeatureSettings = if (digits) "tnum" else null,
        lineBreak = Lines,
    )
    val probe = rememberProbeHooks()
    CompositionLocalProvider(LocalDensity provides d) {
        BasicText(
            text = shown,
            modifier = modifier.then(probe.modifier).then(words),
            style = style,
            onTextLayout = probe.onTextLayout,
            maxLines = maxLines,
            autoSize = WholeWords(size, d.fixed(textFloor(sizeDp, minScale)), d.fixed(max(0.5f, sizeDp * 0.02f)), glass),
        )
    }
}

/**
 * Where a text's box starts on a round screen (dp, screen coordinates), for text that sits where the
 * glass curves (Ready's edge button): its letters must be inside the glass, not only its box.
 */
private data class GlassSpot(val screen: WearScreen, val left: Float, val top: Float) {
    /** Whether every line's ink (its glyphs as drawn, measured with the font) is on the glass. */
    fun holds(r: TextLayoutResult, d: Density): Boolean {
        val style = r.layoutInput.style
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.DEFAULT, (style.fontWeight ?: FontWeight.Normal).weight, false)
            textSize = with(d) { style.fontSize.toPx() }
        }
        val text = r.layoutInput.text.text
        val ink = android.graphics.Rect()
        for (i in 0 until r.lineCount) {
            val line = text.substring(r.getLineStart(i), r.getLineEnd(i)).trimEnd()
            if (line.isBlank()) continue
            paint.getTextBounds(line, 0, line.length, ink)
            val x = r.getLineLeft(i)
            val y = r.getLineBaseline(i)
            val box = DpBox(
                left + (x + ink.left) / d.density, top + (y + ink.top) / d.density,
                left + (x + ink.right) / d.density, top + (y + ink.bottom) / d.density,
            )
            if (!screen.contains(box, tolerance = 0f)) return false
        }
        return true
    }
}

/**
 * Shrinks text step by step until it fits its box without breaking a word across two lines (a long
 * word such as "Outside" shrinks rather than splitting as "Outsi-de"), and, at a [glass] spot, until
 * its letters are inside the round glass (W3d: "Empezar" at the largest text); below [min] it is
 * clipped.
 */
private data class WholeWords(val max: TextUnit, val min: TextUnit, val step: TextUnit, val glass: GlassSpot? = null) : TextAutoSize {
    override fun TextAutoSizeLayoutScope.getFontSize(constraints: Constraints, text: AnnotatedString): TextUnit {
        var size = max.value
        while (size > min.value) {
            val r = performLayout(constraints, text, size.sp)
            if (!r.hasVisualOverflow && !r.splitsAWord(text.text) && glass?.holds(r, this) != false) return size.sp
            size -= step.value
        }
        return min
    }
}

/**
 * Whether a line ends inside a word: between two letters of a script that puts spaces between words
 * (Latin, Cyrillic, Korean Hangul), between two kana (タ/ップ, いち/ど), where Android's phrase
 * breaking is not there to help, or inside a Chinese word kept whole ([ChineseWords]: a word too
 * wide for its line is broken anyway, so the text shrinks instead). A break between two Chinese
 * characters of different words is allowed.
 */
private fun TextLayoutResult.splitsAWord(text: String): Boolean {
    for (i in 0 until lineCount - 1) {
        val end = getLineEnd(i)
        if (end <= 0 || end >= text.length) continue
        val a = text[end - 1]
        val b = text[end]
        if (a == ChineseWords.JOIN || b == ChineseWords.JOIN) return true
        if (!a.isLetterOrDigit() || !b.isLetterOrDigit()) continue
        if (a.code < 0x2E80 && b.code < 0x2E80) return true
        if (a.isHangul() && b.isHangul()) return true
        if (a.isKana() && b.isKana()) return true
    }
    return false
}

private fun Char.isKana(): Boolean = code in 0x3041..0x30FC

private fun Char.isHangul(): Boolean = code in 0xAC00..0xD7A3

/** Text that wraps and never shrinks (the Done face's status lines, §2.2). */
@Composable
private fun WrapText(text: String, sizeDp: Float, color: Color, modifier: Modifier = Modifier, weight: FontWeight = FontWeight.Bold) {
    val d = textDensity()
    val (shown, words) = drawn(text)
    val probe = rememberProbeHooks()
    CompositionLocalProvider(LocalDensity provides d) {
        BasicText(
            text = shown,
            modifier = modifier.then(probe.modifier).then(words),
            onTextLayout = probe.onTextLayout,
            style = TextStyle(color = color, fontSize = d.fixed(sizeDp), fontWeight = weight, textAlign = TextAlign.Center, lineHeight = d.fixed(sizeDp * 1.15f), lineBreak = Lines),
        )
    }
}

/**
 * A short fade where a scrolling part meets the clock's row (and, when [bottomDp] is set, a button
 * below it), so words leave softly, never cut in half.
 */
private fun Modifier.fadeTop(heightDp: Float, bottomDp: Float = 0f): Modifier = graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen, clip = true)
    .drawWithContent {
        drawContent()
        val h = heightDp * density
        drawRect(
            Brush.verticalGradient(listOf(Color.Transparent, Color.Black), startY = 0f, endY = h),
            size = Size(size.width, h),
            blendMode = BlendMode.DstIn,
        )
        if (bottomDp > 0f) {
            val b = bottomDp * density
            drawRect(
                Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = size.height - b, endY = size.height),
                topLeft = Offset(0f, size.height - b),
                size = Size(size.width, b),
                blendMode = BlendMode.DstIn,
            )
        }
    }

/** [fadeTop] that is nothing at rest and grows to [heightDp] with the scroll (read while drawing). */
private fun Modifier.fadeTopAsScrolled(scroll: ScrollState, heightDp: Float): Modifier =
    graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen, clip = true)
        .drawWithContent {
            drawContent()
            val h = min(scroll.value.toFloat(), heightDp * density)
            if (h <= 0f) return@drawWithContent
            drawRect(
                Brush.verticalGradient(listOf(Color.Transparent, Color.Black), startY = 0f, endY = h),
                size = Size(size.width, h),
                blendMode = BlendMode.DstIn,
            )
        }

/** The crown (rotary input) scrolls the face, as it does every Wear OS list. */
@Composable
private fun Modifier.crown(scroll: ScrollState): Modifier {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    return rotaryScrollable(RotaryScrollableDefaults.behavior(scroll), focus)
}

/** OK / Start along the bottom edge: on a round screen its bottom follows the glass (Wear OS's edge button). */
private class EdgeButtonShape(private val round: Boolean, private val corner: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val c = corner * density.density
        val top = Path().apply {
            addRoundRect(RoundRect(Rect(0f, 0f, size.width, size.height), topLeft = cr(c), topRight = cr(c), bottomLeft = cr(if (round) 0f else c * 0.6f), bottomRight = cr(if (round) 0f else c * 0.6f)))
        }
        if (!round) return Outline.Generic(top)
        // the screen's circle, in the button's own frame (the button spans the screen's width at its bottom)
        val r = size.width / 2
        val glass = Path().apply { addOval(Rect(Offset(size.width / 2, size.height - r), r)) }
        return Outline.Generic(Path().apply { op(glass, top, PathOperation.Intersect) })
    }

    private fun cr(r: Float) = androidx.compose.ui.geometry.CornerRadius(r, r)
}

private fun fillOf(style: ButtonStyle): Color = when (style) {
    ButtonStyle.GOLD -> WatchLook.gold
    ButtonStyle.TILE -> WatchLook.panel
    ButtonStyle.DANGER -> WatchLook.danger
}

private fun textOf(style: ButtonStyle): Color = if (style == ButtonStyle.GOLD) WatchLook.purple else WatchLook.text

private fun Modifier.button(label: String, onClick: () -> Unit): Modifier =
    clickable(role = Role.Button, onClickLabel = null, onClick = onClick)
        .clearAndSetSemantics {
            contentDescription = label
            role = Role.Button
            onClick { onClick(); true }
        }

@Composable
private fun EdgeButton(screen: WearScreen, box: DpBox, label: String, style: ButtonStyle, fontSize: Float, dimmed: Boolean, tag: String, onClick: () -> Unit) {
    val shape = EdgeButtonShape(screen.round, if (screen.round) box.height / 2 else box.corner)
    val outlineOnly = dimmed && style == ButtonStyle.GOLD
    val border = when {
        outlineOnly -> 2.dp to WatchLook.gold
        style == ButtonStyle.TILE -> 3.dp to WatchLook.gold
        style == ButtonStyle.DANGER -> 3.dp to Color.White
        else -> 0.dp to Color.Transparent
    }
    Box(
        Modifier.place(box)
            .clip(shape)
            .background(if (outlineOnly) Color.Transparent else fillOf(style))
            .border(border.first, border.second, shape)
            .testTag(tag)
            .button(label, onClick),
        contentAlignment = Alignment.TopCenter,
    ) {
        val top = box.height * if (screen.round) 0.16f else 0.2f
        val width = if (screen.round) 0.62f else 0.86f
        // on a round screen the label sits where the glass curves: at the largest text a wide word
        // ("Empezar", "スタート") shrinks until its letters are inside the glass
        val glass = if (screen.round) GlassSpot(screen, box.centerX - box.width * width / 2, box.top + top) else null
        FitText(
            label, fontSize, if (outlineOnly) WatchLook.gold else textOf(style),
            Modifier.padding(top = top.dp).fillMaxWidth(width),
            glass = glass,
        )
    }
}

/** The reward: "+100 F⁻", a star beside it for a Habit Stamp, a check when nothing more could be earned. */
@Composable
private fun RewardRow(reward: Reward, sizeDp: Float, dimmed: Boolean, modifier: Modifier = Modifier) {
    val color = WatchLook.gold.copy(alpha = if (dimmed) 0.85f else 1f)
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy((sizeDp * 0.2f).dp)) {
        // the star and the check keep their size; in a narrow row the number shrinks, not them: to 0.8
        // as a rule (the layouts plan for that), and further, never below §7's 0.6, only where it would
        // otherwise lose its "F⁻" (W3d: round Done in Chinese, Japanese and Korean at the largest
        // text, where the taller title leaves the reward a narrower band of glass)
        reward.ions?.let { FitText(it, sizeDp, color, Modifier.weight(1f, fill = false), minScale = MIN_TEXT_SCALE, digits = true) }
        if (reward.star) StarIcon(color, Modifier.size((sizeDp * 0.85f).dp))
        if (reward.check) CheckIcon(color, Modifier.size((sizeDp * 0.9f).dp))
    }
}

// ---- Ready

@Composable
private fun ReadyFace(state: WatchFaceState, screen: WearScreen, onAction: (FaceAction) -> Unit) {
    val m = ReadyModel.of(state)
    val s = LocalDensity.current.fontScale
    val u = screen.unit
    val edge = edgeButton(screen)
    val viewport = DpBox(0f, clockRow(screen), screen.widthDp, edge.top)
    val pad = if (screen.round) 0.1f * u else 0.05f * u
    val scroll = rememberScrollState()
    val fade = u * 0.04f
    // centred under the clock when everything fits; on the first screen no words sit in the fades or
    // behind Start: the smile shrinks, or steps aside, for the install line (then the brush, floss
    // and rinse icons too, in the longest languages at the largest text), and the last brush starts
    // below the first screen when it does not fit there whole (W3c)
    val fold = Fold(
        screen, top = viewport.top, minHeight = viewport.height, firstTop = fade, firstBottom = viewport.height - fade,
        padH = pad, padTop = u * 0.01f, padBottom = u * 0.01f, spacing = u * 0.01f,
        center = true, glass = false, fold = true,
    )
    Box(Modifier.place(viewport).fadeTop(fade, fade)) {
        Column(
            Modifier.fillMaxSize().verticalScroll(scroll).crown(scroll).testTag(FaceTags.READY_SCROLL),
        ) {
            FoldColumn(fold, Modifier.fillMaxWidth()) {
                SmileMouth(
                    state.dimmed,
                    Modifier.piece(Piece(PieceRole.PICTURE, minWidth = u * 0.22f, maxWidth = u * 0.38f, maxHeight = u * 0.26f, hide = true)),
                )
                FitText(
                    m.time, u * 0.14f, WatchLook.text,
                    Modifier.piece(Piece(PieceRole.STAY, text = true)).clearAndSetSemantics { contentDescription = m.timeSpoken },
                    digits = true,
                )
                Row(
                    Modifier.piece(Piece(PieceRole.EXTRA)).clearAndSetSemantics { },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy((u * 0.03f).dp),
                ) {
                    val icon = (u * 0.1f).dp
                    ToothbrushIcon(Modifier.size(icon))
                    ChevronIcon(Modifier.size(icon * 0.5f))
                    FlossPickIcon(Modifier.size(icon))
                    if (m.showRinse) {
                        ChevronIcon(Modifier.size(icon * 0.5f))
                        RinseCupIcon(state.dimmed, Modifier.size(icon))
                    }
                }
                m.installLine?.let { WrapText(it, u * 0.085f * s, WatchLook.lavender, Modifier.piece(Piece(PieceRole.STAY, text = true))) }
                if (m.lastBrushTitle != null && m.lastBrushReward != null) {
                    Column(
                        Modifier.piece(Piece(PieceRole.FOLD, text = true)).clearAndSetSemantics { contentDescription = m.lastBrushSpoken.orEmpty() },
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        WrapText(m.lastBrushTitle, u * 0.08f * s, WatchLook.soft)
                        RewardRow(m.lastBrushReward, u * 0.11f, state.dimmed)
                    }
                }
            }
        }
    }
    if (screen.round && scroll.maxValue > 0) ScrollIndicator(scroll, Modifier.fillMaxSize().wrapContentSize(Alignment.CenterEnd))
    EdgeButton(
        screen, edge, m.button, if (m.action == FaceAction.RESUME) ButtonStyle.TILE else ButtonStyle.GOLD,
        max(16f, 0.11f * u) * min(s, 1.2f), state.dimmed, FaceTags.READY_BUTTON,
    ) { onAction(m.action) }
}

// ---- The running face

/** How strong the mouth is drawn behind a stage's title. */
private const val QUIET_MOUTH = 0.45f

/** The title that names a stage as it starts: its picture and one big word, nothing round them (§2.1). */
@Composable
fun StageTitle(word: WatchWord, lang: CoachLanguage, width: Dp, dimmed: Boolean, modifier: Modifier = Modifier) {
    val w = width.value
    val color = when (word) {
        WatchWord.FLOSS -> WatchLook.brightPurple
        WatchWord.RINSE -> WatchLook.rinse
        else -> WatchLook.gold
    }
    val glow = if (dimmed) Color.Black else WatchLook.background
    Column(
        modifier
            .widthIn(max = (w * 0.9f).dp)
            .testTag(FaceTags.STAGE_TITLE)
            // a heading, not a button: no click, no role (the floss title was taken for a button)
            .semantics(mergeDescendants = true) { heading() }
            // a dark glow that fades to nothing well inside the edge: no outline, no fill to the edge
            .drawBehind {
                withTransform({ scale(1f, size.height / size.width, center) }) {
                    drawCircle(
                        Brush.radialGradient(
                            0f to glow.copy(alpha = 0.82f), 0.45f to glow.copy(alpha = 0.6f), 0.88f to Color.Transparent,
                            center = center, radius = size.width / 2,
                        ),
                        radius = size.width / 2, center = center,
                    )
                }
            }
            .padding(vertical = (w * 0.05f).dp, horizontal = (w * 0.09f).dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy((w * 0.015f).dp),
    ) {
        val picture = Modifier.size((w * 0.2f).dp).graphicsLayer { alpha = if (dimmed) 0.7f else 1f }
        when (word) {
            WatchWord.FLOSS -> FlossPickIcon(picture)
            WatchWord.RINSE -> RinseCupIcon(dimmed, picture)
            else -> ToothbrushIcon(picture)
        }
        // (drawn in the title's own language, which may be asked for apart from a face)
        CompositionLocalProvider(LocalWatchLanguage provides lang) {
            val title = org.mouthlife.plaque.wear.ritual.WatchCopy.word(word, lang)
            val size = w * 0.16f
            // no smaller than the shared floor (WO-V14); a title too long for one line there takes two
            val d = textDensity()
            val measurer = rememberTextMeasurer()
            val lines = remember(title, size, d) {
                val atFloor = measurer.measure(title, TextStyle(fontSize = d.fixed(textFloor(size)), fontWeight = FontWeight.Black), maxLines = 1, density = d)
                if (atFloor.size.width / d.density > w * (0.9f - 2 * 0.09f)) 2 else 1
            }
            FitText(
                title, size, color,
                maxLines = lines,
                // a dark edge on every letter, so the word reads over the teeth without a box
                shadow = Shadow(Color.Black.copy(alpha = 0.9f), Offset.Zero, w * 0.03f),
            )
        }
    }
}

@Composable
private fun ActiveFace(state: WatchFaceState, screen: WearScreen, onAction: (FaceAction) -> Unit) {
    val m = ActiveModel.of(state)
    val l = ActiveLayout.of(screen)
    val dim = state.dimmed
    val r = requireNotNull(state.ritual)
    val phase = r.phase

    // the stage time (gold while paused) and, while brushing, the quarter; TalkBack meets it only
    // while it stands still, never ticking under its focus
    Box(Modifier.place(l.timer).clearAndSetSemantics { m.timeSpoken?.let { contentDescription = it } }) {
        FitText(
            m.clock, l.timerSize, if (m.paused) WatchLook.gold else WatchLook.text,
            Modifier.align(if (screen.round) Alignment.Center else Alignment.CenterStart), digits = true,
        )
        m.quarter?.let { FitText(it, l.quarterSize, WatchLook.lavender, Modifier.align(Alignment.CenterEnd), weight = FontWeight.Bold) }
    }

    // the mouth: close on the teeth being brushed, pulled back (tipped away a little) around each new quarter
    val brushing = m.stage == WatchRitualStage.BRUSHING
    val focus = if (brushing) phase.quadrant else null
    // with the system's animations off (Settings, Accessibility, Remove animations) the camera cuts
    // straight to its new place, as it does on the dimmed screen
    val move = if (dim || state.reduceMotion) snap() else tween<Float>(700)
    val zoom by animateFloatAsState(if (m.zoomed) 1f else 0f, move, label = "camera")
    val glide = if (dim || state.reduceMotion) snap() else tween<Float>(300)
    val tooth by animateFloatAsState((m.brushTooth ?: 0).toFloat(), glide, label = "brush")
    // the pick jumps to the other arch, glides gap to gap along one
    val contact = (m.floss?.contact ?: 0).toFloat()
    val gap = remember(m.floss?.upper) { Animatable(contact) }
    LaunchedEffect(gap, contact, glide) { gap.animateTo(contact, glide) }
    // while a stage's title stands, the mouth waits dimly behind it, then brightens as the stage
    // begins (the dimmed screen's thin outlines stay as they are)
    val strength by animateFloatAsState(
        if (m.title != null && !dim) QUIET_MOUTH else 1f,
        if (dim || state.reduceMotion) snap() else tween(250),
        label = "quiet",
    )
    val quiet = Modifier.graphicsLayer { alpha = strength }
    Box(
        Modifier.place(l.mouth)
            .clipToBounds()
            .graphicsLayer { rotationX = 8f * (1f - zoom); cameraDistance = 6f * density }
            .testTag(FaceTags.ACTIVE_STATUS)
            // TalkBack: where and how to brush, announced politely when it changes (never the clock)
            .clearAndSetSemantics {
                contentDescription = m.cue
                liveRegion = LiveRegionMode.Polite
            },
    ) {
        // read while drawing, so a glide redraws the brush and not the whole face; the mouth keeps its
        // own layer, so it is not drawn again under the gliding brush
        MouthMap(m.mouth, dim, focus, { zoom }, Modifier.fillMaxSize().then(quiet))
        if (brushing) {
            // (the dimmed face draws outlines only)
            if (!dim) MouthEdges({ zoom }, Modifier.fillMaxSize())
            MouthPacer(phase.quadrant, phase.surface, { tooth }, focus, { zoom }, dim, Modifier.fillMaxSize().then(quiet))
        }
        m.floss?.let { f ->
            FlossPacer(f.upper, { gap.value }, dim, Modifier.fillMaxSize().then(quiet))
        }
    }
    // the big 3-2-1, for the eyes only: the wrist and the voice carry it, so TalkBack does not read it
    m.countdown?.let { digit ->
        Box(Modifier.place(l.mouth).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
            FitText("$digit", l.countdownSize, WatchLook.gold, shadow = Shadow(Color.Black.copy(alpha = 0.9f), Offset.Zero, 8f))
        }
    }
    // each stage announces itself: "Brush", "Floss", "Rinse", with its picture
    if (m.title != null) {
        Box(Modifier.place(l.mouth).wrapContentSize(unbounded = true), contentAlignment = Alignment.Center) {
            StageTitle(m.title, state.language, (if (screen.round) screen.unit * 0.75f else screen.unit * 0.85f).dp, dim)
        }
    }

    // how far through this step: a gold bar on a dark purple track (outlines when dimmed)
    Box(
        Modifier.place(l.bar).clearAndSetSemantics { }.drawBehind {
            val h = size.height
            val filled = max(h, size.width * m.progress)
            val radius = androidx.compose.ui.geometry.CornerRadius(h / 2, h / 2)
            if (dim) {
                drawRoundRect(WatchLook.idle, cornerRadius = radius, style = androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
                drawRoundRect(WatchLook.gold.copy(alpha = 0.8f), size = Size(filled, h), cornerRadius = radius, style = androidx.compose.ui.graphics.drawscope.Stroke(1.5.dp.toPx()))
            } else {
                drawRoundRect(WatchLook.panel, cornerRadius = radius)
                if (m.progress > 0f) drawRoundRect(WatchLook.gold, size = Size(filled, h), cornerRadius = radius)
            }
        },
    )

    // the row: the big word, or the one big Start / Resume; and "⋯"
    val corner = RoundedCornerShape(l.word.corner.dp)
    when (val b = m.bottom) {
        is ActiveBottom.StartButton -> ActionPill(l.word, b.label, b.spoken, l.wordSize * 0.85f, dim, FaceTags.START) { onAction(FaceAction.TAP_START) }
        is ActiveBottom.ResumeButton -> ActionPill(l.word, b.label, b.label, l.wordSize * 0.85f, dim, FaceTags.START) { onAction(FaceAction.TOGGLE_PAUSE) }
        is ActiveBottom.Word -> Box(
            Modifier.place(l.word)
                .clip(corner)
                .background(if (dim) Color.Transparent else WatchLook.pill)
                .border(1.dp, if (dim) WatchLook.idle else Color.Transparent, corner)
                .clearAndSetSemantics { }
                .padding(horizontal = (screen.unit * 0.04f).dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            // one big word; a long one ("Zwischen den Zähnen") may take two lines, never under the floor
            FitText(b.text, l.wordSize, WatchLook.tint(b.tint).copy(alpha = if (dim) 0.85f else 1f), Modifier.fillMaxWidth(), maxLines = 2, align = TextAlign.Start)
        }
    }
    // quiet while brushing, so it does not draw curious taps away from the mouth
    Box(
        Modifier.place(l.more)
            .clip(corner)
            .background(if (dim) Color.Transparent else WatchLook.panel)
            .border(1.5.dp, WatchLook.idleLine.copy(alpha = if (dim) 0.6f else 1f), corner)
            .testTag(FaceTags.MORE)
            .button(m.moreLabel) { onAction(FaceAction.OPEN_CONTROLS) },
        contentAlignment = Alignment.Center,
    ) {
        MoreIcon(WatchLook.lavender.copy(alpha = if (dim) 0.7f else 1f), Modifier.size((l.more.width * 0.5f).dp))
    }
}

/** Start (on a Start card) or Resume (paused): one big gold button with a play sign. */
@Composable
private fun ActionPill(box: DpBox, label: String, spoken: String, sizeDp: Float, dimmed: Boolean, tag: String, onClick: () -> Unit) {
    val shape = RoundedCornerShape(box.corner.dp)
    val content = if (dimmed) WatchLook.gold else WatchLook.purple
    Row(
        Modifier.place(box)
            .clip(shape)
            .background(if (dimmed) Color.Transparent else WatchLook.gold)
            .border(1.5.dp, if (dimmed) WatchLook.gold else Color.Transparent, shape)
            .testTag(tag)
            .button(spoken, onClick)
            .padding(horizontal = (box.height * 0.18f).dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        // the ▶ goes when the word would not fit beside it (Zahnseide), so the word is never cut; a
        // label too long for one line even at the floor (WO-V14: never under 12 dp) takes two
        val d = textDensity()
        val measurer = rememberTextMeasurer()
        val icon = sizeDp * 0.95f
        val room = box.width - 2 * box.height * 0.18f
        val wordAtSmallest = remember(label, sizeDp, d) {
            measurer.measure(label, TextStyle(fontSize = d.fixed(textFloor(sizeDp)), fontWeight = FontWeight.Black), maxLines = 1, density = d)
                .size.width / d.density
        }
        if (wordAtSmallest + icon <= room) {
            PlayIcon(content, Modifier.size((sizeDp * 0.7f).dp))
            Spacer(Modifier.width((sizeDp * 0.25f).dp))
        }
        FitText(label, sizeDp, content, maxLines = if (wordAtSmallest > room) 2 else 1)
    }
}

// ---- Controls

@Composable
private fun ControlsFace(state: WatchFaceState, screen: WearScreen, onAction: (FaceAction) -> Unit) {
    val m = ControlsModel.of(state)
    val s = LocalDensity.current.fontScale
    val u = screen.unit
    val clock = clockRow(screen)
    val viewport = DpBox(0f, clock, screen.widthDp, screen.heightDp)
    val height = max(MIN_TARGET_DP, 0.24f * u)
    val font = 0.1f * u * min(s, 1.2f)
    val corner = 0.07f * u
    val scroll = rememberScrollState()
    // on a round screen, a button the glass would cut on the first screen starts below it (W3c)
    val fold = Fold(
        screen, top = viewport.top, minHeight = viewport.height, firstTop = 0f, firstBottom = viewport.height,
        padH = u * if (screen.round) 0.1f else 0.04f,
        padTop = u * if (screen.round) 0.08f else 0.03f,
        padBottom = u * if (screen.round) 0.22f else 0.04f,
        spacing = u * 0.04f, center = false, glass = false, fold = screen.round,
    )
    Box(Modifier.place(viewport).fadeTop(u * 0.06f)) {
        Column(Modifier.fillMaxSize().verticalScroll(scroll).crown(scroll).testTag(FaceTags.CONTROLS_SCROLL)) {
            FoldColumn(fold, Modifier.fillMaxWidth()) {
                for (b in m.buttons) {
                    val shape = RoundedCornerShape(corner.dp)
                    val border = when (b.style) {
                        ButtonStyle.GOLD -> 0.dp to Color.Transparent
                        ButtonStyle.TILE -> 3.dp to WatchLook.gold
                        ButtonStyle.DANGER -> 3.dp to Color.White
                    }
                    Box(
                        Modifier.piece(Piece(PieceRole.FOLD, PieceFit.BOX, corner = corner))
                            .fillMaxWidth().heightIn(min = height.dp)
                            .clip(shape)
                            .background(fillOf(b.style))
                            .border(border.first, border.second, shape)
                            .button(b.label) { onAction(b.action) }
                            .padding(horizontal = (u * 0.04f).dp, vertical = (u * 0.02f).dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        FitText(b.label, font, textOf(b.style), Modifier.fillMaxWidth(), maxLines = 2)
                    }
                }
                Box(
                    Modifier.piece(Piece(PieceRole.FOLD, PieceFit.BOX, corner = MIN_TARGET_DP / 2))
                        .size(MIN_TARGET_DP.dp).button(m.closeSpoken) { onAction(FaceAction.CLOSE_CONTROLS) },
                    contentAlignment = Alignment.Center,
                ) {
                    CloseIcon(WatchLook.soft, Modifier.size((MIN_TARGET_DP * 0.6f).dp))
                }
            }
        }
    }
    if (screen.round && scroll.maxValue > 0) ScrollIndicator(scroll, Modifier.fillMaxSize().wrapContentSize(Alignment.CenterEnd))
}

// ---- Done

@Composable
private fun DoneFace(state: WatchFaceState, screen: WearScreen, onAction: (FaceAction) -> Unit) {
    val m = DoneModel.of(state)
    val l = DoneLayout.of(screen, LocalDensity.current.fontScale)
    val dim = state.dimmed
    val points = remember(state) { state.rinseStars() }
    val scroll = rememberScrollState()
    // one column under the clock's row, clipped there with a soft edge; OK is its last piece. On a
    // round screen the first screen shows whole pieces only, each inside the glass where it sits:
    // the smile shrinks (to half the width at most) to keep the title and the reward clear of the
    // curve, or to make room for a status line, and a status line or OK that would be cut starts
    // below the first screen (W3c)
    val fold = Fold(
        screen, top = l.viewport.top, minHeight = l.viewport.height, firstTop = 0f, firstBottom = l.viewport.height,
        padH = l.padding, padTop = l.gap, padBottom = 0f, spacing = l.gap,
        center = false, glass = screen.round, fold = screen.round, inset = l.textInset,
    )
    // the soft edge under the clock grows as the face scrolls: at rest the smile's ends stay gold
    Box(Modifier.place(l.viewport).fadeTopAsScrolled(scroll, l.gap * 3)) {
        Column(Modifier.fillMaxSize().verticalScroll(scroll).crown(scroll).testTag(FaceTags.DONE_SCROLL)) {
            FoldColumn(fold, Modifier.fillMaxWidth()) {
                SmileMouth(
                    dim,
                    Modifier.piece(Piece(PieceRole.PICTURE, minWidth = l.smileMinWidth, maxWidth = l.smileWidth, maxHeight = l.smileHeight))
                        .rinseConstellation(points),
                )
                FitText(
                    m.title,
                    l.titleSize,
                    (if (m.fullBrush) WatchLook.gold else WatchLook.lavender).copy(alpha = if (dim) 0.85f else 1f),
                    Modifier.piece(Piece(PieceRole.STAY, PieceFit.LINE, text = true)).semantics { heading() },
                    minScale = 0.72f,
                )
                // one line for TalkBack, in words: "+100 Fluoride Ions, Habit Stamp, Sent", read on
                // the reward (or the first status line when there is no reward)
                m.reward?.let {
                    RewardRow(
                        it, l.rewardSize, dim,
                        Modifier.piece(Piece(PieceRole.STAY, PieceFit.LINE, text = true, group = 1)).clearAndSetSemantics { contentDescription = m.spoken },
                    )
                }
                m.lines.forEachIndexed { i, line ->
                    val speaks = m.reward == null && i == 0
                    WrapText(
                        line.text, l.statusSize,
                        (if (line.clean) WatchLook.rinse else WatchLook.lavender).copy(alpha = if (dim) 0.8f else 1f),
                        Modifier.piece(Piece(PieceRole.FOLD, PieceFit.WORDS, text = true, group = 1))
                            .clearAndSetSemantics { if (speaks) contentDescription = m.spoken },
                    )
                }
                Column(Modifier.piece(Piece(PieceRole.BOTTOM, fullWidth = true)), horizontalAlignment = Alignment.CenterHorizontally) {
                    Spacer(Modifier.size(l.gap.dp * 2))
                    val shape = RoundedCornerShape(50)
                    val outlineOnly = dim
                    Box(
                        Modifier.size(l.okWidth.dp, l.okHeight.dp)
                            .clip(shape)
                            .background(if (outlineOnly) Color.Transparent else WatchLook.gold)
                            .border(if (outlineOnly) 2.dp else 0.dp, if (outlineOnly) WatchLook.gold else Color.Transparent, shape)
                            .testTag(FaceTags.OK)
                            .button(m.ok) { onAction(FaceAction.CLOSE) },
                        contentAlignment = Alignment.Center,
                    ) {
                        FitText(m.ok, l.okSize, if (outlineOnly) WatchLook.gold else WatchLook.purple)
                    }
                    Spacer(Modifier.size(l.okBottom.dp))
                }
            }
        }
    }
    if (screen.round && scroll.maxValue > 0) ScrollIndicator(scroll, Modifier.fillMaxSize().wrapContentSize(Alignment.CenterEnd))
}
