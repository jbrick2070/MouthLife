package org.mouthlife.plaque.wear.ritual

import java.text.BreakIterator
import java.util.Locale
import java.util.UUID
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

// The wire contract (docs/wearos-plan.md §3.3), twins of Swift `WatchBrushRecord`,
// `WatchBrushAck` and `WatchPhoneSettings` and their dictionaries. A map holds what a Data Item
// holds: String, Boolean, and numbers (Int, Long, Float or Double). Times are seconds since 1970 as
// doubles. Decoding follows Swift's `init?(dictionary:)` exactly for these types; one difference:
// Swift's NSNumber also lets a Boolean pass as a number (and 0/1 as a Boolean), Kotlin does not.

// a Kotlin/Java Boolean is never a Number, so a plain cast already keeps Booleans out
private fun Any?.asNumber(): Number? = this as? Number

/** An integer, as Swift's `as? Int` reads an NSNumber: a whole number only. */
private fun Any?.asWholeInt(): Int? {
    val n = asNumber() ?: return null
    return when (n) {
        is Int -> n
        is Long -> if (n in Int.MIN_VALUE..Int.MAX_VALUE) n.toInt() else null
        else -> {
            val d = n.toDouble()
            if (d.isFinite() && d == floor(d) && d >= Int.MIN_VALUE && d <= Int.MAX_VALUE) d.toInt() else null
        }
    }
}

/** User-perceived characters, as Swift's `String.count`. */
internal fun characterCount(s: String): Int {
    val it = BreakIterator.getCharacterInstance()
    it.setText(s)
    var n = 0
    while (it.next() != BreakIterator.DONE) n++
    return n
}

/**
 * Session ids in Apple's form. The Apple Watch names each ritual with `UUID().uuidString`:
 * upper-case hex, 8-4-4-4-12. The phone keys payments, answers and Data Item paths by this exact
 * string, and string comparison is case-sensitive. So a Wear OS id must be written the same way
 * (`java.util.UUID.toString()` is lower-case): otherwise one brush could have two spellings. The
 * decoder still takes any id of 1 to 64 characters, as Swift's does; only new ids are made here.
 */
object WatchSessionId {
    private val APPLE_FORM = Regex("[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}")

    /** A new id for a ritual, as Swift's `UUID().uuidString` writes it. */
    fun new(): String = of(UUID.randomUUID())

    /** [uuid] as Swift's `uuidString` writes it (Locale.ROOT: the same in every watch language). */
    fun of(uuid: UUID): String = uuid.toString().uppercase(Locale.ROOT)

    /** Whether [id] is written as Swift's `UUID().uuidString` writes one. */
    fun isAppleForm(id: String): Boolean = APPLE_FORM.matches(id)
}

/** What the watch sends the phone when a ritual finishes: facts only, no reward. */
data class WatchBrushRecord(
    val sessionId: String,
    val brushedSec: Double,
    val floss: WatchStageOutcome,
    val rinse: WatchStageOutcome,
    val rinseOffered: Boolean,
    val completedAt: Double,
    /** When the brushing itself ended; null from an older watch (the phone then uses [completedAt]). */
    val brushingEndedAt: Double? = null,
    val version: Int = WatchTimings.RECORD_VERSION,
) {
    data class RewardInputs(val withFloss: Boolean, val withRinse: Boolean, val fullBrush: Boolean, val rinseStepOff: Boolean)

    /** The same inputs a phone brush gives HabitBank. */
    val rewardInputs: RewardInputs
        get() = RewardInputs(
            withFloss = floss.earnsBonus,
            withRinse = rinseOffered && rinse.earnsBonus,
            fullBrush = brushedSec >= WatchTimings.BRUSH_SEC - WatchTimings.FULL_BRUSH_GRACE_SEC,
            rinseStepOff = !rinseOffered,
        )

    fun toMap(): Map<String, Any> {
        val d = linkedMapOf<String, Any>(
            "kind" to "brush", "v" to version, "id" to sessionId, "brushed" to brushedSec,
            "floss" to floss.raw, "rinse" to rinse.raw, "rinseOffered" to rinseOffered, "at" to completedAt,
        )
        brushingEndedAt?.let { d["brushAt"] = it }
        return d
    }

    companion object {
        fun fromMap(d: Map<String, Any?>): WatchBrushRecord? {
            if (d["kind"] != "brush") return null
            val v = d["v"].asWholeInt() ?: return null
            if (v < 1) return null
            val id = d["id"] as? String ?: return null
            if (id.isEmpty() || characterCount(id) > WatchTimings.RECORD_ID_MAX_LENGTH) return null
            val brushed = d["brushed"].asNumber()?.toDouble() ?: return null
            if (!brushed.isFinite()) return null
            val floss = WatchStageOutcome.fromRaw(d["floss"] as? String) ?: return null
            val rinse = WatchStageOutcome.fromRaw(d["rinse"] as? String) ?: return null
            val offered = d["rinseOffered"] as? Boolean ?: return null
            val at = d["at"].asNumber()?.toDouble() ?: return null
            if (!at.isFinite()) return null
            // a time after the ritual ended, or not a number, is ignored
            val brushAt = d["brushAt"].asNumber()?.toDouble()?.takeIf { it.isFinite() && it <= at }
            return WatchBrushRecord(
                sessionId = id,
                brushedSec = min(max(0.0, brushed), WatchTimings.BRUSH_SEC),
                floss = floss,
                rinse = rinse,
                rinseOffered = offered,
                completedAt = at,
                brushingEndedAt = brushAt,
                version = v,
            )
        }
    }
}

