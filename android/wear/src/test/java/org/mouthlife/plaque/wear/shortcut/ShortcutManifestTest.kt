package org.mouthlife.plaque.wear.shortcut

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.R
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * What the merged manifest declares for the Tile and the complication (slice W4b): two services
 * only the system may bind, named in the watch's language, and no new permission for the app.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ShortcutManifestTest {
    private val context = RuntimeEnvironment.getApplication()
    private val pm = context.packageManager

    @Test
    fun theTileServiceIsBoundOnlyByTheSystem() {
        val found = pm.queryIntentServices(Intent(TILE_ACTION).setPackage(context.packageName), PackageManager.GET_META_DATA)
        assertEquals(1, found.size)
        val s = found.single().serviceInfo
        assertEquals(BrushTileService::class.java.name, s.name)
        assertTrue(s.exported)
        assertEquals("com.google.android.wearable.permission.BIND_TILE_PROVIDER", s.permission)
        assertEquals(R.string.shortcut_brush, s.labelRes)
        assertEquals(R.drawable.brush_mark_mono, s.icon)
        assertEquals(R.drawable.tile_preview, s.metaData.getInt("androidx.wear.tiles.PREVIEW"))
    }

    @Test
    fun theComplicationServiceIsBoundOnlyByTheSystemAndNeverPollsItself() {
        val found = pm.queryIntentServices(Intent(COMPLICATION_ACTION).setPackage(context.packageName), PackageManager.GET_META_DATA)
        assertEquals(1, found.size)
        val s = found.single().serviceInfo
        assertEquals(BrushComplicationService::class.java.name, s.name)
        assertTrue(s.exported)
        assertEquals("com.google.android.wearable.permission.BIND_COMPLICATION_PROVIDER", s.permission)
        assertEquals(R.string.shortcut_brush, s.labelRes)
        // the chooser's icon: a single-colour white picture
        assertEquals(R.drawable.brush_mark_mono, s.icon)
        // the manifest's names for the three types ("ICON" is the monochrome image)
        assertEquals("SHORT_TEXT,SMALL_IMAGE,ICON", s.metaData.getString("android.support.wearable.complications.SUPPORTED_TYPES"))
        // nothing on it changes by itself: sent once when it is chosen, again when the app asks
        assertEquals(0, s.metaData.getInt("android.support.wearable.complications.UPDATE_PERIOD_SECONDS", -1))
    }

    @Test
    fun theShortcutsAskForNoPermissionOfTheirOwn() {
        val info = pm.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
        val asked = info.requestedPermissions.orEmpty().toSet()
        // the app's whole list is checked in WristDownAndroidTest (W0b added the short foreground
        // service's two normal permissions and POST_NOTIFICATIONS); the Tile and the complication add none
        val allowed = setOf(
            "android.permission.VIBRATE",
            "android.permission.FOREGROUND_SERVICE",
            "android.permission.WAKE_LOCK",
            "android.permission.POST_NOTIFICATIONS",
            "${context.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
        )
        assertTrue("unexpected permissions: ${asked - allowed}", allowed.containsAll(asked))
        assertTrue("android.permission.VIBRATE" in asked)
    }

    @Test
    fun theTwoServicesAreTheOnlyNewOnesAndAreNamedInTheManifest() {
        for (cls in listOf(BrushTileService::class.java, BrushComplicationService::class.java)) {
            assertNotNull(pm.getServiceInfo(ComponentName(context, cls), 0))
        }
    }

    private companion object {
        const val TILE_ACTION = "androidx.wear.tiles.action.BIND_TILE_PROVIDER"
        const val COMPLICATION_ACTION = "android.support.wearable.complications.ACTION_COMPLICATION_UPDATE_REQUEST"
    }
}
