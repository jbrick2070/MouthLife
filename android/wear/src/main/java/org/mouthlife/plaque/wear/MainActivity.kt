package org.mouthlife.plaque.wear

import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.wear.compose.foundation.AmbientMode
import androidx.wear.compose.foundation.AmbientTickEffect
import androidx.wear.compose.foundation.rememberAmbientModeManager
import org.mouthlife.plaque.wear.runtime.AndroidClock
import org.mouthlife.plaque.wear.runtime.WatchRuntime
import org.mouthlife.plaque.wear.runtime.WatchRuntimeHost
import org.mouthlife.plaque.wear.ui.WatchRoot

/**
 * The W3 faces, driven by the W4 runtime (docs/wearos-plan.md §3.2): a tap becomes a session event,
 * the runtime's clock ticks the ritual, and the face is drawn again whenever the runtime says it
 * changed (once a second while a stage runs, and at every cue). While a stage runs the screen is
 * held fully on (Q8). If the system shows the dimmed (ambient) screen anyway, the face is a still
 * of the current moment, drawn again at each ambient tick from that tick's own time.
 */
class MainActivity : ComponentActivity() {
    private lateinit var runtime: WatchRuntime
    private var version by mutableIntStateOf(0)
    private val changed: () -> Unit = { version++ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        runtime = WatchRuntimeHost.get(this)
        WatchRuntimeHost.screen.window = window
        runtime.addListener(changed)
        val reduceMotion = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        setContent {
            val ambient = rememberAmbientModeManager()
            val dimmed = ambient.currentAmbientMode is AmbientMode.Ambient
            var ambientTick by remember { mutableIntStateOf(0) }
            if (dimmed) ambient.AmbientTickEffect { ambientTick++ }
            val state = remember(version, dimmed, ambientTick) {
                runtime.faceState(dimmed = dimmed, reduceMotion = reduceMotion, frameUptime = if (dimmed) AndroidClock.uptimeSec() else null)
            }
            WatchRoot(state, onAction = runtime::handle)
        }
    }

    override fun onResume() {
        super.onResume()
        runtime.cameForward()
    }

    override fun onStop() {
        super.onStop()
        // without wrist-down running (W0b) a brush in progress is paused and kept to resume
        if (!isChangingConfigurations) runtime.wentBackground()
    }

    override fun onDestroy() {
        runtime.removeListener(changed)
        if (WatchRuntimeHost.screen.window === window) WatchRuntimeHost.screen.window = null
        super.onDestroy()
    }
}
