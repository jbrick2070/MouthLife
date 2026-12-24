package org.mouthlife.plaque.wear.link

import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.runtime.PhoneLinkPort

/** One Data Item as the watch reads it: its path, whether another node (the phone) put it, its map. */
data class LinkItem(val path: String, val fromOtherNode: Boolean, val data: Map<String, Any?>)

/** The three phone cases of docs/wearos-plan.md §3.1. */
enum class PhoneReach {
    /** A reachable phone advertises `mouthlife_phone`. */
    APP,

    /** A phone is in reach without MouthLife (or with a build too old to answer). */
    NO_APP,

    /** No phone in reach, or the watch cannot tell. */
    UNKNOWN,
}

/**
 * The Wearable Data Layer as the watch uses it (§3.3), behind a small interface so the desk tests
 * drive the link with a fake. Each call answers once, on the main thread.
 */
interface WatchDataLayer {
    /** Every `/mouthlife/` item, from this watch and from other nodes; null when they cannot be read. */
    fun items(done: (List<LinkItem>?) -> Unit)

    /** Puts (creates or replaces) this watch's item at [path], urgently. */
    fun put(path: String, data: Map<String, Any>, done: (Boolean) -> Unit)

    /** Deletes this watch's own item at [path] (never another node's). */
    fun deleteOwn(path: String, done: (Boolean) -> Unit)

    /** Which of the three phone cases holds now. */
    fun reach(done: (PhoneReach) -> Unit)
}

/** What the link feeds: the watch runtime. */
interface LinkTarget {
    /** The outbox as the session holds it now (the source of truth, §3.3). */
    val outbox: List<WatchBrushRecord>

    /** A damaged snapshot cannot retire a brush whose Data Item may be its only copy. */
    fun keepUnanswered(id: String, completedAt: Double?): Boolean

    /** Every own brush in a successful read is accounted for. */
    fun outboxVerified()

    fun received(ack: WatchBrushAck)

    fun received(settings: WatchPhoneSettings)

    fun reach(reach: PhoneReach)
}

/**
 * The watch's end of the transport (docs/wearos-plan.md §3.3; W5). A Data Item is state, so every
 * [reconcile] reads them all: the phone's answers are applied by session id (the runtime saves the
 * last result, then the session retires the outbox record), then this watch's brush items with no
 * outbox record are deleted only when verified (N17), then missing items are put. A failed read, put or
 * delete changes nothing and is tried again at the next reconcile; nothing loops, because a reconcile
 * asked for while one runs only runs once more after it.
 *
 * Reconcile runs at the runtime's start, on a return to the front and at every outbox flush (the
 * session's `FlushOutbox`), and on each Data Layer or capability change while the runtime lives
 * ([changed]). Main thread only.
 */
class DataLayerPhoneLink(
    private val layer: WatchDataLayer,
    /** The debug diary (a release build's diary writes nothing): what the link read and wrote. */
    private val note: (String) -> Unit = {},
) : PhoneLinkPort {
    private var target: LinkTarget? = null
    private var running = false
    private var again = false
    /** True while the runtime is told of a new phone case: the flush it asks for is this very pass. */
    private var reporting = false
    private var lastReach: PhoneReach? = null
    /** The highest `seq` handed to the runtime per session id (an unchanged ack is not handed again). */
    private val delivered = HashMap<String, Long>()
    private var deliveredSettingsRev: Double? = null

    fun attach(target: LinkTarget) {
        this.target = target
    }

    /** A Data Layer item or the phone's capability changed. */
    fun changed() = reconcile()

    /** The session asks for its outbox to go (a finished brush, a return to the front, a phone change). */
    override fun flush(outbox: List<WatchBrushRecord>) = reconcile()

    fun reconcile() {
        if (target == null || reporting) return
        if (running) {
            again = true
            return
        }
        running = true
        again = false
        pass { finished() }
    }

    private fun finished() {
        if (again) {
            again = false
            pass { finished() }
        } else {
            running = false
        }
    }

    private fun pass(done: () -> Unit) {
        val target = target ?: return done()
        layer.reach { reach ->
            if (reach != lastReach) {
                lastReach = reach
                note("link: phone ${reach.name.lowercase()}")
                reporting = true
                try {
                    target.reach(reach)
                } finally {
                    reporting = false
                }
            }
            layer.items { items ->
                if (items == null) {
                    note("link: items not read")
                    return@items done()
                }
                fromPhone(target, items)
                writes(target, items, done)
            }
        }
    }

    /** The phone's settings, then its answers: only another node's items, each under its own path. */
    private fun fromPhone(target: LinkTarget, items: List<LinkItem>) {
        for (item in items) {
            if (!item.fromOtherNode || item.path != SETTINGS_PATH) continue
            val settings = WatchPhoneSettings.fromMap(item.data) ?: continue
            if (settings.revision == deliveredSettingsRev) continue
            deliveredSettingsRev = settings.revision
            note("link: settings rev ${settings.revision.toLong()} lang ${settings.language?.code ?: "none"} from the phone")
            target.received(settings)
        }
        for (item in items) {
            if (!item.fromOtherNode || !item.path.startsWith(ACK_PREFIX)) continue
            val ack = WatchBrushAck.fromMap(item.data) ?: continue
            if (ack.sessionId != item.path.removePrefix(ACK_PREFIX)) continue
            if (ack.seq <= (delivered[ack.sessionId] ?: 0L)) continue
            delivered[ack.sessionId] = ack.seq
            note("link: answer ${ack.sessionId} seq ${ack.seq} ions ${ack.ionsAwarded}")
            target.received(ack)
        }
    }

    /** Deletes for own brush items without a record (N17), then puts for records without an item. */
    private fun writes(target: LinkTarget, items: List<LinkItem>, done: () -> Unit) {
        val outbox = target.outbox
        val ids = outbox.map { it.sessionId }.toSet()
        val own = items.filter { !it.fromOtherNode && it.path.startsWith(BRUSH_PREFIX) }.associateBy { it.path }
        val ops = mutableListOf<(() -> Unit) -> Unit>()
        var verified = true
        for ((path, item) in own) {
            val id = path.removePrefix(BRUSH_PREFIX)
            if (id in ids) continue
            val completedAt = WatchBrushRecord.fromMap(item.data)?.takeIf { it.sessionId == id }?.completedAt
            if (id !in delivered && target.keepUnanswered(id, completedAt)) {
                verified = false
                continue
            }
            ops += { next ->
                layer.deleteOwn(path) { ok ->
                    note("link: brush item $id " + if (ok) "deleted" else "not deleted")
                    next()
                }
            }
        }
        if (verified) target.outboxVerified()
        for (record in outbox) {
            val path = BRUSH_PREFIX + record.sessionId
            if (path !in own) {
                ops += { next ->
                    layer.put(path, record.toMap()) { ok ->
                        note("link: brush item ${record.sessionId} " + if (ok) "put" else "not put")
                        next()
                    }
                }
            }
        }
        fun step(i: Int) {
            if (i == ops.size) return done()
            ops[i] { step(i + 1) }
        }
        step(0)
    }

    companion object {
        const val BRUSH_PREFIX = "/mouthlife/brush/"
        const val ACK_PREFIX = "/mouthlife/ack/"
        const val SETTINGS_PATH = "/mouthlife/settings"
        const val PREFIX = "/mouthlife/"
        const val PHONE_CAPABILITY = "mouthlife_phone"
    }
}
