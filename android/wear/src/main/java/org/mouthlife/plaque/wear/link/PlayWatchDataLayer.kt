package org.mouthlife.plaque.wear.link

import android.content.Context
import android.net.Uri
import com.google.android.gms.tasks.Task
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataItem
import com.google.android.gms.wearable.DataMap
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable

/**
 * The Wearable Data Layer itself (play-services-wearable), behind [WatchDataLayer]. Each call
 * answers on the main thread (a Task's listener); a failure answers null, false or UNKNOWN, and the
 * link tries again at its next reconcile. [listen] tells the link of every change to a `/mouthlife/`
 * item and to the phone's capability while the process lives (the runtime lives as long, §3.2).
 */
class PlayWatchDataLayer(context: Context) : WatchDataLayer {
    private val app = context.applicationContext
    private val data get() = Wearable.getDataClient(app)
    private var localNode: String? = null

    private fun <T> Task<T>.answer(done: (T?) -> Unit) {
        addOnCompleteListener { task -> done(if (task.isSuccessful) task.result else null) }
    }

    private fun withLocalNode(done: (String?) -> Unit) {
        localNode?.let { return done(it) }
        Wearable.getNodeClient(app).localNode.answer { node ->
            localNode = node?.id
            done(node?.id)
        }
    }

    override fun items(done: (List<LinkItem>?) -> Unit) {
        withLocalNode { self ->
            if (self == null) return@withLocalNode done(null)
            val uri = Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME).path(DataLayerPhoneLink.PREFIX).build()
            data.getDataItems(uri, DataClient.FILTER_PREFIX).answer { buffer ->
                if (buffer == null) return@answer done(null)
                val out = try {
                    buffer.mapNotNull { item(it, self) }
                } finally {
                    buffer.release()
                }
                done(out)
            }
        }
    }

    override fun put(path: String, data: Map<String, Any>, done: (Boolean) -> Unit) {
        val request = PutDataMapRequest.create(path)
        fill(request.dataMap, data)
        this.data.putDataItem(request.asPutDataRequest().setUrgent()).answer { done(it != null) }
    }

    override fun deleteOwn(path: String, done: (Boolean) -> Unit) {
        withLocalNode { self ->
            if (self == null) return@withLocalNode done(false)
            val uri = Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME).authority(self).path(path).build()
            data.deleteDataItems(uri, DataClient.FILTER_LITERAL).answer { done(it != null) }
        }
    }

    override fun reach(done: (PhoneReach) -> Unit) {
        Wearable.getCapabilityClient(app)
            .getCapability(DataLayerPhoneLink.PHONE_CAPABILITY, CapabilityClient.FILTER_REACHABLE)
            .answer { info ->
                when {
                    info == null -> done(PhoneReach.UNKNOWN)
                    info.nodes.isNotEmpty() -> done(PhoneReach.APP)
                    else -> Wearable.getNodeClient(app).connectedNodes.answer { nodes ->
                        done(if (nodes.isNullOrEmpty()) PhoneReach.UNKNOWN else PhoneReach.NO_APP)
                    }
                }
            }
    }

    /** Tells [changed] of every `/mouthlife/` item change and every change of the phone's capability. */
    fun listen(changed: () -> Unit) {
        data.addListener { events ->
            // the buffer is released by Play services after this callback
            if (events.any { it.dataItem.uri.path?.startsWith(DataLayerPhoneLink.PREFIX) == true }) changed()
        }
        Wearable.getCapabilityClient(app).addListener({ changed() }, DataLayerPhoneLink.PHONE_CAPABILITY)
    }

    private fun item(item: DataItem, self: String): LinkItem? {
        val path = item.uri.path ?: return null
        val map = try {
            DataMapItem.fromDataItem(item).dataMap
        } catch (_: RuntimeException) {
            return null
        }
        return LinkItem(path, fromOtherNode = item.uri.host != self, data = plain(map))
    }

    private fun plain(map: DataMap): Map<String, Any?> {
        val out = LinkedHashMap<String, Any?>()
        for (key in map.keySet()) {
            when (val v = map.get<Any?>(key)) {
                is String, is Boolean, is Number -> out[key] = v
            }
        }
        return out
    }

    private fun fill(map: DataMap, data: Map<String, Any>) {
        for ((k, v) in data) {
            when (v) {
                is String -> map.putString(k, v)
                is Boolean -> map.putBoolean(k, v)
                is Int -> map.putInt(k, v)
                is Long -> map.putLong(k, v)
                is Number -> map.putDouble(k, v.toDouble())
            }
        }
    }
}
