package org.mouthlife.plaque.wear.qa

import android.content.Intent
import android.content.pm.PackageManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * The debug-only stand-in for the phone's settings push (W4e): until the Data Layer arrives (W5),
 * the emulator half sends the coach language, the voice switch and the rinse from the shell, and
 * they reach the runtime exactly as a phone's settings would. Debug builds only; only the shell
 * (which holds DUMP) may send it.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class QaPhoneSettingsTest {
    private val before = WatchPhoneSettings(includeRinse = true, rinseSec = 30.0, language = CoachLanguage.GERMAN, revision = 100.0, voiceCoach = true)

    @Test
    fun aLanguageChangeKeepsTheRestAndRaisesTheRevision() {
        val next = QaPhoneSettings.from(lang = "ja", rinse = null, rinseSec = null, voice = null, previous = before, now = 50.0)!!
        assertEquals(CoachLanguage.JAPANESE, next.language)
        assertEquals(true, next.includeRinse)
        assertEquals(30.0, next.rinseSec, 0.0)
        assertEquals(true, next.voiceCoach)
        // above the last revision even with a clock behind it (WatchPhoneSettings.nextRevision)
        assertEquals(101.0, next.revision, 0.0)
        val later = QaPhoneSettings.from(lang = null, rinse = false, rinseSec = 45.0, voice = false, previous = next, now = 5_000.0)!!
        assertEquals(CoachLanguage.JAPANESE, later.language)
        assertEquals(false, later.includeRinse)
        assertEquals(45.0, later.rinseSec, 0.0)
        assertEquals(false, later.voiceCoach)
        assertEquals(5_000.0, later.revision, 0.0)
    }

    @Test
    fun noneGoesBackToTheWatchsOwnLanguageAndAnUnknownCodeIsRefused() {
        assertNull(QaPhoneSettings.from(lang = "none", rinse = null, rinseSec = null, voice = null, previous = before, now = 0.0)!!.language)
        assertEquals(CoachLanguage.ZH_HK, QaPhoneSettings.from("zh-HK", null, null, null, before, 0.0)!!.language)
        assertNull(QaPhoneSettings.from(lang = "xx", rinse = null, rinseSec = null, voice = null, previous = before, now = 0.0))
    }

    @Test
    fun onlyTheShellMaySendItInTheDebugBuild() {
        val context = RuntimeEnvironment.getApplication()
        val found = context.packageManager.queryBroadcastReceivers(Intent(QaPhoneSettings.ACTION).setPackage(context.packageName), PackageManager.GET_META_DATA)
        assertEquals(1, found.size)
        val r = found.single().activityInfo
        assertEquals(QaPhoneSettingsReceiver::class.java.name, r.name)
        assertTrue(r.exported)
        assertEquals("android.permission.DUMP", r.permission)
    }
}
