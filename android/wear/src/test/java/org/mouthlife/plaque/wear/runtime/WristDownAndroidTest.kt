package org.mouthlife.plaque.wear.runtime

import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.os.Looper
import android.os.VibrationAttributes
import android.os.Vibrator
import android.os.VibratorManager
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.session.WatchHaptic
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowPowerManager

/**
 * The Android half of the measured wrist-down design (W0b, docs/wearos-plan.md §3.2): the short
 * foreground service, its notification (the Ongoing Activity's own), its wake lock, the taps'
 * vibration attributes, and what the manifest asks for.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class WristDownAndroidTest {
    private val app = RuntimeEnvironment.getApplication()

    private class Link : BrushRunService.Link {
        val ended = mutableListOf<Pair<Int, String>>()
        val stopped = mutableListOf<Int>()
        override fun notice(): Notification? = null
        override fun ended(generation: Int, reason: String) {
            ended += generation to reason
        }

        override fun stopped(generation: Int) {
            stopped += generation
        }
    }

    private fun start(generation: Int = 1) =
        Intent(app, BrushRunService::class.java).putExtra(BrushRunService.EXTRA_GENERATION, generation)

    @After
    fun tearDown() {
        BrushRunService.link = null
        ShadowPowerManager.clearWakeLocks()
    }

    @Test
    fun theServiceIsPrivateAndAShortForegroundService() {
        val info = app.packageManager.getServiceInfo(ComponentName(app, BrushRunService::class.java), 0)
        assertFalse(info.exported)
        assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE, info.foregroundServiceType)
    }

    @Test
    fun theAppAsksOnlyForTheListedPermissions() {
        val info = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS)
        val asked = info.requestedPermissions.orEmpty().toSet()
        assertEquals(
            setOf(
                "android.permission.VIBRATE",
                // the short foreground service (no type permission and no Play declaration for it)
                "android.permission.FOREGROUND_SERVICE",
                // the CPU held awake while a stage runs with the screen off or dimmed
                "android.permission.WAKE_LOCK",
                // the one runtime permission (Wear OS 4 and later): without it the Ongoing Activity
                // is not shown and the system sends the brushing face to the back after a minute
                // dimmed (measured in W0b); asked once, at the first Start
                "android.permission.POST_NOTIFICATIONS",
                "${app.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
            ),
            asked,
        )
    }

    @Test
    fun startingPutsTheServiceInTheForegroundWithTheOngoingNoticeAndHoldsTheCpu() {
        val link = Link()
        BrushRunService.link = link
        val controller = Robolectric.buildService(BrushRunService::class.java, start(7)).create()
        val result = controller.get().onStartCommand(start(7), 0, 1)
        assertEquals(Service.START_NOT_STICKY, result)
        val shadow = shadowOf(controller.get())
        assertEquals(AndroidOngoing.NOTIFICATION_ID, shadow.lastForegroundNotificationId)
        val n = shadow.lastForegroundNotification
        assertNotNull(n)
        assertEquals(AndroidOngoing.CHANNEL, n.channelId)
        assertTrue(n.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertNotNull(n.contentIntent)
        assertNotNull(app.getSystemService(NotificationManager::class.java).getNotificationChannel(AndroidOngoing.CHANNEL))
        val lock = ShadowPowerManager.getLatestWakeLock()
        assertNotNull(lock)
        assertTrue(lock.isHeld)
        assertEquals(BrushRunService.WAKE_LOCK_TAG, shadowOf(lock).tag)
        controller.destroy()
        assertFalse(lock.isHeld)
        // the service says which hold it served
        assertEquals(listOf(7), link.stopped)
        assertTrue(link.ended.isEmpty())
    }

    @Test
    fun theSystemsTimeoutIsPassedOnAndTheServiceStopsItself() {
        val link = Link()
        BrushRunService.link = link
        val controller = Robolectric.buildService(BrushRunService::class.java).create()
        controller.get().onStartCommand(start(3), 0, 1)
        // Android 15 and later call both forms; the brush is paused once
        controller.get().onTimeout(1)
        controller.get().onTimeout(1, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(listOf(3 to "timeout"), link.ended)
        assertTrue(shadowOf(controller.get()).isStoppedBySelf)
    }

    @Test
    fun withNothingToHoldItGoesAtOnce() {
        // a service the system brings back after the process was killed has no runtime to serve
        val controller = Robolectric.buildService(BrushRunService::class.java).create()
        controller.get().onStartCommand(Intent(app, BrushRunService::class.java), 0, 1)
        assertTrue(shadowOf(controller.get()).isStoppedBySelf)
    }

    @Test
    fun theOngoingNoticeIsBuiltEvenWithoutNotificationsAllowed() {
        val ongoing = AndroidOngoing(app)
        val n = ongoing.notice()
        assertEquals(AndroidOngoing.CHANNEL, n.channelId)
        assertTrue(n.flags and Notification.FLAG_ONGOING_EVENT != 0)
        ongoing.show(OngoingStatus(WatchRitualStage.BRUSHING, paused = false, waiting = false, title = "Brush"))
        assertEquals("Brush", ongoing.notice().extras.getString(Notification.EXTRA_TITLE))
    }

    @Test
    fun theTapsAreMediaVibrationsNotTouchFeedback() {
        val vibrator = app.getSystemService(VibratorManager::class.java).defaultVibrator
        shadowOf(vibrator).setHasVibrator(true)
        AndroidHaptics(app).play(WatchHaptic.CLICK)
        val attributes = shadowOf(vibrator).vibrationAttributesFromLastVibration as VibrationAttributes
        assertEquals(VibrationAttributes.USAGE_MEDIA, attributes.usage)
    }

    @Test
    @Config(sdk = [30])
    fun onWearOs3TheTapsAreMediaVibrationsToo() {
        @Suppress("DEPRECATION")
        val vibrator = app.getSystemService(Vibrator::class.java)
        shadowOf(vibrator).setHasVibrator(true)
        AndroidHaptics(app).play(WatchHaptic.CLICK)
        assertEquals(AudioAttributes.USAGE_MEDIA, shadowOf(vibrator).audioAttributesFromLastVibration?.usage)
    }

    @Test
    fun anOldServiceGoingAfterARenewalLeavesTheNewHoldAlone() {
        // a stage started at once from its Start card: the old service is stopped and a new one
        // started in the same moment; the old one's end arrives after the new hold began
        val keepAlive = WatchRuntimeHost.keepAliveFor(app, HandlerScheduler(), AndroidOngoing(app)) {}
        var ended = 0
        keepAlive.begin { ended++ }
        keepAlive.end()
        keepAlive.begin { ended++ }
        val link = BrushRunService.link!!
        link.stopped(1)
        link.ended(1, "timeout")
        assertTrue(keepAlive.running)
        assertEquals(0, ended)
        // the new service going without being let go does pause the brush
        link.stopped(2)
        assertFalse(keepAlive.running)
        assertEquals(1, ended)
    }

    @Test
    fun theHostRunsTheForegroundServiceDesign() {
        val keepAlive = WatchRuntimeHost.keepAliveFor(app, HandlerScheduler(), AndroidOngoing(app)) {}
        assertEquals(WristDownDesign.FOREGROUND_SERVICE, keepAlive.design)
        assertFalse(keepAlive.running)
    }
}
