package org.mouthlife.plaque.wear.qa

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.runtime.WatchRuntimeHost

/**
 * Debug builds only: the phone's settings push, sent from the shell on an emulator with no paired
 * phone. Since W5 the phone's own settings arrive through the Data Layer (`/mouthlife/settings`,
 * `link/DataLayerPhoneLink`); this stays for a watch emulator on its own. The settings reach the
 * runtime as a phone's would (`WatchRuntime.received`), so the faces, the voice and the Tile and
 * complication refresh follow them. Its revision is taken from the clock and stays above the last
 * one, so a paired phone's next push (also from its clock) is accepted only if it is newer: on a
 * paired run, send nothing from here.
 *
 *     adb shell am broadcast -a org.mouthlife.plaque.wear.qa.PHONE_SETTINGS \
 *         -n org.mouthlife.plaque.wearqa/org.mouthlife.plaque.wear.qa.QaPhoneSettingsReceiver \
 *         --es lang ja [--ez rinse false] [--ef rinseSec 45] [--ez voice false]
 *
 * `lang none` goes back to the watch's own language. Only the shell (DUMP) may send it.
 */
class QaPhoneSettingsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val runtime = WatchRuntimeHost.get(context)
        val extras = intent.extras
        val next = QaPhoneSettings.from(
            lang = intent.getStringExtra("lang"),
            rinse = if (extras?.containsKey("rinse") == true) intent.getBooleanExtra("rinse", true) else null,
            rinseSec = if (extras?.containsKey("rinseSec") == true) intent.getFloatExtra("rinseSec", 0f).toDouble() else null,
            voice = if (extras?.containsKey("voice") == true) intent.getBooleanExtra("voice", true) else null,
            previous = runtime.settings,
            now = System.currentTimeMillis() / 1000.0,
        )
        if (next == null) {
            WatchRuntimeHost.note("qa: phone settings refused (lang ${intent.getStringExtra("lang")})")
            return
        }
        WatchRuntimeHost.note("qa: phone settings lang=${next.language?.code ?: "watch"} rinse=${next.includeRinse} voice=${next.voiceCoach} rev=${next.revision}")
        runtime.received(next)
    }
}

/** The settings a QA broadcast stands for: what it names changes, the rest stays as it was. */
object QaPhoneSettings {
    const val ACTION = "org.mouthlife.plaque.wear.qa.PHONE_SETTINGS"

    fun from(lang: String?, rinse: Boolean?, rinseSec: Double?, voice: Boolean?, previous: WatchPhoneSettings, now: Double): WatchPhoneSettings? {
        val language = when (lang) {
            null -> previous.language
            "none" -> null
            else -> CoachLanguage.fromCode(lang) ?: return null
        }
        return WatchPhoneSettings(
            includeRinse = rinse ?: previous.includeRinse,
            rinseSec = rinseSec ?: previous.rinseSec,
            language = language,
            revision = WatchPhoneSettings.nextRevision(previous.revision, now),
            voiceCoach = voice ?: previous.voiceCoach,
        )
    }
}
