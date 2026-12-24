package org.mouthlife.plaque.wear.runtime

import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import org.json.JSONTokener
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.ExecutorService

/** The three steps that make a replaced file survive a crash or a power cut (§8). */
interface Durability {
    /** Flushes a written file to the disk (fsync). */
    fun syncFile(out: FileOutputStream)

    /** Puts [from] in place of [to] in one step (rename(2), atomic within one directory). */
    fun rename(from: File, to: File)

    /** Flushes the directory, so the rename itself is on the disk. */
    fun syncDirectory(dir: File)
}

/**
 * The watch's own calls, as the phone's journal makes them (docs/wearos-plan.md W0a record):
 * `FileDescriptor.sync`, `Os.rename`, and `Os.open` + `Os.fsync` on the app-private directory.
 */
object OsDurability : Durability {
    override fun syncFile(out: FileOutputStream) = out.fd.sync()

    override fun rename(from: File, to: File) = errno { Os.rename(from.path, to.path) }

    override fun syncDirectory(dir: File) = errno {
        val fd = Os.open(dir.path, OsConstants.O_RDONLY, 0)
        try {
            Os.fsync(fd)
        } finally {
            Os.close(fd)
        }
    }

    private inline fun errno(block: () -> Unit) {
        try {
            block()
        } catch (e: ErrnoException) {
            throw IOException(e)
        }
    }
}

/**
 * The session files (docs/wearos-plan.md §3.2): one small JSON file each for the checkpoint, the
 * outbox, the settings and the last result shown, in the app's private directory [dir]. Every
 * write goes to a temporary file, is synced, renamed into place, and the directory synced, on the
 * one [writer] thread, in the order the calls were made. What is written is taken when the call is
 * made, so a later change cannot reach an earlier write.
 *
 * Unreadable files are set aside as `<name>.unreadable`, except a staged outbox. Its presence
 * warns that the ordinary snapshot is stale until another snapshot has been safely staged.
 */
