package org.mouthlife.plaque.watch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * The journal's file (docs/wearos-plan.md §3.4, W0a record): every change is a whole new file, written
 * to a temporary file, synced, renamed over the old one and the directory synced, by one writer; a
 * file that does not read stops everything and is never treated as empty; the service and the plugin
 * may append and answer at the same time (§6.4).
 */
public class WatchJournalFileTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private static Map<String, Object> record(String id, double at) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kind", "brush");
        d.put("v", 1);
        d.put("id", id);
        d.put("brushed", 120.0);
        d.put("floss", "timed");
        d.put("rinse", "skipped");
        d.put("rinseOffered", true);
        d.put("at", at);
        return d;
    }

    private static List<DataItemView> items(String... ids) {
        List<DataItemView> out = new ArrayList<>();
        for (String id : ids) out.add(new DataItemView("/mouthlife/brush/" + id, true, record(id, 1_799_999_400.5)));
        return out;
    }

    /** Records each durable step, and can fail the rename (a full disk, a crash between the steps). */
    private static final class Steps implements DurableFileStore.Durability {
        final List<String> log = Collections.synchronizedList(new ArrayList<>());
        volatile boolean failRename = false;

        @Override
        public void rename(File from, File to) throws IOException {
            log.add("rename " + from.getName() + " -> " + to.getName());
            if (failRename) throw new IOException("rename failed");
            Fixtures.JVM.rename(from, to);
        }

        @Override
        public void syncDirectory(File dir) {
            log.add("sync dir");
        }
    }

    @Test
    public void aMissingFileIsAFreshJournalAtTheRootEraseId() throws IOException {
        WatchJournal j = new WatchJournal(new DurableFileStore(tmp.newFolder(), Fixtures.JVM));
        Map<String, Object> snap = j.snapshot();
        assertEquals("root", snap.get("eraseId"));
        assertEquals(Collections.singletonList("root"), snap.get("seenEraseIds"));
        assertEquals(0.0, ((Number) snap.get("cutoffMs")).doubleValue(), 0);
        assertEquals(0.0, ((Number) snap.get("lastN")).doubleValue(), 0);
        assertTrue(((List<?>) snap.get("entries")).isEmpty());
    }

    @Test
    public void eachChangeIsATemporaryFileSyncedThenRenamedThenTheDirectorySynced() throws IOException {
        File dir = tmp.newFolder();
        Steps steps = new Steps();
        WatchJournal j = new WatchJournal(new DurableFileStore(dir, steps));
        j.receive(items("A"), 1_800_000_000);
        assertEquals(List.of("rename journal.json.tmp -> journal.json", "sync dir"), steps.log);
        assertFalse(new File(dir, "journal.json.tmp").exists());
        // a second journal on the same directory (the next process) reads what was written
        WatchJournal next = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        assertEquals(1, ((List<?>) next.snapshot().get("entries")).size());
    }

    @Test
    public void aFailedWriteLeavesTheJournalAsItWasAndReportsTheFailure() throws IOException {
        File dir = tmp.newFolder();
        Steps steps = new Steps();
        WatchJournal j = new WatchJournal(new DurableFileStore(dir, steps));
        j.receive(items("A"), 1_800_000_000);
        steps.failRename = true;
        try {
            j.answered("A", new WatchWire.Answer(100, true, true), "root");
            fail("the answer must not be reported as recorded");
        } catch (IOException expected) {
            // the page sees the failure and stores the answer at the next drain (G18)
        }
        assertEquals(0, j.takeOps().size());
        Map<String, Object> entry = (Map<String, Object>) ((List<?>) j.snapshot().get("entries")).get(0);
        assertFalse(entry.containsKey("answer"));
        steps.failRename = false;
        assertTrue(j.answered("A", new WatchWire.Answer(100, true, true), "root"));
        assertEquals(1.0, ((Number) j.snapshot().get("seqN")).doubleValue(), 0);
    }

    @Test
    public void anUnreadableFileStopsEverythingAndIsNeverOverwritten() throws IOException {
        File dir = tmp.newFolder();
        File file = new File(dir, "journal.json");
        Files.write(file.toPath(), "not json".getBytes(StandardCharsets.UTF_8));
        WatchJournal j = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        assertEquals(0, j.receive(items("A"), 1_800_000_000));
        try {
            j.snapshot();
            fail("an unreadable journal is never treated as empty");
        } catch (WatchJournal.Unreadable expected) {
            // the page stops the pass (G3)
        }
        assertTrue(j.retireByAge(1_900_000_000).isEmpty());
        assertTrue(j.holds("A"));
        assertEquals("not json", new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
        // a file of the wrong shape is unreadable too
        Files.write(file.toPath(), "{\"v\":1,\"entries\":7}".getBytes(StandardCharsets.UTF_8));
        try {
            new WatchJournal(new DurableFileStore(dir, Fixtures.JVM)).snapshot();
            fail("a journal of the wrong shape is unreadable");
        } catch (WatchJournal.Unreadable expected) {
            // stays put
        }
    }

    @Test
    public void aLeftoverTemporaryFileIsIgnored() throws IOException {
        File dir = tmp.newFolder();
        WatchJournal j = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        j.receive(items("A"), 1_800_000_000);
        // a crash between writing the temporary file and the rename leaves it behind
        Files.write(new File(dir, "journal.json.tmp").toPath(), "half a jour".getBytes(StandardCharsets.UTF_8));
        WatchJournal next = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        assertEquals(1, ((List<?>) next.snapshot().get("entries")).size());
        next.receive(items("B"), 1_800_000_001);
        assertEquals(2, ((List<?>) new WatchJournal(new DurableFileStore(dir, Fixtures.JVM)).snapshot().get("entries")).size());
    }

    @Test
    public void theFileKeepsExactTimesAndRecords() throws IOException {
        File dir = tmp.newFolder();
        WatchJournal j = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        j.receive(items("A"), 1_800_000_000.125);
        WatchJournal next = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        Map<String, Object> e = (Map<String, Object>) ((List<?>) next.snapshot().get("entries")).get(0);
        assertEquals(1_800_000_000.125, ((Number) e.get("receivedAtSec")).doubleValue(), 0);
        Map<String, Object> rec = (Map<String, Object>) e.get("record");
        assertEquals(1_799_999_400.5, ((Number) rec.get("at")).doubleValue(), 0);
        assertEquals("A", rec.get("id"));
        assertEquals(Boolean.TRUE, rec.get("rinseOffered"));
    }

    @Test
    public void theServiceAndThePluginAppendAndAnswerAtTheSameTime() throws Exception {
        File dir = tmp.newFolder();
        WatchJournal j = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
        int count = 60;
        CountDownLatch go = new CountDownLatch(1);
        AtomicReference<Throwable> failure = new AtomicReference<>();
        // the listener service appends a brush at a time
        Thread service = new Thread(() -> {
            try {
                go.await();
                for (int i = 0; i < count; i++) j.receive(items("S" + i), 1_800_000_000 + i);
            } catch (Throwable t) {
                failure.set(t);
            }
        });
        // the plugin answers whatever it finds received, over and over, until all are answered
        Thread plugin = new Thread(() -> {
            try {
                go.await();
                int answered = 0;
                while (answered < count) {
                    for (Object o : (List<?>) j.snapshot().get("entries")) {
                        Map<?, ?> e = (Map<?, ?>) o;
                        if (e.containsKey("answer")) continue;
                        if (j.answered((String) e.get("id"), new WatchWire.Answer(5, false, false), "root")) answered++;
                    }
                }
            } catch (Throwable t) {
                failure.set(t);
            }
        });
        service.start();
        plugin.start();
        go.countDown();
        service.join(20_000);
        plugin.join(20_000);
        if (failure.get() != null) throw new AssertionError(failure.get());
        Map<String, Object> snap = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM)).snapshot();
        List<?> entries = (List<?>) snap.get("entries");
        assertEquals(count, entries.size());
        Set<Long> seqs = new HashSet<>();
        Set<Long> ns = new HashSet<>();
        for (Object o : entries) {
            Map<?, ?> e = (Map<?, ?>) o;
            assertTrue(e.containsKey("answer"));
            seqs.add(((Number) e.get("seq")).longValue());
            ns.add(((Number) e.get("n")).longValue());
        }
        // one append number and one seq each, all different, from the journal's own counters
        assertEquals(count, seqs.size());
        assertEquals(count, ns.size());
        assertEquals(count, ((Number) snap.get("seqN")).longValue());
        assertEquals(count, ((Number) snap.get("lastN")).longValue());
    }
}
