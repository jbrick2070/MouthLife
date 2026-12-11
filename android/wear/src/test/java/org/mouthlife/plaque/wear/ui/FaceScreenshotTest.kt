package org.mouthlife.plaque.wear.ui

import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The faces drawn on the JVM (Robolectric's native graphics, Roborazzi), no emulator: small round
 * (192 dp), large round (227 dp) and square, at font scale 1.0 and the largest, in English, German
 * and Japanese, and the wordiest faces in every coach language (docs/wearos-plan.md §6.3).
 *
 * The captures are checked in under src/test/screenshots and compared on every run (a changed face
 * fails here); `./gradlew :wear:testDebugUnitTest -Pmouthlife.recordFaces` writes them again after a
 * change has been looked at.
 */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class FaceScreenshotTest(
    private val screen: WearScreen,
    private val fontScale: Float,
    private val lang: CoachLanguage,
    private val faces: List<String>,
    @Suppress("unused") private val label: String,
) {
    companion object {
        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{4}")
        fun configs(): List<Array<Any>> {
            val out = mutableListOf<Array<Any>>()
            for (screen in WearScreen.ALL) {
                for (scale in listOf(1f, LARGEST_FONT_SCALE)) {
                    out += arrayOf(screen, scale, CoachLanguage.ENGLISH, FaceCatalog.all, "${FaceHarness.name(screen)}-$scale-en")
                    for (lang in listOf(CoachLanguage.GERMAN, CoachLanguage.JAPANESE)) {
                        out += arrayOf(screen, scale, lang, FaceCatalog.wordy, "${FaceHarness.name(screen)}-$scale-${lang.code}")
                    }
                }
            }
            for (lang in CoachLanguage.entries) {
                if (lang == CoachLanguage.ENGLISH || lang == CoachLanguage.GERMAN || lang == CoachLanguage.JAPANESE) continue
                out += arrayOf(WearScreen.SMALL_ROUND, LARGEST_FONT_SCALE, lang, FaceCatalog.everyLanguage, "round192-largest-${lang.code}")
            }
            return out
        }
    }

    @OptIn(ExperimentalRoborazziApi::class)
    @Test
    fun faces() {
        FaceHarness.use(screen, fontScale)
        for (name in faces) {
            val state = FaceCatalog.state(name, lang)
            captureRoboImage(
                filePath = "${FaceCatalog.DIR}/${FaceCatalog.fileName(name, screen, fontScale, lang)}",
                roborazziOptions = RoborazziOptions(
                    compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.002f),
                ),
            ) {
                FaceHarness.Screen(screen) {
                    WatchRoot(state, onAction = {}, timeSource = FaceHarness.fixedTime)
                }
            }
        }
    }
}

/** The phone's language on a watch set to another: French watch, German words (§6.3). */
@RunWith(org.robolectric.RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class FaceLocaleScreenshotTest {
    @OptIn(ExperimentalRoborazziApi::class)
    @Test
    fun aFrenchWatchShowsThePhonesGerman() {
        FaceHarness.use(WearScreen.SMALL_ROUND, 1f, locale = "fr")
        for (name in listOf("floss-start", "done-full")) {
            captureRoboImage("${FaceCatalog.DIR}/$name-round192-font100-de-on-fr-watch.png") {
                FaceHarness.Screen(WearScreen.SMALL_ROUND) {
                    WatchRoot(FaceCatalog.state(name, CoachLanguage.GERMAN), onAction = {}, timeSource = FaceHarness.fixedTime)
                }
            }
        }
    }
}
