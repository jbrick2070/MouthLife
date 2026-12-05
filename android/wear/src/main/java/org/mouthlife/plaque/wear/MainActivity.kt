package org.mouthlife.plaque.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import org.mouthlife.plaque.wear.session.WatchSession
import org.mouthlife.plaque.wear.ui.WatchFaceState
import org.mouthlife.plaque.wear.ui.WatchRoot
import java.util.UUID

/**
 * Shows the W3 faces (Ready, the running face with its Start cards, Controls, Done), driven by the
 * W1 session: a tap becomes a session event and the face is drawn again from the session's state.
 *
 * W4 adds the runtime around this (docs/wearos-plan.md §10): the clock that ticks the session, the
 * files it is kept in, the Ongoing Activity, haptics, voice and keeping the screen on while a stage
 * runs (Q8). Until then nothing ticks, so a started stage stays where it began.
 */
class MainActivity : ComponentActivity() {
    private val session = WatchSession()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val locales = resources.configuration.locales
        val languages = (0 until locales.size()).map { locales[it].toLanguageTag() }
        setContent {
            var version by remember { mutableIntStateOf(0) }
            val state = remember(version) { WatchFaceState.from(session, languages) }
            WatchRoot(state, onAction = { action ->
                // upper-case, as Swift's UUID().uuidString writes it (W4: WatchSessionId.new())
                session.handle(action.event { UUID.randomUUID().toString().uppercase() }, System.currentTimeMillis() / 1000.0)
                version++
            })
        }
    }
}
