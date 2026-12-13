package org.mouthlife.plaque.wear.runtime

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.LocaleList
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.view.Window
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import org.mouthlife.plaque.wear.MainActivity
import org.mouthlife.plaque.wear.R
import org.mouthlife.plaque.wear.session.WatchHaptic
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

// The Android side of each runtime port (W4a). Thin on purpose: every decision is in the plain
// Kotlin runtime, tested on the desk; these only call the platform. Not yet run on an emulator or
// a watch (the emulator half of W4 waits for W0b).

/** `SystemClock.elapsedRealtime` (monotonic, counts sleep) and the wall clock. */
object AndroidClock : RuntimeClock {
    override fun uptimeSec(): Double = SystemClock.elapsedRealtime() / 1000.0
    override fun wallSec(): Double = System.currentTimeMillis() / 1000.0
}

/** Work on the main thread through a Handler: a repeating task re-posts itself after each run. */
class HandlerScheduler(private val handler: Handler = Handler(Looper.getMainLooper())) : RuntimeScheduler {
    override fun every(periodSec: Double, block: () -> Unit): Cancellable {
        val ms = (periodSec * 1000).toLong().coerceAtLeast(1)
        var cancelled = false
        val tick = object : Runnable {
            override fun run() {
                if (cancelled) return
                handler.postDelayed(this, ms)
                block()
            }
        }
        handler.postDelayed(tick, ms)
        return Cancellable {
            cancelled = true
            handler.removeCallbacks(tick)
        }
    }

    override fun after(delaySec: Double, block: () -> Unit): Cancellable {
        val run = Runnable { block() }
        handler.postDelayed(run, (delaySec * 1000).toLong().coerceAtLeast(0))
        return Cancellable { handler.removeCallbacks(run) }
    }
}

/**
 * Whether TalkBack (or another spoken-feedback screen reader) is on, kept up to date by the
 * accessibility manager's listeners, so a screen reader turned on or off during a brush counts from
 * the next spoken word ([CoachOverScreenReader]). Built once for the app's life; never let go.
 */
class AndroidScreenReader(context: Context) : () -> Boolean {
    private val manager = context.applicationContext.getSystemService(AccessibilityManager::class.java)
    @Volatile
    private var on = read()

    init {
        manager?.addTouchExplorationStateChangeListener { on = read() }
        manager?.addAccessibilityStateChangeListener { on = read() }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            manager?.addAccessibilityServicesStateChangeListener { on = read() }
        }
    }

    private fun read(): Boolean {
        val m = manager ?: return false
        if (!m.isEnabled) return false
        val spoken = m.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_SPOKEN).size
        return CoachOverScreenReader.on(m.isTouchExplorationEnabled, spoken)
    }

    override fun invoke(): Boolean = on
}

/**
 * The wrist taps: [HapticPatterns] through the default vibrator (`VIBRATE` only), marked as media
 * vibrations (W0b). Unmarked, the system files the short taps as touch feedback (seen on the
 * Wear OS 6 emulator: `usage: TOUCH`), which the watch's "touch vibration" setting turns off and
 * which an app out of the front may not play; media vibrations follow the media intensity and play
 * while the short foreground service holds the app in the foreground. Android 11 and 12 take the
 * kind as audio attributes and still file these as touch, but do not gate touch vibrations by that
 * setting (measured on the Wear OS 3 emulator: played with it off, and from the service).
 */
class AndroidHaptics(context: Context) : HapticsPort {
    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        context.getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Vibrator::class.java)
    }

    override fun play(haptic: WatchHaptic) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        val effect = VibrationEffect.createWaveform(HapticPatterns.of(haptic).waveform(), -1)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA))
        } else {
            // the only form before Android 13; deprecated from 33, where the branch above is taken
            @Suppress("DEPRECATION")
            v.vibrate(effect, MEDIA_AUDIO)
        }
    }

    private companion object {
        /** Before Android 13 the vibration's kind is given as audio attributes. */
        val MEDIA_AUDIO: AudioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
    }
}

/**
 * TextToSpeech on the watch. Only installed, offline voices are offered (the phone plugin's
 * `isLocalVoice`), and network synthesis is refused for every word. [onQuiet] runs on the main
 * thread when a word ends or is cut off.
 */
class AndroidTts(context: Context, private val onQuiet: () -> Unit) : TtsPort {
    private val main = Handler(Looper.getMainLooper())
    @Volatile
    override var ready = false
        private set
    @Volatile
    var speaking = false
        private set
    private var count = 0L
    private val tts: TextToSpeech = TextToSpeech(context.applicationContext) { status -> ready = status == TextToSpeech.SUCCESS }

