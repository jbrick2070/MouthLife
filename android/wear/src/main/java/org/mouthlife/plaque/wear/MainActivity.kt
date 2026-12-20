package org.mouthlife.plaque.wear

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.wear.compose.foundation.AmbientMode
import androidx.wear.compose.foundation.AmbientTickEffect
import androidx.wear.compose.foundation.rememberAmbientModeManager
import org.mouthlife.plaque.wear.runtime.AndroidClock
import org.mouthlife.plaque.wear.runtime.NoticePermission
import org.mouthlife.plaque.wear.runtime.WatchRuntime
import org.mouthlife.plaque.wear.runtime.WatchRuntimeHost
import org.mouthlife.plaque.wear.shortcut.ShortcutLaunch
import org.mouthlife.plaque.wear.ui.AmbientSupport
import org.mouthlife.plaque.wear.ui.AnimationSetting
import org.mouthlife.plaque.wear.ui.FaceAction
import org.mouthlife.plaque.wear.ui.WatchRoot

/**
 * The W3 faces, driven by the W4 runtime (docs/wearos-plan.md §3.2): a tap becomes a session event,
 * the runtime's clock ticks the ritual, and the face is drawn again whenever the runtime says it
 * changed (once a second while a stage runs, and at every cue). While a stage runs the screen is
 * held fully on (Q8). If the system shows the dimmed (ambient) screen anyway, the face is a still
 * of the current moment, drawn again at each ambient tick from that tick's own time.
 *
 * On Wear OS 4 and later the first Start (or Resume) asks once for notifications, which the Ongoing
 * Activity needs (W0b, [NoticePermission]); the brush begins when the question is answered, either way.
 */
class MainActivity : ComponentActivity() {
    private lateinit var runtime: WatchRuntime
    private var version by mutableIntStateOf(0)
    private val changed: () -> Unit = { version++ }
    /** The Start or Resume that waits for the notification question to be answered. */
    private var waitingAction: FaceAction? = null
    /**
     * The system's animations are off (Settings, Accessibility, Remove animations): read at launch,
     * again whenever the app comes forward, and whenever the setting changes while it is open.
     */
    private var reduceMotion by mutableStateOf(false)
    private val animationWatcher = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) = readAnimationSetting()
    }
    // lint asks for androidx.fragment 1.3.0+ (the Tile's complication library brings an older one
    // in); no fragment is used here: this is a ComponentActivity, whose result API is its own
    @SuppressLint("InvalidFragmentVersionForActivityResult")
    private val askNotices = registerForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        WatchRuntimeHost.note("notifications ${if (allowed) "allowed" else "not allowed"}")
        val action = waitingAction
        waitingAction = null
        if (action != null && ::runtime.isInitialized) runtime.handle(action)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // a second copy opened by the Tile (which cannot ask for "single top") or by the launcher
        // over a Tile-opened task: let the one below, with the ritual as it was, come back (W4b)
        if (ShortcutLaunch.handsOver(isTaskRoot, restored = savedInstanceState != null, intent = intent)) {
            finish()
            return
        }
        runtime = WatchRuntimeHost.get(this)
        ShortcutLaunch.openedFrom(intent)?.let { WatchRuntimeHost.note("opened from the $it") }
        WatchRuntimeHost.screen.window = window
        runtime.addListener(changed)
        readAnimationSetting()
        contentResolver.registerContentObserver(Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE), false, animationWatcher)
        // the ambient manager needs the watch's wear-sdk library, which older watches lack (W0b)
        val ambientAvailable = AmbientSupport.available()
        setContent {
            if (ambientAvailable) AmbientAwareFace(reduceMotion) else Face(dimmed = false, ambientTick = 0, reduceMotion = reduceMotion)
        }
    }

    private fun readAnimationSetting() {
        reduceMotion = AnimationSetting.off(Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f))
    }

    /** The face, told when the system dims the screen and at each ambient tick. */
    @Composable
    private fun AmbientAwareFace(reduceMotion: Boolean) {
        val ambient = rememberAmbientModeManager()
        val dimmed = ambient.currentAmbientMode is AmbientMode.Ambient
        var ambientTick by remember { mutableIntStateOf(0) }
        if (dimmed) ambient.AmbientTickEffect { ambientTick++ }
        // the debug diary notes each switch, for the emulator half's ambient check (W4e)
        LaunchedEffect(dimmed) { WatchRuntimeHost.note(if (dimmed) "ambient: dimmed" else "ambient: interactive") }
        Face(dimmed, ambientTick, reduceMotion)
    }

    @Composable
    private fun Face(dimmed: Boolean, ambientTick: Int, reduceMotion: Boolean) {
        val state = remember(version, dimmed, ambientTick, reduceMotion) {
            runtime.faceState(dimmed = dimmed, reduceMotion = reduceMotion, frameUptime = if (dimmed) AndroidClock.uptimeSec() else null)
        }
        WatchRoot(state, onAction = ::act, projectRinse = { runtime.ritualAt(AndroidClock.uptimeSec()) })
    }

    /** A tap on a face; the first Start or Resume asks for notifications first (once). */
    private fun act(action: FaceAction) {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val granted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (waitingAction == null &&
            NoticePermission.shouldAsk(action, Build.VERSION.SDK_INT, granted, prefs.getBoolean(ASKED_NOTICES, false))
        ) {
            prefs.edit().putBoolean(ASKED_NOTICES, true).apply()
            waitingAction = action
            askNotices.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        if (waitingAction != null) return
        runtime.handle(action)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // the complication's tap reaches the open activity ("single top"): it shows what it showed
        ShortcutLaunch.openedFrom(intent)?.let { WatchRuntimeHost.note("opened from the $it") }
    }

    override fun onResume() {
        super.onResume()
        // the setting may have changed while another app (Settings) was in front
        readAnimationSetting()
        runtime.cameForward()
    }

    override fun onStop() {
        super.onStop()
        // a running stage carries on while the short foreground service holds it (W0b); without
        // it (the system refused it, or it ran out) the brush is paused and kept to resume
        if (!isChangingConfigurations) runtime.wentBackground()
    }

    override fun onDestroy() {
        // a copy that handed over (above) never built anything to let go of
        if (::runtime.isInitialized) {
            contentResolver.unregisterContentObserver(animationWatcher)
            runtime.removeListener(changed)
            if (WatchRuntimeHost.screen.window === window) WatchRuntimeHost.screen.window = null
        }
        super.onDestroy()
    }

    private companion object {
        /** The app's own small preferences (out of any backup: allowBackup is off). */
        const val PREFS = "watch"
        const val ASKED_NOTICES = "askedNotices"
    }
}
