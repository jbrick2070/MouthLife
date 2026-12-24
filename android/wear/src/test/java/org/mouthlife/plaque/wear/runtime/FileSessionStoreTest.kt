package org.mouthlife.plaque.wear.runtime

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mouthlife.plaque.wear.link.DataLayerPhoneLink
import org.mouthlife.plaque.wear.link.PhoneLinkTest
import org.mouthlife.plaque.wear.link.PhoneReach
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchSessionId
import org.mouthlife.plaque.wear.ui.FaceAction
import org.robolectric.RobolectricTestRunner
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * The session files on disk (docs/wearos-plan.md §3.2 and §8): one small JSON file each, written
 * to a temporary file, synced, renamed, then the directory synced, all on one writer thread.
 * Corrupt, truncated, duplicate and two-writer cases (§6.1). Robolectric only for `org.json`.
 */
@RunWith(RobolectricTestRunner::class)
class FileSessionStoreTest {
    /** The same steps as the watch's `OsDurability`, through java.nio on the desk, each recorded. */
    private class RecordingDurability(private val dir: File) : Durability {
        val ops = mutableListOf<String>()
        val renamedContent = mutableListOf<String>()
        var failRenameTo: String? = null

        override fun syncFile(out: FileOutputStream) {
            out.fd.sync()
            ops += "syncFile"
        }

        override fun rename(from: File, to: File) {
            if (to.name == failRenameTo) throw IOException("cannot replace ${to.name}")
            renamedContent += from.readText()
            Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            ops += "rename ${from.name} ${to.name}"
        }

        override fun syncDirectory(dir: File) {
            assertEquals(this.dir, dir)
            FileChannel.open(dir.toPath(), StandardOpenOption.READ).use { it.force(true) }
            ops += "syncDir"
        }
    }

    private val dir: File = Files.createTempDirectory("mouthlife-w4a-store").toFile()
    private val durability = RecordingDurability(File(dir, "session"))
    private val writer = Executors.newSingleThreadExecutor()

    private fun store() = FileSessionStore(File(dir, "session"), durability, writer)

    @After
    fun cleanUp() {
        writer.shutdownNow()
        dir.deleteRecursively()
    }

    private fun record(sec: Double): WatchBrushRecord {
        val r = WatchRitual.create(WatchSessionId.new(), 1_800_000_000.0, includeRinse = false)
        r.advance(sec, 1_800_000_000.0 + sec)
        r.end(1_800_000_000.0 + sec)
        return r.record!!
    }

    @Test
    fun aMissingStoreIsEmpty() {
        val s = store().load()
        assertEquals(StoredSession(), s)
    }

    @Test
    fun everyFileComesBackAfterARestart() {
        val a = store()
        val ritual = WatchRitual.create(WatchSessionId.new(), 1_800_000_000.0, includeRinse = true, rinseSec = 45.0)
        ritual.advance(37.5, 1_800_000_037.5)
        ritual.setPaused(true, 1_800_000_040.0)
        val outbox = listOf(record(30.0), record(120.0))
        val settings = WatchPhoneSettings(includeRinse = true, rinseSec = 45.0, language = CoachLanguage.ZH_HK, revision = 7.0, voiceCoach = false)
        val last = LastResult(WatchBrushAck(outbox[0].sessionId, 3, stampAwarded = true, fullReward = false, seq = 2), outbox[0].completedAt)
        a.saveCheckpoint(ritual, 1_800_000_041.0)
        a.saveOutbox(outbox)
        a.saveSettings(settings)
        a.saveLastResult(last)
        a.drain()

        val back = store().load()
        assertEquals(ritual, back.checkpoint)
        assertEquals(1_800_000_041.0, back.savedAt!!, 0.0)
        assertEquals(outbox, back.outbox)
        assertEquals(settings, back.settings)
        assertEquals(last, back.lastResult)
    }

    @Test
    fun eachWriteIsSyncedRenamedThenTheDirectorySynced() {
        val s = store()
        s.saveOutbox(listOf(record(30.0)))
        s.drain()
        assertEquals(listOf("syncFile", "rename outbox.pending.json.tmp outbox.pending.json", "syncDir", "rename outbox.pending.json outbox.json", "syncDir"), durability.ops)
        assertEquals(durability.renamedContent.first(), durability.renamedContent.last())
        assertTrue(durability.renamedContent.last().trim().endsWith("]"))
        assertFalse(File(dir, "session/outbox.pending.json").exists())

        durability.ops.clear()
        s.saveCheckpoint(WatchRitual.create(WatchSessionId.new(), 1.0, includeRinse = false), 2.0)
        s.clearCheckpoint()
        s.drain()
        assertEquals(
            listOf("syncFile", "rename checkpoint.json.tmp checkpoint.json", "syncDir", "syncDir"),
            durability.ops,
        )
        assertFalse(File(dir, "session/checkpoint.json").exists())
        assertNull(store().load().checkpoint)
    }

