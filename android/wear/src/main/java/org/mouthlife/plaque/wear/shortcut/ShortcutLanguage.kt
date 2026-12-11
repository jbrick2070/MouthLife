package org.mouthlife.plaque.wear.shortcut

import android.content.Context
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.runtime.FileSessionStore
import org.mouthlife.plaque.wear.runtime.watchLanguages
import java.io.File

/**
 * The language the Tile and the complication write in (slice W4b): the coach language the phone
 * chose, as the faces use it (docs/wearos-plan.md §1), read from the settings file the app keeps;
 * until the phone has sent one, the watch's own language. Read-only: the Tile and the complication
 * run in their own service calls, with or without the app's runtime.
 */
object ShortcutLanguage {
    fun current(context: Context): CoachLanguage =
        FileSessionStore.readSettings(File(context.noBackupFilesDir, FileSessionStore.DIR_NAME))?.language
            ?: watchOwn()

    /** The watch's own language, as the coach would pick it (pickers and previews use this). */
    fun watchOwn(): CoachLanguage = CoachLanguage.detectSystemDefault(watchLanguages())
}

/**
 * Calls [onChange] once each time the language it is shown differs from the last one: the app asks
 * the system for a new Tile and complication when the phone's coach language changes.
 */
class LanguageWatch(private var last: CoachLanguage, private val onChange: (CoachLanguage) -> Unit) {
    fun check(now: CoachLanguage) {
        if (now == last) return
        last = now
        onChange(now)
    }
}
