package org.mouthlife.plaque.wear.shortcut

import android.content.ComponentName
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.MonochromaticImageComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.data.SmallImageComplicationData
import androidx.wear.watchface.complications.data.SmallImageType
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.MainActivity
import org.mouthlife.plaque.wear.R
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.runtime.FileSessionStore
import org.mouthlife.plaque.wear.runtime.JsonText
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.time.Instant

/**
 * The "Brush" complication (slice W4b): short text (the word with the brush mark), a small image
 * (the brush mark in colour, plain white when dimmed) and a monochrome icon, each in the coach
 * language, each with a TalkBack name, and each opening the app's activity.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class BrushComplicationTest {
    private val context = RuntimeEnvironment.getApplication()
    private val settingsFile = File(File(context.noBackupFilesDir, FileSessionStore.DIR_NAME), FileSessionStore.SETTINGS)

    @Before
    fun clean() {
        settingsFile.parentFile?.deleteRecursively()
    }

    private fun phoneChose(lang: CoachLanguage) {
        settingsFile.parentFile!!.mkdirs()
        settingsFile.writeText(JsonText.encode(WatchPhoneSettings(language = lang, revision = 1.0).toMap()))
    }

    private fun ComplicationText.read(): String = getTextAt(context.resources, Instant.EPOCH).toString()

    private fun Icon.isDrawable(id: Int) {
        assertEquals(Icon.TYPE_RESOURCE, type)
        assertEquals(context.packageName, resPackage)
        assertEquals(id, resId)
    }

    private fun assertOpensTheApp(data: ComplicationData) {
        val tap = data.tapAction
        assertNotNull("${data.type}: tap action", tap)
        val intent = shadowOf(tap).savedIntent
        assertEquals(ComponentName(context, MainActivity::class.java), intent.component)
        assertEquals(ShortcutLaunch.FROM_COMPLICATION, intent.getStringExtra(ShortcutLaunch.EXTRA_OPENED_FROM))
    }

    private fun request(type: ComplicationType): ComplicationData? {
        val service = Robolectric.buildService(BrushComplicationService::class.java).create().get()
        var got: ComplicationData? = null
        var calls = 0
        service.onComplicationRequest(
            ComplicationRequest(7, type, false),
            object : ComplicationDataSourceService.ComplicationRequestListener {
                override fun onComplicationData(complicationData: ComplicationData?) {
                    got = complicationData
                    calls++
                }
            },
        )
        assertEquals("$type: one answer", 1, calls)
        return got
    }

    @Test
    fun shortTextIsTheWordWithTheMarkInEveryLanguage() {
        for (lang in CoachLanguage.entries) {
            phoneChose(lang)
            val data = request(ComplicationType.SHORT_TEXT) as ShortTextComplicationData
            assertEquals(lang.code, ShortcutCopy.label(lang), data.text.read())
            assertEquals(lang.code, ShortcutCopy.description(lang), data.contentDescription!!.read())
            data.monochromaticImage!!.image.isDrawable(R.drawable.brush_mark_mono)
            assertNull(lang.code, data.title)
            assertOpensTheApp(data)
        }
    }

    @Test
    fun smallImageIsTheMarkInColourAndWhiteWhenDimmed() {
        for (lang in CoachLanguage.entries) {
            phoneChose(lang)
            val data = request(ComplicationType.SMALL_IMAGE) as SmallImageComplicationData
            data.smallImage.image.isDrawable(R.drawable.brush_mark)
            assertEquals(SmallImageType.ICON, data.smallImage.type)
            data.smallImage.ambientImage!!.isDrawable(R.drawable.brush_mark_mono)
            assertEquals(lang.code, ShortcutCopy.description(lang), data.contentDescription!!.read())
            assertOpensTheApp(data)
        }
    }

    @Test
    fun theMonochromeIconIsTheWhiteMark() {
        for (lang in CoachLanguage.entries) {
            phoneChose(lang)
            val data = request(ComplicationType.MONOCHROMATIC_IMAGE) as MonochromaticImageComplicationData
            data.monochromaticImage.image.isDrawable(R.drawable.brush_mark_mono)
            assertEquals(lang.code, ShortcutCopy.description(lang), data.contentDescription!!.read())
            assertOpensTheApp(data)
        }
    }

    @Test
    fun aTypeItDoesNotOfferGetsNoData() {
        for (type in ComplicationType.entries - BrushComplication.TYPES.toSet()) {
            assertNull("$type", request(type))
        }
    }

    /** The picker's preview: in the watch's own language (it is cached per locale), no tap. */
    @Test
    fun previewsAreInTheWatchsLanguage() {
        RuntimeEnvironment.setQualifiers("+de")
        phoneChose(CoachLanguage.JAPANESE)
        val service = Robolectric.buildService(BrushComplicationService::class.java).create().get()
        val text = service.getPreviewData(ComplicationType.SHORT_TEXT) as ShortTextComplicationData
        assertEquals(ShortcutCopy.label(CoachLanguage.GERMAN), text.text.read())
        assertEquals(ShortcutCopy.description(CoachLanguage.GERMAN), text.contentDescription!!.read())
        assertNull(text.tapAction)
        for (type in BrushComplication.TYPES) {
            val data = service.getPreviewData(type)
            assertNotNull("$type", data)
            assertEquals(type, data!!.type)
            val name = when (data) {
                is ShortTextComplicationData -> data.contentDescription
                is SmallImageComplicationData -> data.contentDescription
                is MonochromaticImageComplicationData -> data.contentDescription
                else -> null
            }
            assertTrue("$type: TalkBack name", name!!.read().isNotBlank())
        }
        assertNull(service.getPreviewData(ComplicationType.LONG_TEXT))
    }

    @Test
    fun theOfferedTypesAreShortTextSmallImageAndMonochromeIcon() {
        assertEquals(listOf(ComplicationType.SHORT_TEXT, ComplicationType.SMALL_IMAGE, ComplicationType.MONOCHROMATIC_IMAGE), BrushComplication.TYPES)
    }
}