    @Test
    fun anOutboxPromotionFailureKeepsACompletedBrushAcrossRestart() {
        for (expireStartCard in listOf(false, true)) {
            val path = File(dir, "completion-$expireStartCard")
            val disk = RecordingDurability(path)
            val store = FileSessionStore(path, disk, writer)
            val clock = FakeClock()
            val scheduler = FakeScheduler(clock)
            val io = Recorder()
            val ports = RuntimePorts(
                clock = clock, scheduler = scheduler, store = store, haptics = io, voice = io,
                music = io, keepAlive = FakeKeepAlive(false), ongoing = io, screen = io, phone = io, diary = io,
                watchLanguages = { listOf("en-US") },
            )
            val earlier = record(30.0)
            store.saveOutbox(listOf(earlier))
            val runtime = WatchRuntime(ports)
            runtime.handle(FaceAction.START)
            scheduler.advance(if (expireStartCard) 121.0 else 40.0)
            store.drain()
            assertTrue(File(path, FileSessionStore.CHECKPOINT).isFile)

            disk.failRenameTo = FileSessionStore.OUTBOX
            val completed = if (expireStartCard) {
                clock.move(601.0)
                WatchRuntime(ports).outbox.last()
            } else {
                runtime.handle(FaceAction.TAP_END)
                runtime.handle(FaceAction.TAP_END)
                runtime.outbox.last()
            }
            store.drain()
            assertTrue(completed.sessionId != earlier.sessionId)
            assertTrue(File(path, FileSessionStore.CHECKPOINT).isFile)
            assertTrue(File(path, FileSessionStore.OUTBOX).isFile)

            val restarted = WatchRuntime(ports)
            assertEquals(listOf(earlier, completed), restarted.outbox)
            assertFalse(restarted.faceState().canResume)

            restarted.received(WatchBrushAck(completed.sessionId, 3, stampAwarded = false, fullReward = false))
            restarted.received(WatchBrushAck(earlier.sessionId, 3, stampAwarded = false, fullReward = false))
            assertTrue(WatchRuntime(ports).outbox.isEmpty())
        }
    }

    @Test
    fun aFailedStagingWriteCannotEraseTheOldCheckpointUntilItIsRetried() {
        val store = store()
        val first = WatchRitual.create(WatchSessionId.new(), 1.0, includeRinse = false)
        val second = WatchRitual.create(WatchSessionId.new(), 100.0, includeRinse = false)
        first.advance(40.0, 41.0)
        store.saveCheckpoint(first, 41.0)
        store.drain()
        val done = first.copy().also { it.end(41.0) }.record!!

        durability.failRenameTo = "outbox.pending.json"
        store.saveOutbox(listOf(done), clearCheckpoint = true)
        store.clearCheckpoint()
        store.saveCheckpoint(second, 101.0)
        assertEquals(first, store.load().checkpoint)

        durability.failRenameTo = null
        store.saveCheckpoint(second, 101.0)
        val recovered = store.load()
        assertEquals(second, recovered.checkpoint)
        assertEquals(listOf(done), recovered.outbox)
    }

    private fun restart(path: File, layer: PhoneLinkTest.FakeLayer): WatchRuntime {
        val disk = FileSessionStore(path, RecordingDurability(path), writer)
        val clock = FakeClock(wall = 1_800_001_000.0)
        val io = Recorder()
        val link = DataLayerPhoneLink(layer)
        val runtime = WatchRuntime(
            RuntimePorts(
                clock = clock, scheduler = FakeScheduler(clock), store = disk, haptics = io, voice = io,
                music = io, keepAlive = FakeKeepAlive(false), ongoing = io, screen = io, phone = link, diary = io,
                watchLanguages = { listOf("en-US") },
            ),
        )
        link.attach(runtime)
        link.reconcile()
        disk.drain()
        return runtime
    }

