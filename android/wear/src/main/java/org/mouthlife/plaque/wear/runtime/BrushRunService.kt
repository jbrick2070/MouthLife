package org.mouthlife.plaque.wear.runtime

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * The short foreground service of the wrist-down design (W0b, docs/wearos-plan.md §3.2 and its W0b
 * record). It does no work of its own: while it runs, the process stays in the foreground for the
 * system (the clock, the taps and the voice keep going with the wearer at the watch face or a
 * notification), and it holds a partial wake lock so the clock's ticks are not stalled by a sleeping
 * CPU with the screen palm-covered or dimmed. Its notification is the Ongoing Activity's own.
 *
 * Type `shortService`: no type permission and no Play declaration, about three minutes allowed by
 * Android 14 and later. The runtime holds it for one running stage at a time (2:00 at most). Not
 * sticky: a killed process comes back as Resume from the checkpoint, never as a service on its own.
 */
class BrushRunService : Service() {
    /**
     * What the service tells the one watch runtime (set by [WatchRuntimeHost.keepAliveFor]). Each
     * start carries the hold's [generation], so an old service that ends after a new hold began (a
     * stage started at once from its Start card) is told apart from the new one.
     */
    interface Link {
        /** The notification to show, or null for the plain one. */
        fun notice(): Notification?

        /** The system took the service away ("timeout", "refused"): pause the brush. */
        fun ended(generation: Int, reason: String)

        /** The service has gone, asked or not (the Ongoing Activity is posted again or taken down). */
        fun stopped(generation: Int)
    }

    companion object {
        const val WAKE_LOCK_TAG = "MouthLife:brush"
        const val EXTRA_GENERATION = "generation"

        /** The wake lock's own limit, a little past the keep-alive's guard. */
        const val WAKE_LOCK_TIMEOUT_MS = ((ForegroundServiceKeepAlive.GUARD_SEC + 10) * 1000).toLong()

        /** Main thread only. */
        var link: Link? = null
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private var timedOut = false
    private var generation = -1

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val link = link
        generation = intent?.getIntExtra(EXTRA_GENERATION, -1) ?: -1
        // the system needs the service in the foreground once it was started for it, even when
        // there is nothing to hold (a stale start): then it goes at once
        val notice = link?.notice() ?: AndroidOngoing.plainNotice(this)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ServiceCompat.startForeground(this, AndroidOngoing.NOTIFICATION_ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
            } else {
                // before Android 14 the manifest's type is used and there is no timeout
                startForeground(AndroidOngoing.NOTIFICATION_ID, notice)
            }
        } catch (e: RuntimeException) {
            // refused (the app was no longer in front): the brush is paused and kept
            stopSelf()
            link?.ended(generation, "refused")
            return START_NOT_STICKY
        }
        if (link == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (wakeLock == null) {
            wakeLock = getSystemService(PowerManager::class.java)
                ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG)
                ?.apply {
                    setReferenceCounted(false)
                    acquire(WAKE_LOCK_TIMEOUT_MS)
                }
        }
        return START_NOT_STICKY
    }

    /** Android 14: the short service's time is up. It must stop within seconds, or the app is not responding. */
    override fun onTimeout(startId: Int) = timeout()

    override fun onTimeout(startId: Int, fgsType: Int) = timeout()

    private fun timeout() {
        if (timedOut) return
        timedOut = true
        stopSelf()
        link?.ended(generation, "timeout")
    }

    override fun onDestroy() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        // the notification stays for the Ongoing Activity to take over or take down
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH)
        link?.stopped(generation)
        super.onDestroy()
    }
}

/** Starts and stops [BrushRunService]; the system's answers come back through [BrushRunService.Link]. */
class AndroidServicePort(context: Context) : ForegroundServicePort {
    private val app = context.applicationContext
    private val intent get() = Intent(app, BrushRunService::class.java)

    /** The hold now asked for (counted up at each start). */
    var generation = 0
        private set

    override fun start(): Boolean = try {
        generation++
        ContextCompat.startForegroundService(app, intent.putExtra(BrushRunService.EXTRA_GENERATION, generation))
        true
    } catch (e: IllegalStateException) {
        // ForegroundServiceStartNotAllowedException (Android 12+) and the older background refusal
        false
    } catch (e: SecurityException) {
        false
    }

    override fun stop() {
        app.stopService(intent)
    }
}
