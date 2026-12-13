package org.mouthlife.plaque.wear.runtime

import android.content.Context
import android.os.Looper
import org.mouthlife.plaque.wear.link.DataLayerPhoneLink
import org.mouthlife.plaque.wear.link.PlayWatchDataLayer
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

    /**
     * Wrist-down running as W0b measured and chose it: design (b), the short foreground service.
     * Its notification is the Ongoing Activity's; its timeout or end pauses the brush.
     */
    fun keepAliveFor(app: Context, scheduler: RuntimeScheduler, ongoing: AndroidOngoing, note: (String) -> Unit): WristDownKeepAlive {
        val port = AndroidServicePort(app)
        val keepAlive = ForegroundServiceKeepAlive(port, scheduler, note)
        BrushRunService.link = object : BrushRunService.Link {
            override fun notice() = ongoing.notice()

            // only the service of the hold now held can end it (an old one may go after a renewal)
            override fun ended(generation: Int, reason: String) {
                if (generation == port.generation) keepAlive.systemEnded(reason)
            }

            override fun stopped(generation: Int) {
                // gone without being let go (a stop the app did not ask for): pause the brush
                if (generation == port.generation) keepAlive.systemEnded("destroyed")
                ongoing.refresh()
            }
        }
        return keepAlive
    }

    private fun build(app: Context): WatchRuntime {
        val scheduler = HandlerScheduler()
        val writer = Executors.newSingleThreadExecutor { r -> Thread(r, "mouthlife-session-files") }
        val diary = FileDiary.forApp(app).also { this.diary = it }
        // app-private storage, out of any backup (allowBackup=false and the extraction rules)
        val store = FileSessionStore(File(app.noBackupFilesDir, FileSessionStore.DIR_NAME), OsDurability, writer) { diary.note(it) }
        val musicOut = AndroidMusicOutput(app, scheduler)
        val music = WatchMusic(musicOut, AndroidClock, scheduler)
        musicOut.onInterruption = { began, permanent ->
            diary.note(if (!began) "audio focus given back" else if (permanent) "audio focus taken for good" else "audio focus taken for a while")
            music.interruption(began, permanent)
        }
        val tts = AndroidTts(app) { music.releaseIfIdle() }
        music.speechActive = { tts.speaking }
        val ongoing = AndroidOngoing(app)
        // the Data Layer (W5): reconciled at start, at every outbox flush and on every change
        val layer = PlayWatchDataLayer(app)
        val link = DataLayerPhoneLink(layer, diary::note)
        val runtime = WatchRuntime(
            RuntimePorts(
                clock = AndroidClock,
                scheduler = scheduler,
                store = store,
                haptics = AndroidHaptics(app),
                voice = WatchVoice(tts, diary::note),
                music = music,
                // W0b's measured design (docs/wearos-plan.md §3.2 and its W0b record)
                keepAlive = keepAliveFor(app, scheduler, ongoing, diary::note),
                ongoing = ongoing,
                screen = screen,
                phone = link,
                diary = diary,
                watchLanguages = ::watchLanguages,
                // TalkBack reads the quarter's place; the coach then leaves out its number
                screenReader = AndroidScreenReader(app),
            ),
        )
        link.attach(runtime)
        layer.listen { link.changed() }
        link.reconcile()
        return runtime
    }
}
