package org.mouthlife.plaque.wear.shortcut

import android.content.Context
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.material3.ButtonColors
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.LayoutModifier
import androidx.wear.protolayout.modifiers.clickable
import androidx.wear.protolayout.modifiers.contentDescription
import androidx.wear.protolayout.types.LayoutColor
import androidx.wear.protolayout.types.LayoutString
import androidx.wear.tiles.TileBuilders
import org.mouthlife.plaque.wear.R
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ui.WatchLook

/**
 * The "Brush" Tile (docs/wearos-plan.md, slice W4b): the app's name, the brush mark on its round
 * panel, and one gold "Brush" button at the bottom edge that opens the app on Ready, in the Ready
 * face's colours (dark glass, gold Start with purple words). Material 3 for Wear tiles, with the
 * system's dynamic colours turned off so the Tile stays MouthLife's purple and gold.
 *
 * Only the button can be tapped, so only it is a pill (§2: a title or a picture never looks like a
 * button); the mark is a picture TalkBack does not stop on, and the button carries the TalkBack
 * name ("Brush, MouthLife"). The Tile shows no progress and no reward: nothing on it changes with
 * time, so it is never refreshed on a timer, only when the coach language changes.
 */
object BrushTile {
    /** The brush mark's id in the Tile's resources (the mark on its round panel). */
    const val MARK = "brush_mark"

    /** Bumped whenever a picture the Tile uses changes, so the system fetches the new one. */
    const val RESOURCES_VERSION = "1"

    private fun c(color: Color) = LayoutColor(color.toArgb())

    /** The watch's purple and gold (WatchLook), as a Material 3 scheme. */
    val colors: ColorScheme = ColorScheme(
        primary = c(WatchLook.gold),
        onPrimary = c(WatchLook.purple),
        primaryContainer = c(WatchLook.gold),
        onPrimaryContainer = c(WatchLook.purple),
        secondary = c(WatchLook.brightPurple),
        onSecondary = c(WatchLook.background),
        surfaceContainer = c(WatchLook.panel),
        onSurface = c(WatchLook.text),
        onSurfaceVariant = c(WatchLook.soft),
        background = c(WatchLook.background),
        onBackground = c(WatchLook.text),
    )

    fun layout(context: Context, device: DeviceParameters, lang: CoachLanguage): LayoutElementBuilders.LayoutElement =
        materialScope(context, device, allowDynamicTheme = false, defaultColorScheme = colors) {
            primaryLayout(
                titleSlot = { text(LayoutString(ShortcutCopy.APP_NAME), color = c(WatchLook.lavender)) },
                mainSlot = { markOnPanel(device) },
                bottomSlot = {
                    textEdgeButton(
                        onClick = clickable(ShortcutLaunch.tileAction(context), id = CLICK_ID),
                        modifier = LayoutModifier.contentDescription(ShortcutCopy.description(lang)),
                        colors = ButtonColors(containerColor = c(WatchLook.gold), labelColor = c(WatchLook.purple)),
                    ) {
                        text(LayoutString(ShortcutCopy.label(lang)), typography = Typography.LABEL_LARGE, color = c(WatchLook.purple))
                    }
                },
            )
        }

    /**
     * The brush mark on its round panel, about 40% of the screen across. The panel is part of the
     * picture (`brush_mark_panel`), so every tile renderer draws the same circle.
     */
    private fun markOnPanel(device: DeviceParameters): LayoutElementBuilders.LayoutElement {
        val side = DimensionBuilders.dp(minOf(device.screenWidthDp, device.screenHeightDp) * 0.4f)
        return LayoutElementBuilders.Image.Builder()
            .setResourceId(MARK)
            .setWidth(side)
            .setHeight(side)
            .build()
    }

    fun tile(context: Context, device: DeviceParameters, lang: CoachLanguage): TileBuilders.Tile =
        TileBuilders.Tile.Builder()
            .setResourcesVersion(RESOURCES_VERSION)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(layout(context, device, lang)))
            .build()

    fun resources(): ResourceBuilders.Resources = ResourceBuilders.Resources.Builder()
        .setVersion(RESOURCES_VERSION)
        .addIdToImageMapping(
            MARK,
            ResourceBuilders.ImageResource.Builder()
                .setAndroidResourceByResId(ResourceBuilders.AndroidImageResourceByResId.Builder().setResourceId(R.drawable.brush_mark_panel).build())
                .build(),
        )
        .build()

    private const val CLICK_ID = "brush"
}
