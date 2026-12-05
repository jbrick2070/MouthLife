package org.mouthlife.plaque.wear.runtime

import android.content.Context
import android.os.Looper
import org.mouthlife.plaque.wear.shortcut.LanguageWatch
import org.mouthlife.plaque.wear.shortcut.ShortcutRefresh
import java.io.File
import java.util.concurrent.Executors

/**
 * The one watch runtime of the app process, built on first use from the main thread and kept
 * across activity restarts (a ritual outlives a recreated activity, as the Apple Watch's controller
 * outlives its views). The activity hands its window to [screen] for Q8's screen hold.
 */
object WatchRuntimeHost {
    val screen = WindowScreen()
    private var runtime: WatchRuntime? = null
    private var diary: DiaryPort? = null

    fun get(context: Context): WatchRuntime {
        check(Looper.myLooper() == Looper.getMainLooper()) { "the watch runtime lives on the main thread" }
        return runtime ?: build(context.applicationContext).also { built ->
            runtime = built
            // the Tile and the complication write in the coach language: when the phone changes
            // it, the system is asked for both again (W4b)
            val language = LanguageWatch(built.language) { ShortcutRefresh.request(context.applicationContext) }
            built.addListener { language.check(built.language) }
        }
    }

    /** A line in the debug diary (nothing in a release build). */
    fun note(line: String) {
        diary?.note(line)
    }

    private fun build(app: Context): WatchRuntime {
        val scheduler = HandlerScheduler()
        val writer = Executors.newSingleThreadExecutor { r -> Thread(r, "mouthlife-session-files") }
        val diary = FileDiary.forApp(app).also { this.diary = it }
        // app-private storage, out of any backup (allowBackup=false and the extraction rules)
        val store = FileSessionStore(File(app.noBackupFilesDir, FileSessionStore.DIR_NAME), OsDurability, writer) { diary.note(it) }
        val musicOut = AndroidMusicOutput(app, scheduler)
        val music = WatchMusic(musicOut, AndroidClock, scheduler)
        musicOut.onInterruption = { began -> music.interruption(began) }
        val tts = AndroidTts(app) { music.releaseIfIdle() }
        music.speechActive = { tts.speaking }
        return WatchRuntime(
            RuntimePorts(
                clock = AndroidClock,
                scheduler = scheduler,
                store = store,
                haptics = AndroidHaptics(app),
                voice = WatchVoice(tts),
                music = music,
                // W0b's measured design replaces this (docs/wearos-plan.md §3.2, W4 row)
                keepAlive = ProvisionalKeepAlive(),
                ongoing = AndroidOngoing(app),
                screen = screen,
                phone = NoPhoneLink,
                diary = diary,
                watchLanguages = ::watchLanguages,
            ),
        )
    }
}
