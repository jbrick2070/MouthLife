package org.mouthlife.plaque.wear.link

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchBrushAck
import org.mouthlife.plaque.wear.ritual.WatchBrushRecord
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchStageOutcome
import org.mouthlife.plaque.wear.runtime.FakeClock
import org.mouthlife.plaque.wear.runtime.FakeKeepAlive
import org.mouthlife.plaque.wear.runtime.FakeScheduler
import org.mouthlife.plaque.wear.runtime.LastResult
import org.mouthlife.plaque.wear.runtime.MemoryStore
import org.mouthlife.plaque.wear.runtime.Recorder
import org.mouthlife.plaque.wear.runtime.RuntimePorts
import org.mouthlife.plaque.wear.runtime.StoredSession
import org.mouthlife.plaque.wear.runtime.WatchRuntime
import org.mouthlife.plaque.wear.ui.FaceAction
import org.mouthlife.plaque.wear.ui.PhoneLink
import java.io.File

/**
 * The watch's end of the Data Layer (docs/wearos-plan.md §3.3; slice W5a): the outbox file is the
 * source of truth, so every reconcile puts an item for each outbox record that has none, deletes
 * its own brush items that have no record (N17), applies the phone's answers by session id (W1, N11,
 * N13) and its settings by revision, and tells the three phone cases apart (§3.1). All on a fake
 * Data Layer: no emulator, no device.
 */
class PhoneLinkTest {
    private val t = 1_800_000_000.0

    private fun record(id: String, at: Double) = WatchBrushRecord(
        sessionId = id, brushedSec = 120.0, floss = WatchStageOutcome.TIMED, rinse = WatchStageOutcome.SKIPPED,
        rinseOffered = true, completedAt = at, brushingEndedAt = at - 300,
    )

    private fun ack(id: String, ions: Int, seq: Long = 1) = WatchBrushAck(id, ions, ions >= 50, ions >= 50, seq)

    /** The Data Layer, in memory; one log with the session files' writes, so the order shows. */
    internal class FakeLayer(private val log: MutableList<String>) : WatchDataLayer {
        val items = sortedMapOf<String, LinkItem>()
        var reach = PhoneReach.APP
        var failPuts = 0
        var failItems = 0
        var reachAsks = 0

        fun fromPhone(path: String, data: Map<String, Any>) {
            items[path] = LinkItem(path, fromOtherNode = true, data = data)
        }

        fun own(path: String, data: Map<String, Any>) {
            items[path] = LinkItem(path, fromOtherNode = false, data = data)
        }

        override fun items(done: (List<LinkItem>?) -> Unit) {
            if (failItems > 0) {
                failItems--
                return done(null)
            }
            done(items.values.toList())
        }

        override fun put(path: String, data: Map<String, Any>, done: (Boolean) -> Unit) {
            if (failPuts > 0) {
                failPuts--
                log += "put failed $path"
                return done(false)
            }
            log += "put $path"
            items[path] = LinkItem(path, fromOtherNode = false, data = data)
            done(true)
        }

        override fun deleteOwn(path: String, done: (Boolean) -> Unit) {
            log += "delete $path"
            if (items[path]?.fromOtherNode == false) items.remove(path)
            done(true)
        }

        override fun reach(done: (PhoneReach) -> Unit) {
            reachAsks++
            done(reach)
        }
    }

    private class LoggingStore(stored: StoredSession, private val log: MutableList<String>) :
        org.mouthlife.plaque.wear.runtime.SessionStore {
        val inner = MemoryStore(stored)
        override fun load() = inner.load()
        override fun saveCheckpoint(ritual: org.mouthlife.plaque.wear.ritual.WatchRitual, savedAt: Double) = inner.saveCheckpoint(ritual, savedAt)
        override fun clearCheckpoint() = inner.clearCheckpoint()
        override fun saveOutbox(outbox: List<WatchBrushRecord>, clearCheckpoint: Boolean, complete: Boolean) {
            log += "outbox ${outbox.map { it.sessionId }}"
            inner.saveOutbox(outbox, clearCheckpoint, complete)
        }
        override fun saveSettings(settings: WatchPhoneSettings) {
            log += "settings ${settings.revision}"
            inner.saveSettings(settings)
        }
        override fun saveLastResult(result: LastResult) {
            log += "lastResult ${result.ack.sessionId} ${result.ack.seq}"
            inner.saveLastResult(result)
        }
    }

