package org.mouthlife.plaque.watch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * The phone's transport (docs/wearos-plan.md §3.3): the listener service's and the plugin's
 * reconcile, the serial put/delete queue, the "records changed" signal the page drains on, and the
 * settings push with its ever-rising revision.
 */
public class WatchSyncTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private FakeDataLayer layer;
    private WatchJournal journal;
    private WatchSync sync;
    private WatchSync.MemoryRevisions revisions;
    private final List<Runnable> scheduled = new ArrayList<>();
    private double now = 1_800_000_000;
    private int changes = 0;

    private static Map<String, Object> record(String id) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kind", "brush");
        d.put("v", 1);
        d.put("id", id);
        d.put("brushed", 120.0);
        d.put("floss", "timed");
        d.put("rinse", "skipped");
        d.put("rinseOffered", true);
        d.put("at", 1_799_999_400.0);
        return d;
    }

    @Before
    public void setUp() throws IOException {
        layer = new FakeDataLayer();
        journal = new WatchJournal(new DurableFileStore(tmp.newFolder(), Fixtures.JVM));
        revisions = new WatchSync.MemoryRevisions();
        sync = new WatchSync(journal, layer, scheduled::add, () -> now, revisions);
        sync.addListener(() -> changes++);
    }

    private void runScheduled() {
        while (!scheduled.isEmpty()) scheduled.remove(0).run();
    }

    @Test
    public void reconcileAppendsEveryWatchBrushRetiresOldOnesAndMendsItsOwnAcks() throws IOException {
        layer.fromWatch("/mouthlife/brush/A", record("A"));
        layer.fromWatch("/mouthlife/brush/B", record("B"));
        sync.reconcile();
        assertEquals(1, changes);
        assertEquals(2, ((List<?>) sync.snapshot().get("entries")).size());
        // nothing new: no signal
        sync.reconcile();
        assertEquals(1, changes);
        // an ack this phone put for an entry the journal no longer holds goes
        layer.fromPhone("/mouthlife/ack/OLD", WatchWire.ackMap("OLD", new WatchWire.Answer(5, false, false), 3));
        sync.reconcile();
        runScheduled();
        assertNull(layer.items.get("/mouthlife/ack/OLD"));
    }

    @Test
    public void aDataChangedEventAppendsOnlyTheBrushItemsOfOtherNodes() throws IOException {
        List<DataItemView> event = new ArrayList<>();
        event.add(new DataItemView("/mouthlife/brush/A", true, record("A")));
        event.add(new DataItemView("/mouthlife/brush/P", false, record("P")));
        event.add(new DataItemView("/mouthlife/ack/A", true, WatchWire.ackMap("A", new WatchWire.Answer(1, false, false), 1)));
        sync.received(event);
        assertEquals(1, changes);
        List<?> entries = (List<?>) sync.snapshot().get("entries");
        assertEquals(1, entries.size());
        assertEquals("A", ((Map<?, ?>) entries.get(0)).get("id"));
    }

    @Test
    public void anAnswerIsInTheJournalBeforeItsAckIsPutAndThePutRunsOnTheQueue() throws IOException {
        layer.fromWatch("/mouthlife/brush/A", record("A"));
        sync.reconcile();
        runScheduled();
        assertTrue(sync.answered("A", new WatchWire.Answer(100, true, true), "root"));
        // not yet put: the queue runs on its own thread
        assertNull(layer.items.get("/mouthlife/ack/A"));
        assertEquals(1, scheduled.size());
        runScheduled();
        assertEquals(100, ((Number) layer.items.get("/mouthlife/ack/A").data.get("ions")).intValue());
        // a refused answer (an erase id the journal does not have) puts nothing
        assertFalse(sync.answered("A", new WatchWire.Answer(5, false, false), "e-other"));
        runScheduled();
        assertEquals(100, ((Number) layer.items.get("/mouthlife/ack/A").data.get("ions")).intValue());
    }

    @Test
    public void aFailedPutIsMendedByTheNextReconcile() throws IOException {
        layer.fromWatch("/mouthlife/brush/A", record("A"));
        sync.reconcile();
        sync.answered("A", new WatchWire.Answer(100, true, true), "root");
        layer.failPuts = 1;
        runScheduled();
        assertNull(layer.items.get("/mouthlife/ack/A"));
        // the watch has since deleted its brush item: the phone's own reconcile puts the ack anyway
        layer.items.remove("/mouthlife/brush/A");
        sync.reconcile();
        runScheduled();
        assertEquals(100, ((Number) layer.items.get("/mouthlife/ack/A").data.get("ions")).intValue());
    }

    @Test
    public void aDataLayerThatCannotBeReachedLeavesTheJournalAlone() throws IOException {
        layer.fromWatch("/mouthlife/brush/A", record("A"));
        layer.failLists = 2;
        sync.reconcile();
        assertEquals(0, changes);
        assertTrue(((List<?>) sync.snapshot().get("entries")).isEmpty());
        sync.reconcile();
        assertEquals(1, changes);
    }

    @Test
    public void settingsArePushedWithARevisionAboveTheLastOneSentAndKeptAcrossErases() throws IOException {
        double rev = sync.pushSettings(true, 45, "ja", false);
        assertEquals(1_800_000_000, rev, 0);
        runScheduled();
        Map<String, Object> item = layer.items.get("/mouthlife/settings").data;
        assertEquals("settings", item.get("kind"));
        assertEquals(Boolean.TRUE, item.get("rinse"));
        assertEquals(45.0, ((Number) item.get("rinseSec")).doubleValue(), 0);
        assertEquals("ja", item.get("lang"));
        assertEquals(Boolean.FALSE, item.get("voice"));
        assertEquals(rev, ((Number) item.get("rev")).doubleValue(), 0);
        // the clock set back: the revision still rises (Swift's nextRevision), and it survives an erase
        now = 1_700_000_000;
        sync.erased(new WatchJournal.EraseArgs("e1", new ArrayList<>(), 1000, null, new LinkedHashMap<>(), true));
        double next = sync.pushSettings(false, 60, null, null);
        assertEquals(rev + 1, next, 0);
        runScheduled();
        item = layer.items.get("/mouthlife/settings").data;
        assertFalse(item.containsKey("lang"));
        assertFalse(item.containsKey("voice"));
        assertEquals(rev + 1, revisions.last(), 0);
    }

    @Test
    public void aSettingsPutThatFailedGoesAgainAtTheNextReconcileWithTheLatestValues() throws IOException {
        layer.failPuts = 1;
        sync.pushSettings(true, 60, "fr", true);
        runScheduled();
        assertNull(layer.items.get("/mouthlife/settings"));
        sync.reconcile();
        runScheduled();
        assertEquals("fr", layer.items.get("/mouthlife/settings").data.get("lang"));
    }

    @Test
    public void theQueuePutsAreReadWhenTheyRunSoALatePutNeverWritesAnOldAnswer() throws IOException {
        layer.fromWatch("/mouthlife/brush/A", record("A"));
        sync.reconcile();
        sync.answered("A", new WatchWire.Answer(100, true, true), "root");
        sync.answered("A", new WatchWire.Answer(5, false, false), "root");
        runScheduled();
        Map<String, Object> ack = layer.items.get("/mouthlife/ack/A").data;
        assertEquals(5, ((Number) ack.get("ions")).intValue());
        assertEquals(2L, ((Number) ack.get("seq")).longValue());
        // two puts ran, both reading the newest answer
        assertEquals(2, layer.log.stream().filter(l -> l.equals("put /mouthlife/ack/A")).count());
    }

    @Test
    public void coalescedRepairsPutOncePerRecordForZeroOneAndFiftyAnsweredEntries() throws IOException {
        // 0 records -> 0 puts
        sync.reconcile();
        sync.reconcile();
        runScheduled();
        assertEquals(0, layer.log.stream().filter(l -> l.startsWith("put /mouthlife/ack/")).count());

        // 1 answered record with 2 back-to-back reconciles -> exactly 1 put
        layer.fromWatch("/mouthlife/brush/ONE", record("ONE"));
        sync.reconcile();
        runScheduled();
        sync.answered("ONE", new WatchWire.Answer(100, true, true), "root");
        runScheduled();
        layer.log.clear();
        layer.items.remove("/mouthlife/ack/ONE");
        sync.reconcile();
        sync.reconcile();
        runScheduled();
        assertEquals(1, layer.log.stream().filter(l -> l.equals("put /mouthlife/ack/ONE")).count());

        // 50 answered records with 2 back-to-back reconciles before draining -> exactly 50 puts (not 100 or 200)
        for (int i = 0; i < 50; i++) {
            String id = "R" + i;
            layer.fromWatch("/mouthlife/brush/" + id, record(id));
        }
        sync.reconcile();
        runScheduled();
        for (int i = 0; i < 50; i++) {
            sync.answered("R" + i, new WatchWire.Answer(100, true, true), "root");
        }
        runScheduled();
        layer.log.clear();

        // Remove all phone acks so both reconciles queue missing-ack repairs AND duplicate-delivery repairs
        for (int i = 0; i < 50; i++) {
            layer.items.remove("/mouthlife/ack/R" + i);
        }
        sync.reconcile();
        sync.reconcile();
        runScheduled();
        assertEquals(50, layer.log.stream().filter(l -> l.startsWith("put /mouthlife/ack/R")).count());

        // A repair requested during an in-flight write (after stepRead) queues a successor cleanly.
        layer.log.clear();
        layer.items.remove("/mouthlife/ack/R0");
        sync.ownAcks();
        sync.stepRead();
        sync.ownAcks();
        sync.runQueue();
        assertEquals(2, layer.log.stream().filter(l -> l.equals("put /mouthlife/ack/R0")).count());
    }

    @Test
    public void drainScheduledResetsAfterUncheckedExceptionInRunQueue() throws IOException {
        layer.fromWatch("/mouthlife/brush/BOOM", record("BOOM"));
        sync.reconcile();
        runScheduled();
        sync.answered("BOOM", new WatchWire.Answer(50, false, false), "root");
        WatchSync.setNotes(msg -> {
            if (msg.contains("BOOM")) throw new IllegalStateException("boom");
        });
        try {
            try {
                runScheduled();
            } catch (IllegalStateException expected) {
                // expected
            }
            WatchSync.setNotes(msg -> {});
            layer.log.clear();
            sync.answered("BOOM", new WatchWire.Answer(75, true, false), "root");
            assertFalse("A subsequent enqueue must still schedule a drain", scheduled.isEmpty());
            runScheduled();
            assertEquals(75, ((Number) layer.items.get("/mouthlife/ack/BOOM").data.get("ions")).intValue());
        } finally {
            WatchSync.setNotes(msg -> {});
        }
    }
}
