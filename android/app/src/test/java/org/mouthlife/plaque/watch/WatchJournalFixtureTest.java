package org.mouthlife.plaque.watch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;
import static org.mouthlife.plaque.watch.Fixtures.list;
import static org.mouthlife.plaque.watch.Fixtures.num;
import static org.mouthlife.plaque.watch.Fixtures.obj;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * W5a: tests/fixtures/watchJournal.json replayed against the Java journal, its serial put/delete
 * queue and a fake Data Layer. tests/watchJournal.test.ts replays the same file against the model
 * the state table was agreed with (FakeJournal), so the two are twins. Every "reload", "kill" and
 * "unreadable" step goes through the real file on disk.
 */
public class WatchJournalFixtureTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private static final String BRUSH = "/mouthlife/brush/";
    private static final String ACK = "/mouthlife/ack/";

    private Map<String, Object> fixture;

    private final class Driver {
        final FakeDataLayer layer = new FakeDataLayer();
        final File dir;
        final WatchJournal journal;
        final WatchSync sync;
        byte[] savedBytes;
        double nowSec = 1_800_000_000;

        Driver() throws IOException {
            dir = tmp.newFolder();
            journal = new WatchJournal(new DurableFileStore(dir, Fixtures.JVM));
            // the queue runs only when a step says so ("run", "release")
            sync = new WatchSync(journal, layer, r -> {}, () -> nowSec, new WatchSync.MemoryRevisions());
        }

        File file() {
            return new File(dir, DurableFileStore.FILE_NAME);
        }

        Map<String, Object> answer(Object spec) {
            if (spec instanceof String) return obj(obj(fixture.get("answers")).get(spec));
            return obj(spec);
        }

        WatchWire.Answer answerOf(Object spec) {
            Map<String, Object> a = answer(spec);
            return new WatchWire.Answer((int) num(a.get("ions")), (Boolean) a.get("stamp"), (Boolean) a.get("full"));
        }

        Map<String, Object> record(Map<String, Object> s) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("kind", "brush");
            d.put("v", 1L);
            d.put("id", s.get("id"));
            d.put("brushed", 120L);
            d.put("floss", "timed");
            d.put("rinse", "timed");
            d.put("rinseOffered", true);
            d.put("at", s.get("at"));
            if (s.containsKey("brushAt")) d.put("brushAt", s.get("brushAt"));
            if (s.containsKey("dict")) d.putAll(obj(s.get("dict")));
            return d;
        }

        String eraseIdOf(Object spec) throws IOException {
            if ("current".equals(spec)) return (String) journal.snapshot().get("eraseId");
            return (String) spec;
        }

        void step(Map<String, Object> s) throws Exception {
            String op = (String) s.get("do");
            switch (op) {
                case "item": {
                    String path = s.containsKey("path") ? (String) s.get("path") : BRUSH + s.get("id");
                    if ("phone".equals(s.get("from"))) layer.fromPhone(path, record(s));
                    else layer.fromWatch(path, record(s));
                    return;
                }
                case "items": {
                    int count = (int) num(s.get("count"));
                    for (int i = 0; i < count; i++) {
                        Map<String, Object> one = new LinkedHashMap<>();
                        one.put("id", s.get("prefix") + String.valueOf(i));
                        one.put("at", s.get("at"));
                        layer.fromWatch(BRUSH + one.get("id"), record(one));
                    }
                    return;
                }
                case "ackItem": {
                    WatchWire.Answer a = answerOf(s.get("answer"));
                    Map<String, Object> data = WatchWire.ackMap((String) s.get("id"), a, (long) num(s.get("seq")));
                    if ("phone".equals(s.get("from"))) layer.fromPhone(ACK + s.get("id"), data);
                    else layer.fromWatch(ACK + s.get("id"), data);
                    return;
                }
                case "dropItem":
                    layer.items.remove(BRUSH + s.get("id"));
                    return;
                case "receive":
                    nowSec = num(s.get("nowSec"));
                    sync.receive();
                    return;
                case "answered": {
                    boolean ok = sync.answered((String) s.get("id"), answerOf(s.get("answer")), eraseIdOf(s.get("eraseId")));
                    assertEquals("answered " + s.get("id"), s.get("ok"), ok);
                    return;
                }
                case "answerAll": {
                    String current = eraseIdOf("current");
                    for (Object o : list(journal.snapshot().get("entries"))) {
                        Map<String, Object> e = obj(o);
                        if (e.containsKey("answer") || e.containsKey("terminal")) continue;
                        if (!holds((String) e.get("id"))) continue;
                        assertTrue(sync.answered((String) e.get("id"), answerOf(s.get("answer")), current));
                    }
                    return;
                }
                case "erased": {
                    Map<String, WatchWire.Answer> answers = new LinkedHashMap<>();
                    Map<String, Object> given = s.containsKey("answers") ? obj(s.get("answers")) : new LinkedHashMap<>();
                    for (Map.Entry<String, Object> e : given.entrySet()) answers.put(e.getKey(), answerOf(e.getValue()));
                    List<String> superseded = new ArrayList<>();
                    if (s.containsKey("superseded")) for (Object o : list(s.get("superseded"))) superseded.add((String) o);
                    WatchJournal.EraseArgs args = new WatchJournal.EraseArgs(
                        (String) s.get("id"), superseded, (long) num(s.get("cutoffMs")),
                        s.containsKey("upToN") ? (long) num(s.get("upToN")) : null, answers, Boolean.TRUE.equals(s.get("atOnce")));
                    assertEquals("erased " + s.get("id"), s.get("result"), sync.erased(args));
                    return;
                }
                case "eraseMany": {
                    int count = (int) num(s.get("count"));
                    for (int i = 1; i <= count; i++) {
                        sync.erased(new WatchJournal.EraseArgs(s.get("prefix") + String.valueOf(i), new ArrayList<>(), i * 1000L, null,
                            new LinkedHashMap<>(), true));
                    }
                    return;
                }
                case "bind":
                    assertEquals("bind " + s.get("token"), s.get("expect"), sync.bindCapture((String) s.get("token")));
                    return;
                case "retire":
                    nowSec = num(s.get("nowSec"));
                    sync.retire();
                    return;
                case "ownAcks":
                    sync.ownAcks();
                    return;
                case "run":
                    sync.runQueue();
                    return;
                case "hold":
                    sync.holdQueue(true);
                    return;
                case "stepRead":
                    sync.stepRead();
                    return;
                case "release":
                    sync.holdQueue(false);
                    sync.runQueue();
                    return;
                case "kill":
                    // the process ends: the queue in memory is gone, the journal is read again from its file
                    sync.dropQueue();
                    journal.forget();
                    return;
                case "reload":
                    journal.forget();
                    return;
                case "unreadable":
                    savedBytes = Files.readAllBytes(file().toPath());
                    Files.write(file().toPath(), "{\"v\":1,\"eraseId\":".getBytes(StandardCharsets.UTF_8));
                    journal.forget();
                    return;
                case "readable":
                    Files.write(file().toPath(), savedBytes);
                    return;
                case "throws":
                    try {
                        callFor(s);
                        fail("expected " + s.get("op") + " to fail while the journal is unreadable");
                    } catch (IOException expected) {
                        // never treated as empty
                    }
                    return;
                case "check":
                    check(s);
                    return;
                default:
                    throw new IllegalArgumentException("unknown step " + op);
            }
        }

        boolean holds(String id) throws IOException {
            for (Object o : list(journal.snapshot().get("entries"))) if (id.equals(obj(o).get("id"))) return true;
            return false;
        }

        void callFor(Map<String, Object> s) throws IOException {
            switch ((String) s.get("op")) {
                case "snapshot":
                    sync.snapshot();
                    return;
                case "answered":
                    sync.answered((String) s.get("id"), answerOf(s.get("answer")), "root");
                    return;
                case "erased":
                    sync.erased(new WatchJournal.EraseArgs("e-throws", new ArrayList<>(), 1, null, new LinkedHashMap<>(), true));
                    return;
                case "bind":
                    sync.bindCapture((String) s.get("token"));
                    return;
                default:
                    throw new IllegalArgumentException("unknown op " + s.get("op"));
            }
        }

        void check(Map<String, Object> s) throws IOException {
            Map<String, Object> snap = journal.snapshot();
            List<Object> seen = list(snap.get("seenEraseIds"));
            if (s.containsKey("header")) {
                Map<String, Object> h = obj(s.get("header"));
                if (h.containsKey("eraseId")) assertEquals("eraseId", h.get("eraseId"), snap.get("eraseId"));
                if (h.containsKey("seen")) assertEquals("seen", h.get("seen"), seen);
                if (h.containsKey("cutoffMs")) assertEquals("cutoffMs", num(h.get("cutoffMs")), num(snap.get("cutoffMs")), 0);
                if (h.containsKey("lastN")) assertEquals("lastN", num(h.get("lastN")), num(snap.get("lastN")), 0);
                if (h.containsKey("seqN")) assertEquals("seqN", num(h.get("seqN")), num(snap.get("seqN")), 0);
                if (h.containsKey("seenCount")) assertEquals("seenCount", (int) num(h.get("seenCount")), seen.size());
                if (h.containsKey("seenFirst")) assertEquals("seenFirst", h.get("seenFirst"), seen.get(0));
                if (h.containsKey("seenHas")) for (Object id : list(h.get("seenHas"))) assertTrue("seen has " + id, seen.contains(id));
                if (h.containsKey("seenLacks")) for (Object id : list(h.get("seenLacks"))) assertFalse("seen lacks " + id, seen.contains(id));
            }
            Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
            for (Object o : list(snap.get("entries"))) byId.put((String) obj(o).get("id"), obj(o));
            if (s.containsKey("entries")) {
                for (Map.Entry<String, Object> w : obj(s.get("entries")).entrySet()) {
                    String id = w.getKey();
                    Map<String, Object> want = obj(w.getValue());
                    Map<String, Object> e = byId.get(id);
                    String state = e == null ? "none"
                        : e.containsKey("terminal") ? (e.containsKey("unresolved") ? "Tu" : "T")
                        : e.containsKey("answer") ? "A" : "R";
                    if (want.containsKey("state")) assertEquals(id + " state", want.get("state"), state);
                    if (e == null) continue;
                    if (want.containsKey("n")) assertEquals(id + " n", num(want.get("n")), num(e.get("n")), 0);
                    if (want.containsKey("seq")) assertEquals(id + " seq", num(want.get("seq")), num(e.get("seq")), 0);
                    if (want.containsKey("answer")) assertEquals(id + " answer", answer(want.get("answer")), normalize(obj(e.get("answer"))));
                    if (want.containsKey("receivedAtSec")) {
                        assertEquals(id + " receivedAtSec", num(want.get("receivedAtSec")), num(e.get("receivedAtSec")), 0);
                    }
                    if (want.containsKey("record")) assertEquals(id + " record", want.get("record"), e.containsKey("record"));
                }
            }
            if (s.containsKey("acks")) {
                for (Map.Entry<String, Object> w : obj(s.get("acks")).entrySet()) {
                    String id = w.getKey();
                    FakeDataLayer.Item item = layer.items.get(ACK + id);
                    if (w.getValue() == null) {
                        assertNull("ack " + id, item);
                        continue;
                    }
                    assertNotNull("ack " + id, item);
                    Map<String, Object> want = obj(w.getValue());
                    Map<String, Object> a = answer(want.get("answer"));
                    assertEquals("ack " + id + " kind", "ack", item.data.get("kind"));
                    assertEquals("ack " + id + " id", id, item.data.get("id"));
                    assertEquals("ack " + id + " ions", num(a.get("ions")), num(item.data.get("ions")), 0);
                    assertEquals("ack " + id + " stamp", a.get("stamp"), item.data.get("stamp"));
                    assertEquals("ack " + id + " full", a.get("full"), item.data.get("full"));
                    // the seq is on the wire only above 1 (as Kotlin and TypeScript write it)
                    double seq = item.data.containsKey("seq") ? num(item.data.get("seq")) : 1;
                    assertEquals("ack " + id + " seq", num(want.get("seq")), seq, 0);
                }
            }
            if (s.containsKey("count")) assertEquals("count", (int) num(s.get("count")), byId.size());
            if (s.containsKey("ackCount")) {
                int acks = 0;
                for (String path : layer.items.keySet()) if (path.startsWith(ACK)) acks++;
                assertEquals("ackCount", (int) num(s.get("ackCount")), acks);
            }
        }

        Map<String, Object> normalize(Map<String, Object> a) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("ions", (long) num(a.get("ions")));
            out.put("stamp", a.get("stamp"));
            out.put("full", a.get("full"));
            return out;
        }
    }

    @Test
    public void namesEveryJournalSpecRowOfTheSettlementFixtures() throws IOException {
        fixture = Fixtures.read("watchJournal.json");
        Set<String> named = new HashSet<>();
        for (Object c : list(fixture.get("cases"))) for (Object r : list(obj(c).get("rows"))) named.add((String) r);
        List<String> spec = new ArrayList<>();
        for (Object r : list(Fixtures.read("watchSettlement.json").get("rows"))) {
            if ("journal-spec".equals(obj(r).get("subject"))) spec.add((String) obj(r).get("id"));
        }
        assertEquals(6, spec.size());
        for (String id : spec) assertTrue("a journal case for " + id, named.contains(id));
    }

    @Test
    public void replaysEveryJournalCase() throws Exception {
        fixture = Fixtures.read("watchJournal.json");
        List<Object> cases = list(fixture.get("cases"));
        assertTrue(cases.size() >= 20);
        for (Object c : cases) {
            Map<String, Object> one = obj(c);
            Driver d = new Driver();
            List<Object> steps = list(one.get("steps"));
            for (int i = 0; i < steps.size(); i++) {
                Map<String, Object> s = obj(steps.get(i));
                try {
                    d.step(s);
                } catch (AssertionError | Exception e) {
                    throw new AssertionError(one.get("id") + " step " + i + " (" + s.get("do") + "): " + e.getMessage(), e);
                }
            }
        }
    }
}
