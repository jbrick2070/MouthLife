package org.mouthlife.plaque.watch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * What crosses the Capacitor bridge (docs/wearos-plan.md §3.4 item 3): one JSON string each way, so
 * every conversion is here, on the desk, and the plugin methods only pass strings. The page's
 * TypeScript port (`nativeWatchJournal`) reads exactly these shapes.
 */
public class WatchBridgeTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private FakeDataLayer layer;
    private WatchBridge bridge;

    @SuppressWarnings("unchecked")
    private static Map<String, Object> json(String s) {
        return (Map<String, Object>) MiniJson.parse(s);
    }

    @Before
    public void setUp() throws IOException {
        layer = new FakeDataLayer();
        WatchJournal journal = new WatchJournal(new DurableFileStore(tmp.newFolder(), Fixtures.JVM));
        WatchSync sync = new WatchSync(journal, layer, r -> r.run(), () -> 1_800_000_000.0, new WatchSync.MemoryRevisions());
        bridge = new WatchBridge(sync);
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kind", "brush");
        d.put("v", 1);
        d.put("id", "A");
        d.put("brushed", 118.5);
        d.put("floss", "timed");
        d.put("rinse", "notOffered");
        d.put("rinseOffered", false);
        d.put("at", 1_799_999_400.25);
        d.put("brushAt", 1_799_999_000.0);
        layer.fromWatch("/mouthlife/brush/A", d);
        sync.reconcile();
    }

    @Test
    public void theSnapshotHasTheHeaderAndEntriesThePageReads() throws IOException {
        Map<String, Object> snap = json(bridge.snapshot());
        assertEquals("root", snap.get("eraseId"));
        assertEquals(List.of("root"), snap.get("seenEraseIds"));
        assertEquals(0L, snap.get("cutoffMs"));
        assertEquals(1L, snap.get("lastN"));
        List<?> entries = (List<?>) snap.get("entries");
        Map<?, ?> e = (Map<?, ?>) entries.get(0);
        assertEquals("A", e.get("id"));
        assertEquals(1L, e.get("n"));
        assertEquals(1_800_000_000L, ((Number) e.get("receivedAtSec")).longValue());
        Map<?, ?> rec = (Map<?, ?>) e.get("record");
        // the record's map as the watch sent it: seconds as doubles, decoded by the page itself
        assertEquals(1_799_999_400.25, ((Number) rec.get("at")).doubleValue(), 0);
        assertEquals(118.5, ((Number) rec.get("brushed")).doubleValue(), 0);
        assertEquals(Boolean.FALSE, rec.get("rinseOffered"));
        assertFalse(e.containsKey("answer"));
        assertFalse(e.containsKey("terminal"));
    }

    @Test
    public void answeredErasedAndBindTakeThePagesArguments() throws IOException {
        Map<String, Object> ok = json(bridge.answered("{\"id\":\"A\",\"answer\":{\"ions\":100,\"stamp\":true,\"full\":true},\"eraseId\":\"root\"}"));
        assertEquals(Boolean.TRUE, ok.get("ok"));
        assertEquals(Boolean.FALSE, json(bridge.answered("{\"id\":\"A\",\"answer\":{\"ions\":1,\"stamp\":false,\"full\":false},\"eraseId\":\"x\"}")).get("ok"));
        Map<?, ?> e = (Map<?, ?>) ((List<?>) json(bridge.snapshot()).get("entries")).get(0);
        assertEquals(1L, e.get("seq"));
        assertEquals(100L, ((Map<?, ?>) e.get("answer")).get("ions"));
        assertEquals("100", String.valueOf(((Number) layer.items.get("/mouthlife/ack/A").data.get("ions")).intValue()));

        assertEquals("C-root", "C-" + json(bridge.bindCapture("{\"token\":\"C\"}")).get("eraseId"));
        Map<String, Object> erased = json(bridge.erased(
            "{\"id\":\"e1\",\"superseded\":[\"root\"],\"cutoffMs\":1800000000000,\"upToN\":1,\"answers\":{\"A\":{\"ions\":75,\"stamp\":true,\"full\":true}},\"atOnce\":true}"));
        assertEquals("applied", erased.get("result"));
        assertEquals("agreed", json(bridge.erased("{\"id\":\"e1\",\"superseded\":[],\"cutoffMs\":1,\"answers\":{},\"atOnce\":false}")).get("result"));
        Map<String, Object> snap = json(bridge.snapshot());
        assertEquals("e1", snap.get("eraseId"));
        assertEquals(1_800_000_000_000L, ((Number) snap.get("cutoffMs")).longValue());
        e = (Map<?, ?>) ((List<?>) snap.get("entries")).get(0);
        assertEquals(Boolean.TRUE, e.get("terminal"));
        assertFalse(e.containsKey("record"));
        assertEquals(75L, ((Map<?, ?>) e.get("answer")).get("ions"));
    }

    @Test
    public void settingsArePushedFromThePagesValues() throws IOException {
        Map<String, Object> out = json(bridge.pushSettings("{\"rinse\":false,\"rinseSec\":30,\"lang\":\"zh-HK\",\"voice\":true}"));
        assertEquals(1_800_000_000.0, ((Number) out.get("rev")).doubleValue(), 0);
        Map<String, Object> item = layer.items.get("/mouthlife/settings").data;
        assertEquals("zh-HK", item.get("lang"));
        assertEquals(Boolean.FALSE, item.get("rinse"));
        assertEquals(30.0, ((Number) item.get("rinseSec")).doubleValue(), 0);
        // no language chosen: none sent (the watch then uses its own)
        bridge.pushSettings("{\"rinse\":true,\"rinseSec\":60}");
        assertFalse(layer.items.get("/mouthlife/settings").data.containsKey("lang"));
    }

    @Test
    public void malformedArgumentsAreRefusedAndChangeNothing() throws IOException {
        String[] bad = {
            "", "[]", "{\"id\":\"A\"}", "{\"id\":\"A\",\"answer\":{\"ions\":\"lots\",\"stamp\":true,\"full\":true},\"eraseId\":\"root\"}",
            "{\"id\":7,\"answer\":{\"ions\":1,\"stamp\":true,\"full\":true},\"eraseId\":\"root\"}",
            "{\"id\":\"A\",\"answer\":{\"ions\":1.5,\"stamp\":true,\"full\":true},\"eraseId\":\"root\"}",
        };
        for (String s : bad) {
            try {
                bridge.answered(s);
                fail("refused: " + s);
            } catch (IllegalArgumentException expected) {
                // the page's call is rejected
            }
        }
        try {
            bridge.erased("{\"id\":\"e1\",\"cutoffMs\":\"soon\",\"answers\":{},\"superseded\":[],\"atOnce\":true}");
            fail("refused: a cutoff that is not a number");
        } catch (IllegalArgumentException expected) {
            // nothing erased
        }
        try {
            bridge.pushSettings("{\"rinse\":\"yes\",\"rinseSec\":60}");
            fail("refused: rinse must be a boolean");
        } catch (IllegalArgumentException expected) {
            // nothing pushed
        }
        Map<String, Object> snap = json(bridge.snapshot());
        assertEquals("root", snap.get("eraseId"));
        assertTrue(!((Map<?, ?>) ((List<?>) snap.get("entries")).get(0)).containsKey("answer"));
    }
}