    private inner class LinkRig(stored: StoredSession = StoredSession()) {
        val log = mutableListOf<String>()
        val clock = FakeClock(wall = t)
        val scheduler = FakeScheduler(clock)
        val layer = FakeLayer(log)
        val notes = mutableListOf<String>()
        val link = DataLayerPhoneLink(layer) { notes += it }
        val store = LoggingStore(stored, log)
        val out = Recorder()
        val runtime = WatchRuntime(
            RuntimePorts(
                clock = clock, scheduler = scheduler, store = store, haptics = out, voice = out, music = out,
                keepAlive = FakeKeepAlive(true), ongoing = out, screen = out, phone = link, diary = out,
                watchLanguages = { listOf("en-US") },
            ),
        )

        init {
            link.attach(runtime)
        }

        val outboxIds get() = runtime.outbox.map { it.sessionId }
    }

    @Test
    fun theWatchSpecRowsOfTheSettlementFixturesAreTheOnesThisTestCarries() {
        @Suppress("UNCHECKED_CAST")
        val rows = Fixture.plain(kotlinx.serialization.json.Json.parseToJsonElement(
            File(System.getProperty("mouthlife.fixtures"), "watchSettlement.json").readText(),
        )) as Map<String, Any?>
        val spec = (rows["rows"] as List<*>).map { it as Map<*, *> }.filter { it["subject"] == "watch-spec" }.map { it["id"] }
        assertEquals(listOf("N17", "W1"), spec)
    }

