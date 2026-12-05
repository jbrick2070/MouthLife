package org.mouthlife.plaque.wear.shortcut

import android.os.Looper
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DeviceParametersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.expression.VersionBuilders
import androidx.wear.protolayout.testing.LayoutElementAssertionsProvider
import androidx.wear.protolayout.testing.hasImage
import androidx.wear.protolayout.testing.hasText
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.testing.TestTileClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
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
import org.mouthlife.plaque.wear.ui.WearScreen
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import com.google.common.util.concurrent.ListenableFuture
import java.io.File
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit

/**
 * The "Brush" Tile (slice W4b), fetched from its service the way the system does (tiles-testing's
 * client), on the JVM: in each coach language, on each watch size, for an older and a current tile
 * renderer. It shows the brush mark and the word, one tap target opens the app's activity, and that
 * target carries a TalkBack name.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class BrushTileTest {
    private val context = RuntimeEnvironment.getApplication()
    private val settingsFile = File(File(context.noBackupFilesDir, FileSessionStore.DIR_NAME), FileSessionStore.SETTINGS)

    @Before
    fun clean() {
        settingsFile.parentFile?.deleteRecursively()
    }

    private fun phoneChose(lang: CoachLanguage?) {
        settingsFile.parentFile!!.mkdirs()
        settingsFile.writeText(JsonText.encode(WatchPhoneSettings(language = lang, revision = 1.0).toMap()))
    }

    private fun fetch(screen: WearScreen = WearScreen.SMALL_ROUND, renderer: VersionBuilders.VersionInfo = CURRENT): Pair<TileBuilders.Tile, ResourceBuilders.Resources> {
        // the client attaches and creates the service itself, as the system's binding would
        val client = TestTileClient(BrushTileService(), Executor { it.run() })
        val device = device(screen, renderer)
        val tile = await(client.requestTile(RequestBuilders.TileRequest.Builder().setDeviceConfiguration(device).build()))
        val resources = await(
            client.requestTileResourcesAsync(
                RequestBuilders.ResourcesRequest.Builder().setVersion(tile.resourcesVersion).setDeviceConfiguration(device).build(),
            ),
        )
        return tile to resources
    }

    /** The service answers on the main thread, which Robolectric runs only when told to. */
    private fun <T> await(future: ListenableFuture<T>): T {
        repeat(200) {
            if (future.isDone) return future.get()
            shadowOf(Looper.getMainLooper()).idle()
        }
        return future.get(1, TimeUnit.SECONDS)
    }

    private fun layoutOf(tile: TileBuilders.Tile) = tile.tileTimeline!!.timelineEntries.single().layout!!.root!!

    private fun expectedLaunch(): ActionBuilders.LaunchAction = ActionBuilders.LaunchAction.Builder()
        .setAndroidActivity(
            ActionBuilders.AndroidActivity.Builder()
                .setPackageName(context.packageName)
                .setClassName(MainActivity::class.java.name)
                .addKeyToExtraMapping(ShortcutLaunch.EXTRA_OPENED_FROM, ActionBuilders.AndroidStringExtra.Builder().setValue(ShortcutLaunch.FROM_TILE).build())
                .build(),
        )
        .build()

    /** What a launch opens: package, class and its extras, as plain values. */
    private fun launchOf(action: ActionBuilders.Action): List<Any?> {
        val activity = (action as ActionBuilders.LaunchAction).androidActivity!!
        val extras = activity.keyToExtraMapping.mapValues { (it.value as ActionBuilders.AndroidStringExtra).value }
        return listOf(activity.packageName, activity.className, extras)
    }

    @Test
    fun everyLanguageEverySizeEveryRendererShowsTheMarkAndTheWordAndOpensTheApp() {
        for (lang in CoachLanguage.entries) {
            phoneChose(lang)
            for (screen in WearScreen.ALL) {
                for (renderer in listOf(OLDEST, CURRENT)) {
                    val where = "${lang.code} ${screen.widthDp}dp round=${screen.round} renderer ${renderer.major}.${renderer.minor}"
                    val (tile, resources) = fetch(screen, renderer)
                    val root = layoutOf(tile)
                    val nodes = TileTree.nodes(root)

                    // the word and the app's name are drawn; the mark is drawn from the app's own drawable
                    LayoutElementAssertionsProvider(root).onElement(hasText(ShortcutCopy.label(lang))).assertExists()
                    LayoutElementAssertionsProvider(root).onElement(hasText(ShortcutCopy.APP_NAME)).assertExists()
                    LayoutElementAssertionsProvider(root).onElement(hasImage(BrushTile.MARK)).assertExists()
                    assertEquals(where, tile.resourcesVersion, resources.version)
                    val mark = resources.idToImageMapping[BrushTile.MARK]
                    assertNotNull(where, mark)
                    assertEquals(where, R.drawable.brush_mark_panel, mark!!.androidResourceByResId!!.resourceId)
                    // every image the layout names is in the resources
                    for (id in nodes.mapNotNull { it.imageId }) assertTrue("$where: image $id", resources.idToImageMapping.containsKey(id))

                    // one tap target, the "Brush" button: it opens MainActivity in this package, and
                    // TalkBack names it
                    val targets = nodes.filter { it.clickable != null }
                    assertEquals("$where: tap targets", 1, targets.size)
                    val target = targets.single()
                    assertEquals(where, launchOf(expectedLaunch()), launchOf(target.clickable!!))
                    assertEquals(where, ShortcutCopy.description(lang), target.contentDescription)
                    // the word itself sits inside the button
                    assertTrue(where, TileTree.nodes(target.element).any { it.text == ShortcutCopy.label(lang) })
                    // the mark is a picture, not a second thing to focus
                    assertTrue(where, nodes.filter { it.imageId == BrushTile.MARK }.all { it.clickable == null && it.contentDescription.isNullOrEmpty() })
                }
            }
        }
    }

    @Test
    fun thePhonesLanguageBeatsTheWatchsOwn() {
        RuntimeEnvironment.setQualifiers("+fr")
        phoneChose(CoachLanguage.GERMAN)
        val root = layoutOf(fetch().first)
        LayoutElementAssertionsProvider(root).onElement(hasText(ShortcutCopy.label(CoachLanguage.GERMAN))).assertExists()
        LayoutElementAssertionsProvider(root).onElement(hasText(ShortcutCopy.label(CoachLanguage.FRENCH))).assertDoesNotExist()
    }

    @Test
    fun beforeThePhoneHasSpokenTheWatchsOwnLanguageDecides() {
        RuntimeEnvironment.setQualifiers("+ja")
        val root = layoutOf(fetch().first)
        LayoutElementAssertionsProvider(root).onElement(hasText(ShortcutCopy.label(CoachLanguage.JAPANESE))).assertExists()

        // a settings file without a language (an older phone) reads the same way
        RuntimeEnvironment.setQualifiers("+zh-rTW")
        phoneChose(null)
        LayoutElementAssertionsProvider(layoutOf(fetch().first)).onElement(hasText(ShortcutCopy.label(CoachLanguage.ZH_HANT))).assertExists()
    }

    @Test
    fun anUnreadableSettingsFileFallsBackAndIsLeftForTheAppToSetAside() {
        RuntimeEnvironment.setQualifiers("+ko")
        settingsFile.parentFile!!.mkdirs()
        settingsFile.writeText("{\"kind\":\"settings\",\"lang\":")
        val root = layoutOf(fetch().first)
        LayoutElementAssertionsProvider(root).onElement(hasText(ShortcutCopy.label(CoachLanguage.KOREAN))).assertExists()
        // the Tile only reads: the app's own store decides what to do with a bad file
        assertTrue(settingsFile.isFile)
        assertFalse(File(settingsFile.parentFile, "${FileSessionStore.SETTINGS}.unreadable").exists())
    }

    @Test
    fun theTileNeverAsksToBeRefreshedOnATimer() {
        // nothing on it changes with time; the app asks for a new one when the coach language changes
        assertEquals(0L, fetch().first.freshnessIntervalMillis)
    }

    private companion object {
        /** Wear OS 3's tile renderer (schema 1.2xx), the oldest this app supports (minSdk 30). */
        val OLDEST: VersionBuilders.VersionInfo = VersionBuilders.VersionInfo.Builder().setMajor(1).setMinor(200).build()

        /** A current renderer (Wear OS 5 and later). */
        val CURRENT: VersionBuilders.VersionInfo = VersionBuilders.VersionInfo.Builder().setMajor(1).setMinor(500).build()

        fun device(screen: WearScreen, renderer: VersionBuilders.VersionInfo): DeviceParametersBuilders.DeviceParameters =
            DeviceParametersBuilders.DeviceParameters.Builder()
                .setScreenWidthDp(screen.widthDp.toInt())
                .setScreenHeightDp(screen.heightDp.toInt())
                .setScreenDensity(2f)
                .setFontScale(1f)
                .setScreenShape(if (screen.round) DeviceParametersBuilders.SCREEN_SHAPE_ROUND else DeviceParametersBuilders.SCREEN_SHAPE_RECT)
                .setDevicePlatform(DeviceParametersBuilders.DEVICE_PLATFORM_WEAR_OS)
                .setRendererSchemaVersion(renderer)
                .build()
    }
}
