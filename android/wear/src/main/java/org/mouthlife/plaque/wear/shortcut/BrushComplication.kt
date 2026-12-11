package org.mouthlife.plaque.wear.shortcut

import android.app.PendingIntent
import android.content.Context
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.MonochromaticImageComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.data.SmallImage
import androidx.wear.watchface.complications.data.SmallImageComplicationData
import androidx.wear.watchface.complications.data.SmallImageType
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import org.mouthlife.plaque.wear.R
import org.mouthlife.plaque.wear.ritual.CoachLanguage

/**
 * The "Brush" complication's data (docs/wearos-plan.md, slice W4b), for the three kinds of slot a
 * watch face may offer it: short text (the word, with the white brush mark beside it), a small
 * image (the brush mark in colour, plain white when the face dims) and a monochrome icon (the white
 * mark). Each carries a TalkBack name ("Brush, MouthLife") and opens the app on Ready. Nothing on it
 * changes with time, so it is sent when chosen and again only when the coach language changes.
 */
object BrushComplication {
    /** In the manifest as SHORT_TEXT, SMALL_IMAGE and ICON (the monochrome image's manifest name). */
    val TYPES: List<ComplicationType> = listOf(ComplicationType.SHORT_TEXT, ComplicationType.SMALL_IMAGE, ComplicationType.MONOCHROMATIC_IMAGE)

    /** The data for [type] in [lang], tapping [tap] (none for a picker preview); null for another type. */
    fun data(context: Context, type: ComplicationType, lang: CoachLanguage, tap: PendingIntent?): ComplicationData? {
        val description = PlainComplicationText.Builder(ShortcutCopy.description(lang)).build()
        val white = Icon.createWithResource(context, R.drawable.brush_mark_mono)
        return when (type) {
            ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(PlainComplicationText.Builder(ShortcutCopy.label(lang)).build(), description)
                .setMonochromaticImage(MonochromaticImage.Builder(white).build())
                .setTapAction(tap)
                .build()
            ComplicationType.SMALL_IMAGE -> SmallImageComplicationData.Builder(
                SmallImage.Builder(Icon.createWithResource(context, R.drawable.brush_mark), SmallImageType.ICON).setAmbientImage(white).build(),
                description,
            )
                .setTapAction(tap)
                .build()
            ComplicationType.MONOCHROMATIC_IMAGE -> MonochromaticImageComplicationData.Builder(MonochromaticImage.Builder(white).build(), description)
                .setTapAction(tap)
                .build()
            else -> null
        }
    }
}

/** Serves the "Brush" complication to watch faces (slice W4b); bound only by the system. */
class BrushComplicationService : ComplicationDataSourceService() {
    override fun onComplicationRequest(request: ComplicationRequest, listener: ComplicationRequestListener) {
        listener.onComplicationData(
            BrushComplication.data(this, request.complicationType, ShortcutLanguage.current(this), ShortcutLaunch.complicationTap(this)),
        )
    }

    /** The picker's preview, in the watch's own language (the system caches it per locale). */
    override fun getPreviewData(type: ComplicationType): ComplicationData? =
        BrushComplication.data(this, type, ShortcutLanguage.watchOwn(), tap = null)
}
