package org.mouthlife.plaque.wear.ui

import androidx.compose.ui.graphics.Color
import org.mouthlife.plaque.wear.ritual.BrushSurface

/**
 * Purple and gold, as on the Apple Watch (twin of Swift `WatchLook`): gold and purple are easy to
 * tell apart (also for colour-blind eyes), with a soft lavender as the third surface and water blue
 * for the rinse, so a rinse never looks like chewing.
 */
object WatchLook {
    val purple = Color(0.333f, 0.145f, 0.514f)
    val background = Color(0.05f, 0.04f, 0.07f)
    val panel = Color(0.145f, 0.102f, 0.2f)
    val pill = Color(0.165f, 0.122f, 0.227f)
    val danger = Color(0.94f, 0.27f, 0.27f)
    val gold = Color(0.992f, 0.725f, 0.153f)
    val brightPurple = Color(0.76f, 0.56f, 1.0f)
    val lavender = Color(0.91f, 0.85f, 1.0f)
    val outside = gold
    val chewing = brightPurple
    val inside = lavender
    val rinse = Color(0.42f, 0.8f, 1.0f)
    val idle = Color(0.24f, 0.18f, 0.32f)
    val doneQuarter = gold.copy(alpha = 0.45f)
    val text = Color.White
    val soft = lavender.copy(alpha = 0.75f)

    // the teeth
    val idleFill = Color(0.36f, 0.28f, 0.5f)
    val idleLine = Color(0.58f, 0.48f, 0.74f)
    val tongue = Color(0.9f, 0.45f, 0.66f)
    /** A quarter already brushed: clean, solid ivory, a little under the lit gold. */
    val cleanTooth = Color(0.78f, 0.71f, 0.62f)
    val flossArch = Color(0.56f, 0.46f, 0.74f)
    val bristle = Color(0.86f, 0.92f, 1.0f)

    fun surface(s: BrushSurface): Color = when (s) {
        BrushSurface.OUTER_CHEEK -> outside
        BrushSurface.CHEWING_GROOVES -> chewing
        BrushSurface.INNER_TONGUE -> inside
    }

    fun tint(t: Tint): Color = when (t) {
        Tint.GOLD -> gold
        Tint.FLOSS -> brightPurple
        Tint.RINSE -> rinse
        Tint.OUTSIDE -> outside
        Tint.CHEWING -> chewing
        Tint.INSIDE -> inside
        Tint.LAVENDER -> lavender
    }
}