class FileSessionStore(
    private val dir: File,
    private val durability: Durability,
    private val writer: ExecutorService,
    private val onError: (String) -> Unit = {},
) : SessionStore {
    companion object {
        /** The folder, under the app's no-backup files, that holds the session files. */
        const val DIR_NAME = "watch-session"
        const val CHECKPOINT = "checkpoint.json"
        const val OUTBOX = "outbox.json"
        const val SETTINGS = "settings.json"
        const val LAST_RESULT = "last-result.json"
        private const val STAGED_OUTBOX = "outbox.pending.json"
        private val ALL = listOf(CHECKPOINT, OUTBOX, STAGED_OUTBOX, SETTINGS, LAST_RESULT)

        /**
         * The phone's settings as last saved in [dir], read without the store: for the Tile and the
         * complication (W4b), which may run while the app's runtime does not. Only reads: a file that
         * cannot be read is null here and left for the app's own [load] to set aside. A write in
         * progress cannot be half-read, because every write is renamed into place whole.
         */
        fun readSettings(dir: File): WatchPhoneSettings? {
            val file = File(dir, SETTINGS)
            if (!file.isFile) return null
            return try {
                @Suppress("UNCHECKED_CAST")
                (JsonText.decode(file.readText()) as? Map<String, Any?>)?.let(WatchPhoneSettings::fromMap)
            } catch (e: IOException) {
                null
            } catch (e: JSONException) {
                null
            } catch (e: RuntimeException) {
                // e.g. storage not yet unlocked after a restart: no settings to read yet
                null
            }
        }
    }

    // Owned by the writer. If storage rejected an outbox change, retry staging it before another
    // brush can overwrite or clear the only checkpoint on disk.
    private var unstagedOutbox: ByteArray? = null

    /** Waits until every write asked for so far is on disk. */
    fun drain() {
        writer.submit {}.get()
    }

    override fun load(): StoredSession {
        drain()
        for (name in ALL) File(dir, "$name.tmp").delete()
        @Suppress("UNCHECKED_CAST")
        val checkpoint = read(CHECKPOINT) { (it as? Map<String, Any?>)?.let(WatchStoreCodec::checkpointFromMap) }
        // This file has already been synced. If present, its whole snapshot is newer than the
        // ordinary outbox, including when it is empty because the last brush was acknowledged.
        val staged = File(dir, STAGED_OUTBOX).exists()
        val pending = read(STAGED_OUTBOX, quarantine = false, WatchStoreCodec::decodeOutbox)
        val outbox = pending ?: read(OUTBOX, decode = WatchStoreCodec::decodeOutbox)
        val state = when {
            outbox == null -> if (staged || File(dir, OUTBOX).exists() || File(dir, "$OUTBOX.unreadable").exists()) {
                OutboxState.UNREADABLE
            } else OutboxState.MISSING
            !outbox.complete || (staged && pending == null) -> OutboxState.PARTIAL
            else -> OutboxState.COMPLETE
        }
        @Suppress("UNCHECKED_CAST")
        val settings = read(SETTINGS) { (it as? Map<String, Any?>)?.let(WatchPhoneSettings::fromMap) }
        @Suppress("UNCHECKED_CAST")
        val last = read(LAST_RESULT) { (it as? Map<String, Any?>)?.let(WatchStoreCodec::lastResultFromMap) }
        return StoredSession(settings, outbox?.records, checkpoint?.first, checkpoint?.second, last, state)
    }

    override fun saveCheckpoint(ritual: WatchRitual, savedAt: Double) {
        val bytes = encode(WatchStoreCodec.checkpointToMap(ritual, savedAt))
        enqueue("write $CHECKPOINT") {
            stageWaitingOutbox()
            replaceFile(CHECKPOINT, bytes)
        }
    }

    override fun clearCheckpoint() = enqueue("delete $CHECKPOINT") {
        stageWaitingOutbox()
        removeFile(CHECKPOINT)
    }

    override fun saveOutbox(outbox: List<WatchBrushRecord>, clearCheckpoint: Boolean, complete: Boolean) {
        val bytes = encode(WatchStoreCodec.encodeOutbox(outbox, complete))
        enqueue("write $OUTBOX") {
            unstagedOutbox = bytes
            stageWaitingOutbox()
            durability.rename(File(dir, STAGED_OUTBOX), File(dir, OUTBOX))
            durability.syncDirectory(dir)
            if (clearCheckpoint) removeFile(CHECKPOINT)
        }
    }

    override fun saveSettings(settings: WatchPhoneSettings) = write(SETTINGS, settings.toMap())

    override fun saveLastResult(result: LastResult) = write(LAST_RESULT, WatchStoreCodec.lastResultToMap(result))

    // ---- Files

    private fun <T> read(name: String, quarantine: Boolean = true, decode: (Any?) -> T?): T? {
        val file = File(dir, name)
        if (!file.isFile) return null
        val value = try {
            decode(JsonText.decode(file.readText()))
        } catch (e: IOException) {
            onError("read $name: $e")
            null
        } catch (e: JSONException) {
            null
        }
        if (value == null && quarantine) setAside(file)
        return value
    }

    private fun setAside(file: File) {
        try {
            durability.rename(file, File(dir, file.name + ".unreadable"))
            durability.syncDirectory(dir)
        } catch (e: IOException) {
            onError("set aside ${file.name}: $e")
        }
    }

    private fun encode(value: Any?): ByteArray = JsonText.encode(value).toByteArray(Charsets.UTF_8)

    private fun write(name: String, value: Any?) {
        val bytes = encode(value)
        enqueue("write $name") { replaceFile(name, bytes) }
    }

    private fun enqueue(operation: String, action: () -> Unit) {
        writer.execute {
            try {
                action()
            } catch (e: IOException) {
                onError("$operation: $e")
            }
        }
    }

    private fun stageWaitingOutbox() {
        val bytes = unstagedOutbox ?: return
        replaceFile(STAGED_OUTBOX, bytes)
        unstagedOutbox = null
    }

    private fun replaceFile(name: String, bytes: ByteArray) {
        if (!dir.isDirectory && !dir.mkdirs()) throw IOException("cannot make $dir")
        val tmp = File(dir, "$name.tmp")
        FileOutputStream(tmp).use { out ->
            out.write(bytes)
            out.flush()
            durability.syncFile(out)
        }
        durability.rename(tmp, File(dir, name))
        durability.syncDirectory(dir)
    }

    private fun removeFile(name: String) {
        val file = File(dir, name)
        if (file.exists() && !file.delete()) throw IOException("cannot delete $name")
        if (dir.isDirectory) durability.syncDirectory(dir)
    }
}

/** JSON text for the session files: maps, lists, strings, booleans, numbers and null. */
internal object JsonText {
    fun encode(value: Any?): String = when (val j = toJson(value)) {
        is JSONObject -> j.toString()
        is JSONArray -> j.toString()
        else -> throw IllegalArgumentException("a session file holds an object or a list")
    }

    private fun toJson(v: Any?): Any = when (v) {
        null -> JSONObject.NULL
        is Map<*, *> -> JSONObject().also { o -> for ((k, x) in v) o.put(k as String, toJson(x)) }
        is List<*> -> JSONArray().also { a -> for (x in v) a.put(toJson(x)) }
        is String, is Boolean, is Int, is Long -> v
        is Double -> {
            require(v.isFinite()) { "not a finite number" }
            v
        }
        is Number -> v.toDouble()
        else -> throw IllegalArgumentException("cannot write ${v::class}")
    }

    /** The whole text as one value; anything after it, or a cut-off file, is an error. */
    fun decode(text: String): Any? {
        val tokener = JSONTokener(text)
        val value = tokener.nextValue()
        if (tokener.more() && tokener.nextClean() != 0.toChar()) throw JSONException("text after the value")
        if (value !is JSONObject && value !is JSONArray) throw JSONException("not an object or a list")
        return plain(value)
    }

    private fun plain(v: Any?): Any? = when (v) {
        null, JSONObject.NULL -> null
        is JSONObject -> {
            val m = LinkedHashMap<String, Any?>()
            for (k in v.keys()) m[k] = plain(v.get(k))
            m
        }
        is JSONArray -> List(v.length()) { plain(v.get(it)) }
        else -> v
    }
}
