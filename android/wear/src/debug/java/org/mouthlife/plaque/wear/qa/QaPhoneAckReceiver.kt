package org.mouthlife.plaque.wear.qa

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.runtime.WatchRuntimeHost

/**
 * Debug builds only: the phone's answer to a finished brush, sent from the shell on a watch
 * emulator with no phone running (W8, for the Done face's reward in the Play screenshots). It
 * reaches the runtime as a phone's answer would (`WatchRuntime.received`), so the last result is
 * saved and the outbox record retired exactly as after a real ack. On a paired run, send nothing
 * from here: the phone's own answer is the only true one.
 *
 *     adb shell am broadcast -a org.mouthlife.plaque.wear.qa.PHONE_ACK \
 *         -n org.mouthlife.plaque.wearqa/org.mouthlife.plaque.wear.qa.QaPhoneAckReceiver \
 *         --es id last --ei ions 100 --ez stamp true --ez full true
 *
 * `id last` answers the newest finished brush still waiting in the outbox. Only the shell (DUMP)
 * may send it.
 */
class QaPhoneAckReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val runtime = WatchRuntimeHost.get(context)
        val ack = QaPhoneAck.from(
            id = intent.getStringExtra("id"),
            ions = intent.getIntExtra("ions", 0),
            stamp = intent.getBooleanExtra("stamp", false),
            full = intent.getBooleanExtra("full", false),
            outbox = runtime.outbox,
        )
        if (ack == null) {
            WatchRuntimeHost.note("qa: phone answer refused (id ${intent.getStringExtra("id")}, outbox ${runtime.outbox.size})")
            return
        }
        WatchRuntimeHost.note("qa: phone answer ${ack.sessionId} ions ${ack.ionsAwarded} stamp ${ack.stampAwarded} full ${ack.fullReward}")
        runtime.received(ack)
    }
}

/** The answer a QA broadcast stands for, or null when there is nothing to answer. */
object QaPhoneAck {
    const val ACTION = "org.mouthlife.plaque.wear.qa.PHONE_ACK"

    fun from(id: String?, ions: Int, stamp: Boolean, full: Boolean, outbox: List<WatchBrushRecord>): WatchBrushAck? {
        if (ions < 0) return null
        val sessionId = when (id) {
            null -> return null
            "last" -> outbox.maxByOrNull { it.completedAt }?.sessionId ?: return null
            else -> id
        }
        return WatchBrushAck(sessionId, ionsAwarded = ions, stampAwarded = stamp, fullReward = full)
    }
}
