package org.mouthlife.plaque.wear.qa

import android.content.Intent
import android.content.pm.PackageManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchStageOutcome
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * The debug-only stand-in for the phone's answer (W8): on a watch emulator with no phone running,
 * the shell answers the newest finished brush as the phone would (`WatchRuntime.received`), so the
 * Done face's reward can be captured for the Play screenshots. Debug builds only; only the shell
 * (which holds DUMP) may send it; the release check refuses any QA component.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class QaPhoneAckTest {
    private fun record(id: String, at: Double) = WatchBrushRecord(
        sessionId = id, brushedSec = 120.0, floss = WatchStageOutcome.TIMED, rinse = WatchStageOutcome.TIMED,
        rinseOffered = true, completedAt = at,
    )

    @Test
    fun lastAnswersTheNewestFinishedBrush() {
        val outbox = listOf(record("A1B2C3D4-0000-0000-0000-000000000001", 100.0), record("A1B2C3D4-0000-0000-0000-000000000002", 200.0))
        assertEquals(
            WatchBrushAck("A1B2C3D4-0000-0000-0000-000000000002", ionsAwarded = 100, stampAwarded = true, fullReward = true),
            QaPhoneAck.from(id = "last", ions = 100, stamp = true, full = true, outbox = outbox),
        )
        assertEquals(
            WatchBrushAck("A1B2C3D4-0000-0000-0000-000000000001", ionsAwarded = 5, stampAwarded = false, fullReward = false),
            QaPhoneAck.from(id = "A1B2C3D4-0000-0000-0000-000000000001", ions = 5, stamp = false, full = false, outbox = outbox),
        )
    }

    @Test
    fun nothingToAnswerOrANegativeRewardIsRefused() {
        assertNull(QaPhoneAck.from(id = "last", ions = 100, stamp = true, full = true, outbox = emptyList()))
        assertNull(QaPhoneAck.from(id = null, ions = 100, stamp = true, full = true, outbox = listOf(record("X", 1.0))))
        assertNull(QaPhoneAck.from(id = "last", ions = -1, stamp = false, full = false, outbox = listOf(record("X", 1.0))))
    }

    @Test
    fun onlyTheShellMaySendItInTheDebugBuild() {
        val context = RuntimeEnvironment.getApplication()
        val found = context.packageManager.queryBroadcastReceivers(Intent(QaPhoneAck.ACTION).setPackage(context.packageName), PackageManager.GET_META_DATA)
        assertEquals(1, found.size)
        val r = found.single().activityInfo
        assertEquals(QaPhoneAckReceiver::class.java.name, r.name)
        assertTrue(r.exported)
        assertEquals("android.permission.DUMP", r.permission)
    }
}
