package org.mouthlife.plaque.wear.ui

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.RoborazziTaskType
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchWord
import org.mouthlife.plaque.wear.session.WatchArm
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * What TalkBack and a finger meet on each face (docs/wearos-plan.md §6.3 and §7), on the JVM: stage
 * titles are headings, never buttons; Start cards wait for a tap; the reward is read in words; the
 * Done face scrolls below the clock; every target is at least 48 dp.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w192dp-h192dp-small-round-watch-xhdpi")
class FaceSemanticsTest {
    @get:Rule
    val rule = createComposeRule()

    private val actions = mutableListOf<FaceAction>()

    // the test rule takes one setContent per test: later faces are swapped in through this state
    private val shown = mutableStateOf<Pair<WatchFaceState, Float>?>(null)

    private fun show(state: WatchFaceState, fontScale: Float = 1f) {
        val first = shown.value == null
        shown.value = state to fontScale
        if (first) {
            rule.setContent {
                val (s, scale) = shown.value ?: return@setContent
                Scaled(scale) {
                    WatchRoot(s, onAction = { actions += it }, timeSource = FaceHarness.fixedTime)
                }
            }
        }
        rule.waitForIdle()
    }

    /**
     * The face at [fontScale] as a watch draws it: the density comes from a configuration with that
     * font scale, so text scales as Android's non-linear font scaling has it (W3d), as in
     * FaceSafeAreaTest and the captures.
     */
    @Composable
    private fun Scaled(fontScale: Float, content: @Composable () -> Unit) {
        val context = LocalContext.current
        val density = remember(fontScale) { densityAt(context, fontScale) }
        CompositionLocalProvider(LocalDensity provides density) { content() }
    }

    private val role = SemanticsProperties.Role

    // ---- §2.1: a stage title is not a button

    @Test
    fun stageTitlesAreHeadingsNotButtons() {
        for (ritual in listOf(Rituals.brushing(1.0), Rituals.flossCard(), Rituals.rinseCard(), Rituals.flossing(1.0))) {
            show(WatchFaceState(ritual = ritual))
            rule.onNodeWithTag(FaceTags.STAGE_TITLE)
                .assert(isHeading())
                .assertHasNoClickAction()
                .assert(SemanticsMatcher("no button role") { it.config.getOrNull(role) == null })
        }
    }

    @Test
    fun aStageTitleHasNoFillAndNoOutline() {
        // drawn alone over a flat colour: everything at the edge of its box is that colour, so there is
        // no pill, no outline and no fill reaching the edge (the floss title was taken for a button)
        val shownWord = mutableStateOf(WatchWord.BRUSH)
        rule.setContent {
            Box(Modifier.fillMaxSize().background(Color(0xFF00FF00)), contentAlignment = Alignment.Center) {
                StageTitle(shownWord.value, CoachLanguage.ENGLISH, width = 192.dp, dimmed = false)
            }
        }
        for (word in listOf(WatchWord.BRUSH, WatchWord.FLOSS, WatchWord.RINSE)) {
            shownWord.value = word
            rule.waitForIdle()
            // drawn through Roborazzi (Compose's own captureToImage cannot force a redraw under Robolectric)
            val file = java.io.File("build/outputs/roborazzi/stage-title-$word.png")
            rule.onNodeWithTag(FaceTags.STAGE_TITLE).captureRoboImage(file, RoborazziOptions(taskType = RoborazziTaskType.Record))
            val bitmap = android.graphics.BitmapFactory.decodeFile(file.absolutePath)
            assertEdgeIs(bitmap, 0xFF00FF00.toInt(), "$word")
        }
    }

    // ---- Start cards (owner: never auto-start)

    @Test
    fun theFlossStartCardIsOneBigButtonThatWaitsForATap() {
        show(WatchFaceState(ritual = Rituals.flossCard()))
        rule.onNodeWithContentDescription("Start, Floss")
            .assertHasClickAction()
            .assert(SemanticsMatcher.expectValue(role, Role.Button))
            .assert(atLeast48dp())
            .performClick()
        assertEquals(listOf(FaceAction.TAP_START), actions)
    }

    @Test
    fun theRinseStartCardToo() {
        show(WatchFaceState(ritual = Rituals.rinseCard()))
        rule.onNodeWithContentDescription("Start, Rinse").assertHasClickAction().performClick()
        assertEquals(listOf(FaceAction.TAP_START), actions)
    }

    // ---- TalkBack

