package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchStageOutcome

/**
 * The phone's answer kept for Ready ("Last brush: +N F⁻", docs/wearos-plan.md §3.4) and when that
 * brush ended, so an older brush's answer arriving later cannot replace it (§3.3).
 */
data class LastResult(val ack: WatchBrushAck, val brushAt: Double?) {
    companion object {
        /**
         * The result to keep after [ack] arrives for a brush that ended at [brushAt] (null when the
         * watch no longer knows). Answers are applied by session id (state table rows W1, N11, N13):
         * the same brush with a higher `seq` replaces it; another brush replaces it only when it is
         * known to be newer; an older brush's answer replayed later changes nothing.
         */
        fun apply(current: LastResult?, ack: WatchBrushAck, brushAt: Double?): LastResult {
            if (current == null) return LastResult(ack, brushAt)
            if (current.ack.sessionId == ack.sessionId) {
                return if (ack.seq > current.ack.seq) LastResult(ack, brushAt ?: current.brushAt) else current
            }
            if (brushAt == null) return current
            val shownAt = current.brushAt ?: return LastResult(ack, brushAt)
            return if (brushAt > shownAt) LastResult(ack, brushAt) else current
        }
    }
}

/**
 * What the session files hold, as plain maps and lists (JSON is written and read by
 * [FileSessionStore]). The checkpoint uses the keys of Swift's `WatchRitual` Codable form, which
 * the fixture's engine states use too; the outbox holds wire records (§3.3); settings use their
 * wire form.
 */
object WatchStoreCodec {
    fun ritualToMap(r: WatchRitual): Map<String, Any?> = linkedMapOf(
        "sessionId" to r.sessionId,
        "startedAt" to r.startedAt,
        "stage" to r.stage.raw,
        "stageElapsed" to r.stageElapsed,
        "brushedSec" to r.brushedSec,
        "fullBrush" to r.fullBrush,
        "floss" to r.flossOutcome.raw,
        "rinse" to r.rinseOutcome.raw,
        "includeRinse" to r.includeRinse,
        "rinseSec" to r.rinseSec,
        "paused" to r.paused,
        "completedAt" to r.completedAt,
        "waitingSince" to r.waitingSince,
        "stageEndedAt" to r.stageEndedAt,
        "brushingEndedAt" to r.brushingEndedAt,
        "pausedAt" to r.pausedAt,
    )

    private fun Any?.finite(): Double? = (this as? Number)?.toDouble()?.takeIf { it.isFinite() }

    /** A time that may be absent; null inside means "absent", a bad value fails the whole ritual. */
    private class Bad : Exception()

    private fun optional(m: Map<String, Any?>, key: String): Double? {
        val v = m[key] ?: return null
        return v.finite() ?: throw Bad()
    }

    fun ritualFromMap(m: Map<String, Any?>): WatchRitual? = try {
        WatchRitual(
            sessionId = (m["sessionId"] as? String)?.takeIf { it.isNotEmpty() } ?: throw Bad(),
            startedAt = m["startedAt"].finite() ?: throw Bad(),
            stage = WatchRitualStage.fromRaw(m["stage"] as? String) ?: throw Bad(),
            stageElapsed = m["stageElapsed"].finite() ?: throw Bad(),
            brushedSec = m["brushedSec"].finite() ?: throw Bad(),
            fullBrush = m["fullBrush"] as? Boolean ?: throw Bad(),
            flossOutcome = WatchStageOutcome.fromRaw(m["floss"] as? String) ?: throw Bad(),
            rinseOutcome = WatchStageOutcome.fromRaw(m["rinse"] as? String) ?: throw Bad(),
            includeRinse = m["includeRinse"] as? Boolean ?: throw Bad(),
            rinseSec = m["rinseSec"].finite() ?: throw Bad(),
            paused = m["paused"] as? Boolean ?: throw Bad(),
            completedAt = optional(m, "completedAt"),
            waitingSince = optional(m, "waitingSince"),
            stageEndedAt = optional(m, "stageEndedAt"),
            brushingEndedAt = optional(m, "brushingEndedAt"),
            pausedAt = optional(m, "pausedAt"),
        )
    } catch (_: Bad) {
        null
    }

    /** The checkpoint and when it was written, together in one file so they never disagree. */
    fun checkpointToMap(r: WatchRitual, savedAt: Double): Map<String, Any?> = linkedMapOf(
        "v" to 1,
        "savedAt" to savedAt,
        "ritual" to ritualToMap(r),
    )

    fun checkpointFromMap(m: Map<String, Any?>): Pair<WatchRitual, Double>? {
        val savedAt = m["savedAt"].finite() ?: return null
        @Suppress("UNCHECKED_CAST")
        val ritual = (m["ritual"] as? Map<String, Any?>)?.let { ritualFromMap(it) } ?: return null
        return ritual to savedAt
    }

    fun outboxToList(outbox: List<WatchBrushRecord>): List<Map<String, Any?>> = outbox.map { it.toMap() }

    /** The outbox, each brush once (the first copy kept); a damaged entry costs only itself. */
    fun outboxFromList(v: Any?): List<WatchBrushRecord>? {
        val list = v as? List<*> ?: return null
        val seen = HashSet<String>()
        val out = ArrayList<WatchBrushRecord>()
        for (item in list) {
            @Suppress("UNCHECKED_CAST")
            val record = (item as? Map<String, Any?>)?.let { WatchBrushRecord.fromMap(it) } ?: continue
            if (seen.add(record.sessionId)) out += record
        }
        return out
    }

    fun lastResultToMap(r: LastResult): Map<String, Any?> = linkedMapOf(
        "v" to 1,
        "ack" to r.ack.toMap(),
        "brushAt" to r.brushAt,
    )

    fun lastResultFromMap(m: Map<String, Any?>): LastResult? {
        @Suppress("UNCHECKED_CAST")
        val ack = (m["ack"] as? Map<String, Any?>)?.let { WatchBrushAck.fromMap(it) } ?: return null
        return LastResult(ack, m["brushAt"].finite())
    }
}