/**
 * The phone's answer to a record: what it earned. [seq] is the Wear OS addition (§3.3): 1, then
 * higher for a corrected answer; an Apple answer has none and reads as 1.
 */
data class WatchBrushAck(
    val sessionId: String,
    val ionsAwarded: Int,
    val stampAwarded: Boolean,
    val fullReward: Boolean,
    val seq: Long = 1,
) {
    /** The Apple dictionary; [seq] is added only when it is above 1. */
    fun toMap(): Map<String, Any> {
        val d = linkedMapOf<String, Any>("kind" to "ack", "id" to sessionId, "ions" to ionsAwarded, "stamp" to stampAwarded, "full" to fullReward)
        if (seq > 1) d["seq"] = seq
        return d
    }

    companion object {
        fun fromMap(d: Map<String, Any?>): WatchBrushAck? {
            if (d["kind"] != "ack") return null
            val id = d["id"] as? String ?: return null
            val ions = d["ions"].asNumber()?.toDouble()?.let { if (it.isFinite()) it.toInt() else null } ?: return null
            val seq = d["seq"].asWholeInt()?.toLong()?.takeIf { it >= 1 } ?: 1L
            return WatchBrushAck(id, ions, d["stamp"] as? Boolean ?: false, d["full"] as? Boolean ?: false, seq)
        }
    }
}

/** What the phone tells the watch: its rinse setting, the coach language, the voice switch. */
data class WatchPhoneSettings(
    val includeRinse: Boolean = true,
    val rinseSec: Double = WatchTimings.RINSE_SEC_DEFAULT,
    val language: CoachLanguage? = null,
    val revision: Double = 0.0,
    /** The phone's voice-coach switch (null from a phone made before it existed: on). */
    val voiceCoach: Boolean? = null,
) {
    fun toMap(): Map<String, Any> {
        val d = linkedMapOf<String, Any>("kind" to "settings", "rinse" to includeRinse, "rinseSec" to rinseSec, "rev" to revision)
        language?.let { d["lang"] = it.code }
        voiceCoach?.let { d["voice"] = it }
        return d
    }

    companion object {
        /** Always above the last revision sent, and from the clock (Swift `nextRevision(after:now:)`). */
        fun nextRevision(after: Double, now: Double): Double {
            val lastSent = if (after.isFinite()) after else 0.0
            return max(lastSent + 1, floor(now))
        }

        fun fromMap(d: Map<String, Any?>): WatchPhoneSettings? {
            if (d["kind"] != "settings") return null
            val rinse = d["rinse"] as? Boolean ?: return null
            return WatchPhoneSettings(
                includeRinse = rinse,
                rinseSec = d["rinseSec"].asNumber()?.toDouble() ?: WatchTimings.RINSE_SEC_DEFAULT,
                language = CoachLanguage.fromCode(d["lang"] as? String),
                revision = d["rev"].asNumber()?.toDouble() ?: 0.0,
                voiceCoach = d["voice"] as? Boolean,
            )
        }
    }
}
