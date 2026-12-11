package org.mouthlife.plaque.watch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.mouthlife.plaque.watch.Fixtures.list;
import static org.mouthlife.plaque.watch.Fixtures.num;
import static org.mouthlife.plaque.watch.Fixtures.obj;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Test;

/**
 * The wire contract on the phone (docs/wearos-plan.md §3.3): the codec vectors Swift wrote in
 * tests/fixtures/watchRitual.json, as Kotlin (CodecFixtureTest) and TypeScript replay them. The
 * phone decodes records (to append them) and writes acks and settings.
 */
public class WatchWireFixtureTest {
    private static Map<String, Object> codec() throws IOException {
        return obj(Fixtures.read("watchRitual.json").get("codec"));
    }

    @Test
    public void recordsDecodeAsInSwift() throws IOException {
        int n = 0;
        for (Object o : list(codec().get("record"))) {
            Map<String, Object> c = obj(o);
            Map<String, Object> input = obj(c.get("input"));
            WatchWire.Record r = WatchWire.decodeRecord(input);
            String where = "record case " + (n++) + " " + input;
            if (c.get("expect") == null) {
                assertNull(where, r);
                continue;
            }
            Map<String, Object> w = obj(c.get("expect"));
            assertEquals(where + " id", w.get("sessionId"), r.id);
            assertEquals(where + " brushed", num(w.get("brushedSec")), r.brushedSec, 1e-9);
            assertEquals(where + " at", num(w.get("completedAt")), r.completedAtSec, 1e-9);
            assertEquals(where + " atMs", num(w.get("completedAtMs")), r.completedAtSec * 1000, 1e-3);
            if (w.get("brushingEndedAt") == null) {
                assertNull(where + " brushAt", r.brushAtSec);
            } else {
                assertEquals(where + " brushAt", num(w.get("brushingEndedAt")), r.brushAtSec, 1e-9);
            }
            // the date the erase cutoff is tested against: brushAt, else at, in ms
            double dated = w.get("brushingEndedAtMs") == null ? num(w.get("completedAtMs")) : num(w.get("brushingEndedAtMs"));
            assertEquals(where + " datedMs", dated, r.datedMs(), 1e-3);
        }
        assertTrue(n >= 15);
    }

    @Test
    public void acksAreWrittenAsSwiftWritesThem() throws IOException {
        for (Object o : list(codec().get("ack"))) {
            Map<String, Object> c = obj(o);
            if (c.get("expect") == null) continue;
            Map<String, Object> w = obj(c.get("expect"));
            WatchWire.Answer a = new WatchWire.Answer((int) num(w.get("ionsAwarded")), (Boolean) w.get("stampAwarded"), (Boolean) w.get("fullReward"));
            Map<String, Object> written = WatchWire.ackMap((String) w.get("sessionId"), a, 1);
            assertEquals("ack " + w, plain(obj(w.get("dictionary"))), plain(written));
            // a corrected answer carries its seq; the first answer (seq 1) is Apple's dictionary
            assertEquals(7L, WatchWire.ackMap("x", a, 7).get("seq"));
        }
    }

    @Test
    public void settingsAreWrittenAsSwiftWritesThem() throws IOException {
        for (Object o : list(codec().get("settings"))) {
            Map<String, Object> c = obj(o);
            if (c.get("expect") == null) continue;
            Map<String, Object> w = obj(c.get("expect"));
            Map<String, Object> written = WatchWire.settingsMap(
                (Boolean) w.get("includeRinse"), num(w.get("rinseSec")), (String) w.get("language"), num(w.get("revision")),
                (Boolean) w.get("voiceCoach"));
            assertEquals("settings " + w, plain(obj(w.get("dictionary"))), plain(written));
        }
    }

    @Test
    public void nextRevisionIsSwiftsRule() throws IOException {
        for (Object o : list(codec().get("nextRevision"))) {
            Map<String, Object> c = obj(o);
            assertEquals("nextRevision " + c, num(c.get("expect")), WatchWire.nextRevision(num(c.get("last")), num(c.get("now"))), 0);
        }
    }

    /** Numbers compared by value (the fixture's whole numbers read as Long, the wire's as Integer or Double). */
    private static Map<String, Object> plain(Map<String, Object> m) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : m.entrySet()) {
            Object v = e.getValue();
            out.put(e.getKey(), v instanceof Number ? (Object) ((Number) v).doubleValue() : v);
        }
        return out;
    }
}
