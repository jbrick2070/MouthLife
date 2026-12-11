package org.mouthlife.plaque.wear.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Lays every Apple Watch capture in docs/watch-captures beside the Wear OS face for the same moment
 * (small round, normal text), so the two watches can be compared by eye (§10, W3's exit), and fails
 * when an Apple capture has no Wear OS counterpart or a counterpart was never drawn. The sheet is
 * written to build/outputs/roborazzi/apple-vs-wear.png.
 *
 * Expected differences, by design: the Wear OS stage title has no box (A0, §2.1, the Apple captures
 * predate it); the Done face follows §2.2 (A0) and scrolls below the clock; the Wear OS running
 * faces are never dimmed (Q8: the screen stays fully on), so the Apple "-dimmed" captures sit beside
 * the bright Wear face; the round screens draw the clock at the top centre.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class AppleCaptureComparisonTest {
    private val fixtures = File(System.getProperty("mouthlife.fixtures") ?: "../../tests/fixtures")
    private val apple = File(fixtures, "../../docs/watch-captures").canonicalFile
    private val wear = File(FaceCatalog.DIR)

    @Test
    fun everyAppleCaptureHasAWearOsFace() {
        val captures = apple.listFiles { f -> f.name.endsWith(".png") }.orEmpty().sortedBy { it.name }
        assertTrue("no Apple captures found in $apple", captures.isNotEmpty())
        val missing = mutableListOf<String>()
        val pairs = mutableListOf<Triple<String, File, File>>()
        for (c in captures) {
            val key = c.name.removeSuffix(".png").removeSuffix("-41mm")
            val target = FaceCatalog.appleToWear[key]
            if (target == null) {
                missing += "${c.name}: no Wear OS state named for it"
                continue
            }
            val (state, lang) = target
            val file = File(wear, FaceCatalog.fileName(state, WearScreen.SMALL_ROUND, 1f, lang))
            if (!file.exists()) missing += "${c.name}: ${file.name} was never drawn" else pairs += Triple(key, c, file)
        }
        assertTrue(missing.joinToString("\n"), missing.isEmpty())
        writeSheet(pairs, File("build/outputs/roborazzi/apple-vs-wear.png"))
    }

    private fun writeSheet(pairs: List<Triple<String, File, File>>, out: File) {
        val cell = 220
        val label = 22
        val cols = 4
        val rows = (pairs.size + cols - 1) / cols
        val sheet = Bitmap.createBitmap(cols * cell * 2, rows * (cell + label), Bitmap.Config.ARGB_8888)
        val c = Canvas(sheet)
        c.drawColor(Color.rgb(40, 40, 40))
        val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 14f }
        val smooth = Paint(Paint.FILTER_BITMAP_FLAG)
        pairs.forEachIndexed { i, (key, a, w) ->
            val x = (i % cols) * cell * 2
            val y = (i / cols) * (cell + label)
            c.drawText(key, x + 6f, y + 16f, text)
            for ((k, f) in listOf(a, w).withIndex()) {
                val img = BitmapFactory.decodeFile(f.absolutePath) ?: continue
                val s = minOf(cell.toFloat() / img.width, cell.toFloat() / img.height)
                val iw = (img.width * s).toInt()
                val ih = (img.height * s).toInt()
                val left = x + k * cell + (cell - iw) / 2
                val top = y + label + (cell - ih) / 2
                c.drawBitmap(img, null, Rect(left, top, left + iw, top + ih), smooth)
            }
        }
        out.parentFile?.mkdirs()
        out.outputStream().use { sheet.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