    @Test
    fun aDamagedOutboxKeepsTheOnlyDeliverableCopyAcrossOfflineRestarts() {
        val brush = record(120.0)
        val other = record(60.0)
        val item = DataLayerPhoneLink.BRUSH_PREFIX + brush.sessionId
        val remote = DataLayerPhoneLink.BRUSH_PREFIX + other.sessionId
        for (damage in listOf("truncated", "partial", "missing", "bad-stage")) {
            val path = File(dir, damage).apply { mkdirs() }
            val file = File(path, FileSessionStore.OUTBOX)
            when (damage) {
                "truncated" -> file.writeText("[{")
                "partial" -> file.writeText(JsonText.encode(listOf(other.toMap(), mapOf("kind" to "brush"))))
                "bad-stage" -> {
                    file.writeText("[]")
                    File(path, "outbox.pending.json").writeText("[{")
                }
            }
            val layer = PhoneLinkTest.FakeLayer(mutableListOf())
            layer.reach = PhoneReach.UNKNOWN
            layer.own(item, brush.toMap())
            layer.fromPhone(remote, other.toMap())
            // Retiring another session writes a new snapshot even during recovery.
            if (damage == "partial") {
                val ack = WatchBrushAck(other.sessionId, 0, stampAwarded = false, fullReward = false)
                layer.fromPhone(DataLayerPhoneLink.ACK_PREFIX + other.sessionId, ack.toMap())
            }
            repeat(2) {
                restart(path, layer)
                assertTrue(damage, item in layer.items)
                assertTrue(damage, remote in layer.items)
            }
            layer.reach = PhoneReach.APP
            var payments = 0
            repeat(2) {
                layer.items[item]?.let {
                    val received = WatchBrushRecord.fromMap(it.data)!!
                    assertEquals(brush, received)
                    payments++
                    val ack = WatchBrushAck(received.sessionId, 50, stampAwarded = true, fullReward = true)
                    layer.fromPhone(DataLayerPhoneLink.ACK_PREFIX + received.sessionId, ack.toMap())
                }
                restart(path, layer)
                assertFalse(damage, item in layer.items)
                assertTrue(damage, remote in layer.items)
            }
            assertEquals(damage, 1, payments)
        }
    }

    @Test
    fun aVerifiedEmptyStageOverridesAnOlderRecordEvenAfterRestart() {
        val disk = store()
        val brush = record(120.0)
        val layer = PhoneLinkTest.FakeLayer(mutableListOf())
        val path = DataLayerPhoneLink.BRUSH_PREFIX + brush.sessionId
        layer.own(path, brush.toMap())
        disk.saveOutbox(listOf(brush))
        disk.drain()
        durability.failRenameTo = FileSessionStore.OUTBOX
        disk.saveOutbox(emptyList())
        val stored = disk.load()
        assertEquals(OutboxState.COMPLETE, stored.outboxState)
        assertTrue(stored.outbox!!.isEmpty())
        repeat(2) {
            restart(File(dir, "session"), layer)
            assertFalse(path in layer.items)
        }
    }

    @Test
    fun aCorruptOrTruncatedFileReadsAsMissingAndIsSetAside() {
        val s = store()
        s.saveOutbox(listOf(record(30.0), record(60.0)))
        s.saveSettings(WatchPhoneSettings(includeRinse = false, revision = 3.0))
        s.drain()
        val outboxFile = File(dir, "session/outbox.json")
        val whole = outboxFile.readText()
        outboxFile.writeText(whole.substring(0, whole.length / 2))
        File(dir, "session/settings.json").writeBytes(byteArrayOf(0, 1, 2, -1, 0x7b))

        val back = store().load()
        assertNull(back.outbox)
        assertEquals(OutboxState.UNREADABLE, back.outboxState)
        assertEquals(OutboxState.UNREADABLE, store().load().outboxState)
        assertNull(back.settings)
        // kept aside for a look, not overwritten by the next save
        assertEquals(whole.substring(0, whole.length / 2), File(dir, "session/outbox.json.unreadable").readText())
        assertFalse(outboxFile.exists())
    }

    @Test
    fun aLeftoverTemporaryFileIsIgnored() {
        val s = store()
        val outbox = listOf(record(30.0))
        s.saveOutbox(outbox)
        s.drain()
        // the watch died mid-write of a newer outbox: the old file is the truth
        File(dir, "session/outbox.json.tmp").writeText("[{\"kind\":\"brush\"")
        val back = store().load()
        assertEquals(outbox, back.outbox)
        assertFalse(File(dir, "session/outbox.json.tmp").exists())
    }

    @Test
    fun theSameBrushTwiceInTheFileIsKeptOnce() {
        val s = store()
        val r = record(30.0)
        s.saveOutbox(listOf(r, r))
        s.drain()
        assertEquals(listOf(r), store().load().outbox)
    }

    @Test
    fun twoWritersLeaveOneWholeFile() {
        val s = store()
        val lists = (0 until 8).map { w -> (0 until 50).map { i -> List(1 + (w + i) % 4) { record(20.0 + it) } } }
        val start = CountDownLatch(1)
        val done = CountDownLatch(8)
        val pool = Executors.newFixedThreadPool(8)
        for (w in 0 until 8) {
            pool.execute {
                start.await()
                for (l in lists[w]) s.saveOutbox(l)
                done.countDown()
            }
        }
        start.countDown()
        assertTrue(done.await(30, TimeUnit.SECONDS))
        pool.shutdown()
        s.drain()
        val back = store().load().outbox
        assertNotNull(back)
        assertTrue("the file holds one of the lists written, whole", lists.flatten().any { it == back })
        assertEquals(8 * 50, durability.ops.count { it == "syncFile" })
        assertFalse(File(dir, "session/outbox.json.tmp").exists())
    }
}
