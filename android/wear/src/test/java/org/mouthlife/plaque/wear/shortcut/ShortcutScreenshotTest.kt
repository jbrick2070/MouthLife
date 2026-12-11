package org.mouthlife.plaque.wear.shortcut

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Path
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import androidx.wear.protolayout.DeviceParametersBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.expression.VersionBuilders
import androidx.wear.tiles.renderer.TileRenderer
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.R
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ui.FaceCatalog
import org.mouthlife.plaque.wear.ui.FaceHarness
import org.mouthlife.plaque.wear.ui.LARGEST_FONT_SCALE
import org.mouthlife.plaque.wear.ui.WearScreen
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.util.concurrent.Executor
import kotlin.math.roundToInt

/**
 * The "Brush" Tile drawn by the tile renderer itself (tiles-renderer, on the JVM with Robolectric's
 * native graphics; no emulator), checked in under src/test/screenshots beside the faces and compared
 * on every run (`-Pmouthlife.recordFaces` writes them again after a change has been looked at):
 * English on every size, both font scales and both renderers; every coach language at the largest
 * text on the small round watch.
 */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class ShortcutScreenshotTest(
    private val screen: WearScreen,
    private val fontScale: Float,
    private val renderer: Int,
    private val lang: CoachLanguage,
    @Suppress("unused") private val label: String,
) {
    companion object {
        const val OLDEST = 200
        const val CURRENT = 500

        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{4}")
        fun configs(): List<Array<Any>> {
            val out = mutableListOf<Array<Any>>()
            fun add(screen: WearScreen, scale: Float, renderer: Int, lang: CoachLanguage) {
                out += arrayOf(screen, scale, renderer, lang, fileName(screen, scale, renderer, lang).removeSuffix(".png"))
            }
            for (screen in WearScreen.ALL) for (scale in listOf(1f, LARGEST_FONT_SCALE)) for (r in listOf(OLDEST, CURRENT)) add(screen, scale, r, CoachLanguage.ENGLISH)
            for (lang in CoachLanguage.entries - CoachLanguage.ENGLISH) add(WearScreen.SMALL_ROUND, LARGEST_FONT_SCALE, CURRENT, lang)
            // the longest word, on the oldest renderer (its edge button is drawn another way)
            add(WearScreen.SMALL_ROUND, LARGEST_FONT_SCALE, OLDEST, CoachLanguage.SPANISH)
            return out
        }

        fun fileName(screen: WearScreen, scale: Float, renderer: Int, lang: CoachLanguage): String =
            "tile-${FaceHarness.name(screen)}-font${(scale * 100).roundToInt()}-r$renderer-${lang.code}.png"
    }

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.002f))

    @OptIn(ExperimentalRoborazziApi::class)
    @Test
    fun tile() {
        FaceHarness.use(screen, fontScale)
        val context = RuntimeEnvironment.getApplication()
        val device = DeviceParametersBuilders.DeviceParameters.Builder()
            .setScreenWidthDp(screen.widthDp.toInt())
            .setScreenHeightDp(screen.heightDp.toInt())
            .setScreenDensity(context.resources.displayMetrics.density)
            .setFontScale(fontScale)
            .setScreenShape(if (screen.round) DeviceParametersBuilders.SCREEN_SHAPE_ROUND else DeviceParametersBuilders.SCREEN_SHAPE_RECT)
            .setDevicePlatform(DeviceParametersBuilders.DEVICE_PLATFORM_WEAR_OS)
            .setRendererSchemaVersion(VersionBuilders.VersionInfo.Builder().setMajor(1).setMinor(renderer).build())
            .build()
        val layout = LayoutElementBuilders.Layout.fromLayoutElement(BrushTile.layout(context, device, lang))
        val parent = FrameLayout(context)
        val inflated = TileRenderer(context, Executor { it.run() }) { }.inflateAsync(layout, BrushTile.resources(), parent)
        repeat(100) { if (!inflated.isDone) shadowOf(Looper.getMainLooper()).idle() }
        val view: View = inflated.get()
        if (view.parent == null) parent.addView(view)

        val density = context.resources.displayMetrics.density
        val w = (screen.widthDp * density).roundToInt()
        val h = (screen.heightDp * density).roundToInt()
        parent.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
        parent.layout(0, 0, w, h)
        shadowOf(Looper.getMainLooper()).idle()

        // as the wearer sees it: the tile carousel's black, and the glass's circle on a round watch
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.BLACK)
        if (screen.round) canvas.clipPath(Path().apply { addCircle(w / 2f, h / 2f, minOf(w, h) / 2f, Path.Direction.CW) })
        parent.draw(canvas)
        bitmap.captureRoboImage("${FaceCatalog.DIR}/${fileName(screen, fontScale, renderer, lang)}", roborazziOptions = options)
    }
}

/** The brush mark the Tile and the complication draw: in colour, and white for monochrome and dimmed. */
@RunWith(org.robolectric.RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class BrushMarkScreenshotTest {
    @OptIn(ExperimentalRoborazziApi::class)
    @Test
    fun theMarks() {
        val context = RuntimeEnvironment.getApplication()
        val side = 96
        val bitmap = Bitmap.createBitmap(side * 5, side * 2, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.rgb(13, 10, 18))
        val ids = listOf(R.drawable.brush_mark, R.drawable.brush_mark_mono, R.drawable.brush_mark_panel)
        ids.forEachIndexed { i, id ->
            val d = context.getDrawable(id)!!
            d.setBounds(i * side + 8, 8, (i + 1) * side - 8, side - 8)
            d.draw(canvas)
        }
        // the white mark on a light watch face too: it must not need a dark background to be seen
        canvas.save()
        canvas.clipRect(3 * side, 0, 4 * side, side)
        canvas.drawColor(Color.rgb(120, 120, 128))
        canvas.restore()
        context.getDrawable(R.drawable.brush_mark_mono)!!.apply { setBounds(3 * side + 8, 8, 4 * side - 8, side - 8) }.draw(canvas)
        // the tile picker's preview, below
        context.getDrawable(R.drawable.tile_preview)!!.apply { setBounds(0, side, side, 2 * side) }.draw(canvas)
        bitmap.captureRoboImage(
            "${FaceCatalog.DIR}/brush-marks.png",
            roborazziOptions = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.002f)),
        )
    }
}