    @Test
    fun theBrushingFaceAnnouncesWhereToBrushPolitelyButNotTheClock() {
        show(WatchFaceState(ritual = Rituals.brushing(4.0)))
        rule.onNodeWithTag(FaceTags.ACTIVE_STATUS)
            .assert(hasContentDescription("TOP RIGHT, Outside. 1 / 4"))
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))
        // the running time is never announced, nor read under TalkBack's focus (it changes every second)
        rule.onNodeWithContentDescription("1:56").assertDoesNotExist()
        rule.onNodeWithContentDescription("More").assertHasClickAction()
    }

    @Test
    fun aRunningSecondChangesNothingTalkBackHears() {
        // TalkBack reads every change to the node it has focus on, and after a double tap on Start
        // that is the clock (W6 on Wear OS 6): if a running second changes the tree, the time is read
        // second by second over the voice coach (§7). It is read while it stands still.
        val pairs = listOf(
            Rituals.brushing(4.0) to Rituals.brushing(5.0),
            Rituals.flossing(4.0) to Rituals.flossing(5.0),
            Rituals.rinsing(4.0) to Rituals.rinsing(5.0),
        )
        for ((a, b) in pairs) {
            show(WatchFaceState(ritual = a))
            val before = heard()
            show(WatchFaceState(ritual = b))
            assertEquals("${a.stage}: one second later", before, heard())
        }
        show(WatchFaceState(ritual = Rituals.paused(14.0)))
        rule.onNodeWithContentDescription("Pause, 1:46").assertExists()
        show(WatchFaceState(ritual = Rituals.flossCard()))
        assertTrue("a Start card's time stands still", heard().any { it.contains(":") })
    }

    /** Every name, text and state TalkBack can meet on the face, in tree order. */
    private fun heard(): List<String> = rule.onRoot().fetchSemanticsNode().all().map { n ->
        listOfNotNull(
            n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString(),
            n.config.getOrNull(SemanticsProperties.Text)?.joinToString { it.text },
            n.config.getOrNull(SemanticsProperties.StateDescription),
        ).joinToString(" | ")
    }.filter { it.isNotEmpty() }

    @Test
    fun theCountdownIsNotReadDigitByDigit() {
        show(WatchFaceState(ritual = Rituals.brushing(57.0)))
        // what TalkBack meets is the merged tree
        val threes = rule.onRoot().fetchSemanticsNode().all().filter { n ->
            n.config.getOrNull(SemanticsProperties.Text)?.any { it.text == "3" } == true
        }
        assertEquals("the 3-2-1 is for the eyes; the wrist and the voice carry it", 0, threes.size)
    }

    @Test
    fun doneReadsTheRewardInWords() {
        show(WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.fullAck))
        rule.onNode(hasContentDescription("+100 Fluoride Ions, Habit Stamp, Sent")).assertExists()
        rule.onNode(hasText("Done!")).assert(isHeading())
        // OK comes last in the column: scrolled to (by the crown or a swipe), then tapped
        rule.onNodeWithTag(FaceTags.OK).assertHasClickAction().performScrollTo().performClick()
        assertEquals(listOf(FaceAction.CLOSE), actions)
    }

    @Test
    fun doneWithoutARewardReadsItsStatusLineOnce() {
        // the status lines are pieces of their own on the round screen (W3c); TalkBack still meets
        // one line, on the first of them
        show(FaceCatalog.state("done-saved"))
        val spoken = DoneModel.of(FaceCatalog.state("done-saved")).spoken
        rule.onNode(hasContentDescription(spoken)).assertExists()
        val withText = rule.onRoot().fetchSemanticsNode().all().filter { n ->
            n.config.getOrNull(SemanticsProperties.Text)?.any { it.text == spoken } == true ||
                n.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it == spoken } == true
        }
        assertEquals("read once: $spoken", 1, withText.size)
    }

    @Test
    fun thePhonesLanguageIsUsedEvenWhenTheWatchSpeaksAnother() {
        show(WatchFaceState(ritual = Rituals.doneBrushOnly(), language = CoachLanguage.GERMAN, ack = Rituals.fullAck))
        rule.onNode(hasText(WatchCopy.word(WatchWord.DONE, CoachLanguage.GERMAN))).assertExists()
        rule.onNode(hasContentDescription("+100 " + WatchCopy.word(WatchWord.IONS, CoachLanguage.GERMAN), substring = true)).assertExists()
    }

    // ---- §2.2: Done scrolls below the clock, OK at the bottom

    @Test
    fun doneScrollsBelowTheClockAtTheLargestTextWithOkLast() {
        show(WatchFaceState(ritual = Rituals.doneFull(), ack = Rituals.fullAck), fontScale = LARGEST_FONT_SCALE)
        val layout = DoneLayout.of(WearScreen.SMALL_ROUND, LARGEST_FONT_SCALE)
        val scroll = rule.onNodeWithTag(FaceTags.DONE_SCROLL)
        scroll.assert(SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollBy))
        val density = rule.onRoot().fetchSemanticsNode().layoutInfo.density.density
        val viewport = scroll.fetchSemanticsNode().boundsInRoot
        assertTrue("the scrolling part starts below the clock's row", viewport.top / density >= layout.clockRow - 0.5f)
        // OK is the column's last piece: reached by scrolling, then on the screen
        val ok = rule.onNodeWithTag(FaceTags.OK).assert(hasAnyAncestor(hasTestTag(FaceTags.DONE_SCROLL)))
        // (clipped bounds are empty off the screen, so this reads where it is laid out)
        val before = ok.fetchSemanticsNode().positionInRoot
        assertTrue("too tall for one screen: OK starts below it ($before)", before.y / density >= 192f - 1f)
        ok.performScrollTo()
        val after = ok.fetchSemanticsNode().boundsInRoot
        assertTrue("OK scrolled into view: $after", after.bottom / density <= 192f && after.top / density >= layout.clockRow)
        // the first screen keeps the title and the reward
        show(WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.fullAck), fontScale = 1f)
        val reward = rule.onNode(hasContentDescription("+100 Fluoride Ions, Habit Stamp, Sent")).fetchSemanticsNode().boundsInRoot
        assertTrue("the reward starts on the first screen", reward.top / density < 192f * 0.8f)
    }

    // ---- §7: 48 dp targets everywhere

    @Test
    fun everyTargetOnEveryFaceIsAtLeast48dp() {
        val states = listOf(
            WatchFaceState(phone = PhoneLink.NO_APP, lastResult = Rituals.fullAck),
            WatchFaceState(canResume = true),
            WatchFaceState(ritual = Rituals.brushing(4.0)),
            WatchFaceState(ritual = Rituals.paused(4.0)),
            WatchFaceState(ritual = Rituals.flossCard()),
            WatchFaceState(ritual = Rituals.brushing(30.0), showControls = true),
            WatchFaceState(ritual = Rituals.flossing(10.0), showControls = true, armed = WatchArm.NEXT),
            WatchFaceState(ritual = Rituals.doneFull(), ack = Rituals.fullAck),
        )
        for (scale in listOf(1f, LARGEST_FONT_SCALE)) {
            for (s in states) {
                show(s, scale)
                val density = rule.onRoot().fetchSemanticsNode().layoutInfo.density.density
                val targets = rule.onRoot(useUnmergedTree = true).fetchSemanticsNode().all()
                    .filter { it.config.contains(SemanticsActions.OnClick) }
                assertTrue("$s has targets", targets.isNotEmpty())
                for (t in targets) {
                    // the laid-out size (a target scrolled out of view has no bounds on screen)
                    val wDp = t.size.width / density
                    val hDp = t.size.height / density
                    assertTrue("$s ${t.config}: $wDp x $hDp dp", wDp >= 47.5f && hDp >= 47.5f)
                }
            }
        }
    }

    private fun atLeast48dp() = SemanticsMatcher("at least 48 dp") { n ->
        val d = n.layoutInfo.density.density
        n.touchBoundsInRoot.width / d >= 47.5f && n.touchBoundsInRoot.height / d >= 47.5f
    }

    private fun SemanticsNode.all(): List<SemanticsNode> = listOf(this) + children.flatMap { it.all() }

    private fun assertEdgeIs(b: Bitmap, color: Int, what: String) {
        val bad = mutableListOf<String>()
        fun check(x: Int, y: Int) {
            val p = b.getPixel(x, y)
            val dr = kotlin.math.abs((p shr 16 and 0xFF) - (color shr 16 and 0xFF))
            val dg = kotlin.math.abs((p shr 8 and 0xFF) - (color shr 8 and 0xFF))
            val db = kotlin.math.abs((p and 0xFF) - (color and 0xFF))
            if (dr + dg + db > 24) bad += "($x,$y)=${Integer.toHexString(p)}"
        }
        for (x in 0 until b.width) { check(x, 0); check(x, b.height - 1) }
        for (y in 0 until b.height) { check(0, y); check(b.width - 1, y) }
        assertTrue("$what: the title's edge is not the background at ${bad.take(5)} (${bad.size} pixels)", bad.isEmpty())
    }
}
