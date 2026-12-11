package org.mouthlife.plaque.wear.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material3.TimeSource
import org.robolectric.RuntimeEnvironment

/** The watch screens and text sizes the faces are drawn on in the JVM tests (no emulator). */
object FaceHarness {
    /** Robolectric's description of each screen (xhdpi, as on the Pixel Watch and Galaxy Watch). */
    fun qualifiers(screen: WearScreen, locale: String? = null): String {
        val shape = if (screen.round) "round" else "notround"
        val size = "w${screen.widthDp.toInt()}dp-h${screen.heightDp.toInt()}dp-small-$shape-watch-xhdpi"
        return if (locale != null) "$locale-$size" else size
    }

    fun use(screen: WearScreen, fontScale: Float, locale: String? = null) {
        RuntimeEnvironment.setQualifiers(qualifiers(screen, locale))
        RuntimeEnvironment.setFontScale(fontScale)
    }

    fun name(screen: WearScreen): String = when (screen) {
        WearScreen.SMALL_ROUND -> "round192"
        WearScreen.LARGE_ROUND -> "round227"
        else -> "square${screen.widthDp.toInt()}"
    }

    /** A fixed time in the clock's row, so captures do not change with the hour. */
    val fixedTime = object : TimeSource {
        @Composable
        override fun currentTime(): String = "10:09"
    }

    /**
     * A face as the wearer sees it: on a round watch the corners are not there, so they are drawn
     * black (the app itself needs no mask; the glass does it).
     */
    @Composable
    fun Screen(screen: WearScreen, content: @Composable () -> Unit) {
        val shape = if (screen.round) Modifier.clip(CircleShape) else Modifier
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            Box(Modifier.fillMaxSize().then(shape)) { content() }
        }
    }
}