    init {
        tts.setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build(),
        )
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                speaking = true
            }

            override fun onDone(utteranceId: String?) = quiet()

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) = quiet()

            override fun onError(utteranceId: String?, errorCode: Int) = quiet()

            override fun onStop(utteranceId: String?, interrupted: Boolean) = quiet()
        })
    }

    private fun quiet() {
        speaking = false
        main.post(onQuiet)
    }

    private fun isLocal(v: Voice): Boolean {
        if (v.locale == null || v.isNetworkConnectionRequired) return false
        return v.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) != true
    }

    override fun voices(): List<VoiceInfo> =
        tts.voices?.mapNotNull { v -> v.locale?.let { VoiceInfo(it.toLanguageTag(), v.quality, isLocal(v), v.name) } } ?: emptyList()

    override fun speak(text: String, voice: VoiceInfo): Boolean {
        val v = tts.voices?.firstOrNull { it.name == voice.name } ?: return false
        if (tts.setVoice(v) != TextToSpeech.SUCCESS) return false
        val params = Bundle()
        // deprecated but still honoured: never synthesise over the network (the phone plugin does the same)
        @Suppress("DEPRECATION")
        params.putString(TextToSpeech.Engine.KEY_FEATURE_NETWORK_SYNTHESIS, "false")
        return tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, "ml_watch_${count++}") == TextToSpeech.SUCCESS
    }

    override fun stop() {
        tts.stop()
    }
}

/**
 * The songs from res/raw on the watch speaker (or Bluetooth earbuds when they are on), each with
 * audio focus while it plays. A call, the assistant or an alarm taking the focus is an interruption
 * until it gives it back; another app's music taking it for good quiets the stage it came in (W4e).
 */
class AndroidMusicOutput(context: Context, private val scheduler: RuntimeScheduler) : MusicOutput {
    private val app = context.applicationContext
    private val audio = app.getSystemService(AudioManager::class.java)
    /** The audio was taken (`began`, and whether for good) or given back. */
    var onInterruption: (began: Boolean, permanent: Boolean) -> Unit = { _, _ -> }
    private val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(attributes)
        .setOnAudioFocusChangeListener({ change ->
            when (MusicInterruption.of(change)) {
                MusicInterruption.PERMANENT -> onInterruption(true, true)
                MusicInterruption.TRANSIENT -> onInterruption(true, false)
                MusicInterruption.ENDED -> onInterruption(false, false)
                null -> Unit
            }
        }, Handler(Looper.getMainLooper()))
        .build()

    override fun open(song: String, loop: Boolean): MusicTrack? {
        val id = when (song) {
            "watch_brush" -> R.raw.watch_brush
            "watch_floss" -> R.raw.watch_floss
            "watch_rinse" -> R.raw.watch_rinse
            else -> return null
        }
        val player = MediaPlayer.create(app, id, attributes, audio?.generateAudioSessionId() ?: 0) ?: return null
        player.isLooping = loop
        return MediaTrack(player, scheduler)
    }

    override fun activate(): Boolean = audio?.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED

    override fun release() {
        audio?.abandonAudioFocusRequest(focus)
    }
}

/** One MediaPlayer; volume fades are stepped on the main thread. */
private class MediaTrack(private val player: MediaPlayer, private val scheduler: RuntimeScheduler) : MusicTrack {
    private var released = false
    private var fadeTask: Cancellable? = null
    private var level = 1f
    override val durationSec: Double = player.duration / 1000.0
    override val positionSec: Double get() = if (released) 0.0 else player.currentPosition / 1000.0
    override val playing: Boolean get() = !released && player.isPlaying
    override var volume: Float
        get() = level
        set(value) {
            fadeTask?.cancel()
            fadeTask = null
            setLevel(value)
        }

    private fun setLevel(v: Float) {
        level = v.coerceIn(0f, 1f)
        if (!released) player.setVolume(level, level)
    }

    override fun seek(sec: Double) {
        if (!released) player.seekTo((sec * 1000).toLong(), MediaPlayer.SEEK_CLOSEST)
    }

    override fun play(): Boolean {
        if (released) return false
        return try {
            player.start()
            true
        } catch (_: IllegalStateException) {
            false
        }
    }

    override fun pause() {
        if (playing) player.pause()
    }

    override fun fade(to: Float, overSec: Double) {
        fadeTask?.cancel()
        val from = level
        val steps = (overSec / 0.05).toInt().coerceAtLeast(1)
        var step = 0
        lateinit var task: Cancellable
        task = scheduler.every(0.05) {
            step++
            setLevel(from + (to - from) * step / steps)
            if (step >= steps) {
                task.cancel()
                if (fadeTask === task) fadeTask = null
            }
        }
        fadeTask = task
    }

    override fun stop() {
        if (released) return
        fadeTask?.cancel()
        released = true
        try {
            player.stop()
        } catch (_: IllegalStateException) {
        }
        player.release()
    }
}