    @Test
    fun anOutboxRecordWithoutItsItemIsPutAndAFailedPutGoesAgainAtTheNextReconcile() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.failPuts = 1
        rig.link.reconcile()
        assertNull(rig.layer.items["/mouthlife/brush/A"])
        rig.link.reconcile()
        val item = rig.layer.items["/mouthlife/brush/A"]!!
        assertFalse(item.fromOtherNode)
        assertEquals(record("A", t - 100).toMap(), item.data)
        // already there: not put again (an unchanged put would notify nobody anyway)
        rig.log.clear()
        rig.link.reconcile()
        assertTrue(rig.log.none { it.startsWith("put") })
    }

    @Test
    fun theDebugDiaryNamesWhatTheLinkReadAndWrote() {
        // W5b: the paired-emulator runs read these lines in the debug diary (a release diary writes nothing)
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.fromPhone("/mouthlife/settings", WatchPhoneSettings(language = CoachLanguage.JAPANESE, revision = 1_800_000_001.0).toMap())
        rig.layer.failPuts = 1
        rig.link.reconcile()
        assertEquals(
            listOf("link: phone app", "link: settings rev 1800000001 lang ja from the phone", "link: brush item A not put"),
            rig.notes,
        )
        rig.notes.clear()
        rig.link.reconcile()
        assertEquals(listOf("link: brush item A put"), rig.notes)
        rig.notes.clear()
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 100, seq = 2).toMap())
        rig.link.changed()
        assertEquals(listOf("link: answer A seq 2 ions 100", "link: brush item A deleted"), rig.notes)
        rig.notes.clear()
        rig.layer.failItems = 1
        rig.layer.reach = PhoneReach.UNKNOWN
        rig.link.reconcile()
        assertEquals(listOf("link: phone unknown", "link: items not read"), rig.notes)
    }

    @Test
    fun aFinishedBrushIsPutAtOnce() {
        val rig = LinkRig()
        rig.runtime.handle(FaceAction.START)
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        rig.runtime.handle(FaceAction.TAP_END)
        rig.runtime.handle(FaceAction.TAP_END)
        // ended under 20 s: dropped, nothing to send
        assertTrue(rig.layer.items.keys.none { it.startsWith("/mouthlife/brush/") })
        rig.runtime.handle(FaceAction.START)
        rig.scheduler.advance(30.0)
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        rig.runtime.handle(FaceAction.TAP_END)
        rig.runtime.handle(FaceAction.TAP_END)
        val id = rig.outboxIds.single()
        assertEquals(id, rig.layer.items["/mouthlife/brush/$id"]!!.data["id"])
    }

    @Test
    fun anAnswerIsSavedAsTheLastResultThenTheOutboxRecordGoesThenTheBrushItem() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.link.reconcile()
        rig.log.clear()
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 100).toMap())
        rig.link.changed()
        assertEquals(listOf("lastResult A 1", "outbox []", "delete /mouthlife/brush/A"), rig.log)
        assertEquals(emptyList<String>(), rig.outboxIds)
        assertEquals(100, rig.runtime.lastResult!!.ack.ionsAwarded)
        // the same ack seen again (every reconcile until the phone retires it) changes nothing
        rig.log.clear()
        rig.link.reconcile()
        assertEquals(emptyList<String>(), rig.log)
    }

    @Test
    fun onlyAnAnswerForTheMatchingIdCanRetireAnUncertainItem() {
        val rig = LinkRig()
        val path = "/mouthlife/brush/A"
        rig.layer.own(path, record("A", t - 100).toMap())
        rig.layer.reach = PhoneReach.UNKNOWN
        rig.layer.failItems = 1
        rig.link.reconcile()
        rig.layer.fromPhone("/mouthlife/ack/B", ack("A", 50).toMap())
        rig.link.reconcile()
        assertTrue(path in rig.layer.items)
        // A zero from the phone's erase cutoff is terminal as well.
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 0).toMap())
        rig.link.reconcile()
        assertNull(rig.layer.items[path])
        rig.link.reconcile()
        assertEquals(1, rig.log.count { it == "delete $path" })
    }

    @Test
    fun anUncertainItemExpiresOnlyOnItsOwnVerifiedCompletionDate() {
        val rig = LinkRig()
        val expired = record("old", t - 31 * 86_400)
        rig.layer.own("/mouthlife/brush/old", expired.toMap())
        rig.layer.own("/mouthlife/brush/other", expired.toMap())
        rig.link.reconcile()
        assertNull(rig.layer.items["/mouthlife/brush/old"])
        assertTrue("/mouthlife/brush/other" in rig.layer.items)
    }

    @Test
    fun aSavedAnswerPreventsAnOlderOutboxFromRepublishingItsItem() {
        val rig = LinkRig(StoredSession(
            outbox = listOf(record("A", t - 100)),
            lastResult = LastResult(ack("A", 0), t - 100),
        ))
        rig.link.reconcile()
        assertTrue(rig.outboxIds.isEmpty())
        assertTrue(rig.layer.items.isEmpty())
    }

    @Test
    fun n17_aBrushItemWithNoOutboxRecordIsDeleted() {
        // The watch saved an empty outbox, then died before deleting its item.
        val rig = LinkRig(StoredSession(outbox = emptyList()))
        rig.layer.own("/mouthlife/brush/A", record("A", t - 100).toMap())
        // a brush item from another node is never this watch's to delete
        rig.layer.fromPhone("/mouthlife/brush/P", record("P", t - 100).toMap())
        rig.link.reconcile()
        assertNull(rig.layer.items["/mouthlife/brush/A"])
        assertTrue(rig.layer.items.containsKey("/mouthlife/brush/P"))
        // no re-delivery loop: the next reconcile has nothing to do
        rig.log.clear()
        rig.link.reconcile()
        assertEquals(emptyList<String>(), rig.log)
    }

    @Test
    fun w1_anOlderBrushsAckReplayedAfterANewerResultLeavesTheLastResultAlone() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 900), record("B", t - 100))))
        rig.layer.fromPhone("/mouthlife/ack/B", ack("B", 75).toMap())
        rig.link.reconcile()
        assertEquals("B", rig.runtime.lastResult!!.ack.sessionId)
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 100).toMap())
        rig.link.changed()
        assertEquals("B", rig.runtime.lastResult!!.ack.sessionId)
        assertEquals(75, rig.runtime.lastResult!!.ack.ionsAwarded)
        // A's record is retired all the same
        assertEquals(emptyList<String>(), rig.outboxIds)
    }

    @Test
    fun aCorrectedAnswerForTheBrushShownReplacesTheLastResultEvenAfterItsItemIsGone() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 100).toMap())
        rig.link.reconcile()
        assertNull(rig.layer.items["/mouthlife/brush/A"])
        // N11 / N13: the phone lost the payment, re-paid it and put a correction with a higher seq
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 5, seq = 4).toMap())
        rig.link.changed()
        assertEquals(5, rig.runtime.lastResult!!.ack.ionsAwarded)
        assertEquals(4L, rig.runtime.lastResult!!.ack.seq)
        // an old seq replayed afterwards changes nothing
        rig.layer.fromPhone("/mouthlife/ack/A", ack("A", 100, seq = 2).toMap())
        rig.link.changed()
        assertEquals(5, rig.runtime.lastResult!!.ack.ionsAwarded)
    }

    @Test
    fun theDoneFaceShowsThePhonesAnswerWhenItArrives() {
        val rig = LinkRig()
        rig.runtime.handle(FaceAction.START)
        rig.scheduler.advance(30.0)
        rig.runtime.handle(FaceAction.OPEN_CONTROLS)
        rig.runtime.handle(FaceAction.TAP_END)
        rig.runtime.handle(FaceAction.TAP_END)
        val id = rig.outboxIds.single()
        assertTrue(rig.runtime.faceState().syncPending)
        rig.layer.fromPhone("/mouthlife/ack/$id", ack(id, 5).toMap())
        rig.link.changed()
        val face = rig.runtime.faceState()
        assertEquals(5, face.ack?.ionsAwarded)
        assertFalse(face.syncPending)
    }

    @Test
    fun answersAndSettingsFromThisWatchOrUnderAnotherIdAreIgnored() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.own("/mouthlife/ack/A", ack("A", 100).toMap())
        rig.layer.fromPhone("/mouthlife/ack/B", ack("A", 100).toMap())
        rig.layer.own("/mouthlife/settings", WatchPhoneSettings(includeRinse = false, revision = 9.0).toMap())
        rig.link.reconcile()
        assertEquals(listOf("A"), rig.outboxIds)
        assertNull(rig.runtime.lastResult)
        assertTrue(rig.runtime.settings.includeRinse)
    }

    @Test
    fun thePhonesSettingsAreAppliedByRevisionAndWrittenOnce() {
        val rig = LinkRig()
        rig.layer.fromPhone("/mouthlife/settings", WatchPhoneSettings(false, 45.0, CoachLanguage.JAPANESE, 1_800_000_100.0, false).toMap())
        rig.link.reconcile()
        assertEquals(CoachLanguage.JAPANESE, rig.runtime.language)
        assertFalse(rig.runtime.settings.includeRinse)
        assertEquals(false, rig.runtime.settings.voiceCoach)
        assertEquals(1, rig.log.count { it.startsWith("settings") })
        rig.link.reconcile()
        assertEquals(1, rig.log.count { it.startsWith("settings") })
        // an older revision (a stale item) is refused by the session's rule
        rig.layer.fromPhone("/mouthlife/settings", WatchPhoneSettings(true, 60.0, CoachLanguage.GERMAN, 5.0).toMap())
        rig.link.changed()
        assertEquals(CoachLanguage.JAPANESE, rig.runtime.language)
    }

    @Test
    fun theThreePhoneCasesReachTheFaces() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.reach = PhoneReach.NO_APP
        rig.link.reconcile()
        assertEquals(PhoneLink.NO_APP, rig.runtime.faceState().phone)
        rig.layer.reach = PhoneReach.APP
        rig.link.changed()
        assertEquals(PhoneLink.APP_READY, rig.runtime.faceState().phone)
        rig.layer.reach = PhoneReach.UNKNOWN
        rig.link.changed()
        assertEquals(PhoneLink.UNKNOWN, rig.runtime.faceState().phone)
        // whatever the phone case, the outbox record is put: the Data Layer keeps it until it can go
        assertTrue(rig.layer.items.containsKey("/mouthlife/brush/A"))
    }

    @Test
    fun aReconcileAskedForWhileOneRunsRunsOnceMoreAfterwardsAndNeverLoops() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.reach = PhoneReach.APP
        // the companion change makes the session flush its outbox, which asks for a reconcile again
        rig.link.reconcile()
        assertTrue("asked ${rig.layer.reachAsks}", rig.layer.reachAsks in 1..2)
        val asks = rig.layer.reachAsks
        rig.link.reconcile()
        assertEquals(asks + 1, rig.layer.reachAsks)
    }

    @Test
    fun aDataLayerThatCannotBeReadChangesNothingAndTheNextReconcileTriesAgain() {
        val rig = LinkRig(StoredSession(outbox = listOf(record("A", t - 100))))
        rig.layer.failItems = 1
        rig.link.reconcile()
        assertTrue(rig.layer.items.isEmpty())
        assertEquals(listOf("A"), rig.outboxIds)
        rig.link.reconcile()
        assertTrue(rig.layer.items.containsKey("/mouthlife/brush/A"))
    }
}
