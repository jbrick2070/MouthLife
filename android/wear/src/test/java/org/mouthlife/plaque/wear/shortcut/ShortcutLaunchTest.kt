package org.mouthlife.plaque.wear.shortcut

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.MainActivity
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Where a tap on the Tile or the complication goes (slice W4b): the app's one activity, which shows
 * Ready (or the brush already under way: a tap never starts, ends or drops a brush). The activity is
 * named by the running package, so a `wearqa` debug build opens itself, never production.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ShortcutLaunchTest {
    private val context = RuntimeEnvironment.getApplication()

    @Test
    fun theTileOpensTheAppsActivityInThisPackage() {
        val activity = ShortcutLaunch.tileAction(context).androidActivity
        assertNotNull(activity)
        assertEquals(context.packageName, activity!!.packageName)
        assertEquals(MainActivity::class.java.name, activity.className)
        val extra = activity.keyToExtraMapping[ShortcutLaunch.EXTRA_OPENED_FROM]
        assertEquals(ShortcutLaunch.FROM_TILE, (extra as androidx.wear.protolayout.ActionBuilders.AndroidStringExtra).value)
        assertEquals(1, activity.keyToExtraMapping.size)
    }

    @Test
    fun theComplicationOpensTheSameActivityOnTopOfItsTask() {
        val tap = ShortcutLaunch.complicationTap(context)
        val shadow = shadowOf(tap)
        assertTrue(shadow.isActivity)
        assertTrue("immutable", shadow.flags and PendingIntent.FLAG_IMMUTABLE != 0)
        val intent = shadow.savedIntent
        assertEquals(ComponentName(context, MainActivity::class.java), intent.component)
        // as the Ongoing Activity's tap: the running activity is brought back, not stacked twice
        assertTrue(intent.flags and Intent.FLAG_ACTIVITY_SINGLE_TOP != 0)
        assertEquals(ShortcutLaunch.FROM_COMPLICATION, intent.getStringExtra(ShortcutLaunch.EXTRA_OPENED_FROM))
        assertEquals(ShortcutLaunch.FROM_COMPLICATION, ShortcutLaunch.openedFrom(intent))
        // the activity it names is there and may be started from outside (the watch face, the tiles)
        val info = context.packageManager.resolveActivity(intent, 0)
        assertNotNull(info)
        assertTrue(info!!.activityInfo.exported)
    }

    @Test
    fun aPlainLaunchIsNotAShortcut() {
        assertNull(ShortcutLaunch.openedFrom(null))
        assertNull(ShortcutLaunch.openedFrom(Intent(Intent.ACTION_MAIN)))
        assertNull(ShortcutLaunch.openedFrom(Intent().putExtra(ShortcutLaunch.EXTRA_OPENED_FROM, "elsewhere")))
        assertEquals(ShortcutLaunch.FROM_TILE, ShortcutLaunch.openedFrom(Intent().putExtra(ShortcutLaunch.EXTRA_OPENED_FROM, "tile")))
    }

    /**
     * A tile's launch cannot ask for "single top", so when the app is already open in its task a tap
     * would put a second copy on top. That copy hands over at once (finishes before it is shown), and
     * the one below, with the ritual as it was, comes back. A first launch, a restored activity and
     * the only activity in the task never hand over.
     */
    @Test
    fun aSecondCopyOpenedByAShortcutOrTheLauncherHandsOver() {
        val tile = Intent().putExtra(ShortcutLaunch.EXTRA_OPENED_FROM, ShortcutLaunch.FROM_TILE)
        val complication = Intent().putExtra(ShortcutLaunch.EXTRA_OPENED_FROM, ShortcutLaunch.FROM_COMPLICATION)
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val other = Intent(context, MainActivity::class.java)

        assertTrue(ShortcutLaunch.handsOver(isTaskRoot = false, restored = false, intent = tile))
        assertTrue(ShortcutLaunch.handsOver(isTaskRoot = false, restored = false, intent = complication))
        assertTrue(ShortcutLaunch.handsOver(isTaskRoot = false, restored = false, intent = launcher))

        for (i in listOf(tile, complication, launcher, other)) {
            assertFalse(ShortcutLaunch.handsOver(isTaskRoot = true, restored = false, intent = i))
            assertFalse(ShortcutLaunch.handsOver(isTaskRoot = false, restored = true, intent = i))
        }
        // the Ongoing Activity's own tap (single top) and anything else is left alone
        assertFalse(ShortcutLaunch.handsOver(isTaskRoot = false, restored = false, intent = other))
        assertFalse(ShortcutLaunch.handsOver(isTaskRoot = false, restored = false, intent = null))
    }
}