/**
 * The Ongoing Activity (Wear OS quality guideline WO-V4) for a ritual under way: the way back to
 * the face from the watch face and the launcher, and what keeps the brushing face in front with the
 * wrist down. W0b settled how it is shown: while a stage runs it is the notification of the short
 * foreground service ([BrushRunService]); while paused or on a Start card it is posted on its own.
 * The system shows it only where notifications are allowed: always on Wear OS 3, and on Wear OS 4
 * and later with `POST_NOTIFICATIONS`, asked once at the first Start ([NoticePermission]). Refused,
 * the service still runs (its notice is kept out of sight), and the brush carries on.
 */
class AndroidOngoing(context: Context) : OngoingPort {
    private val app = context.applicationContext
    private var last: OngoingStatus? = null

    companion object {
        const val CHANNEL = "brushing"
        const val NOTIFICATION_ID = 1

        private fun channel(app: Context) {
            val manager = app.getSystemService(NotificationManager::class.java)
            if (manager?.getNotificationChannel(CHANNEL) == null) {
                manager?.createNotificationChannel(NotificationChannel(CHANNEL, app.getString(R.string.app_name), NotificationManager.IMPORTANCE_LOW))
            }
        }

        private fun builder(app: Context, title: String): NotificationCompat.Builder {
            channel(app)
            val tap = PendingIntent.getActivity(
                app, 0,
                Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val builder = NotificationCompat.Builder(app, CHANNEL)
                .setSmallIcon(R.drawable.ic_ongoing)
                .setContentTitle(title)
                .setContentIntent(tap)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            OngoingActivity.Builder(app, NOTIFICATION_ID, builder)
                .setStaticIcon(R.drawable.ic_ongoing)
                .setTouchIntent(tap)
                .setTitle(title)
                .setContentDescription(title)
                .setStatus(Status.Builder().addTemplate(title).build())
                .build()
                .apply(app)
            return builder
        }

        /** The notice before the runtime has said which stage is running: the app's name. */
        fun plainNotice(context: Context): Notification {
            val app = context.applicationContext
            return builder(app, app.getString(R.string.app_name)).build()
        }
    }

    /** The notice for the foreground service: the stage last shown, or the plain one. */
    fun notice(): Notification = last?.let { builder(app, it.title).build() } ?: plainNotice(app)

    private fun allowed(): Boolean {
        if (!NotificationManagerCompat.from(app).areNotificationsEnabled()) return false
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    }

    override fun show(status: OngoingStatus?) {
        last = status
        val nm = NotificationManagerCompat.from(app)
        if (status == null) {
            // while the foreground service still runs (Done fading out) the system keeps its
            // notice; [refresh] takes it down when the service goes
            nm.cancel(NOTIFICATION_ID)
            return
        }
        if (!allowed()) return
        try {
            nm.notify(NOTIFICATION_ID, builder(app, status.title).build())
        } catch (_: SecurityException) {
            // notifications were turned off between the check and the post
        }
    }

    /** The foreground service has gone: post the notice again for a ritual still under way, or take it down. */
    fun refresh() {
        val status = last
        if (status == null || !allowed()) NotificationManagerCompat.from(app).cancel(NOTIFICATION_ID) else show(status)
    }
}

/** Holds the screen fully on (Q8) through the activity's window while a stage runs. */
class WindowScreen : ScreenPort {
    private var on = false
    var window: Window? = null
        set(value) {
            field = value
            apply()
        }

    override fun keepOn(on: Boolean) {
        this.on = on
        apply()
    }

    private fun apply() {
        val w = window ?: return
        if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
}

/**
 * The runtime's diary, kept on the watch only (files/watch-log.txt), debug builds only, as the
 * Apple Watch's `WatchLog`: a release build writes nothing. Past 300 KB only the newest 100 KB stay.
 */
class FileDiary private constructor(private val file: File?) : DiaryPort {
    private val writer = Executors.newSingleThreadExecutor { r -> Thread(r, "mouthlife-diary") }
    private val stamp = SimpleDateFormat("HH:mm:ss.SSS", Locale.ROOT)

    companion object {
        fun forApp(context: Context): FileDiary {
            val debuggable = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
            return FileDiary(if (debuggable) File(context.filesDir, "watch-log.txt") else null)
        }
    }

    override fun note(line: String) {
        val f = file ?: return
        val text = stamp.format(Date()) + " " + line + "\n"
        writer.execute {
            try {
                f.appendText(text)
                if (f.length() > 300_000) {
                    val all = f.readBytes()
                    f.writeBytes(all.copyOfRange(all.size - 100_000, all.size))
                }
            } catch (_: java.io.IOException) {
            }
        }
    }
}

/** The watch's own preferred languages, for the coach language until the phone sends its choice. */
fun watchLanguages(): List<String> {
    val list = LocaleList.getDefault()
    return (0 until list.size()).map { list[it].toLanguageTag() }
}
