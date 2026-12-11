package org.mouthlife.plaque.watch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/** The journal's JSON: exact doubles both ways, whole numbers as Long, nothing it cannot read back. */
public class MiniJsonTest {
    @Test
    public void readsAndWritesWhatTheJournalHolds() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("s", "a \"quoted\"\n\té中🦷 \\ /");
        m.put("t", true);
        m.put("f", false);
        m.put("n", null);
        m.put("l", 1_800_000_000_000L);
        m.put("i", 7);
        m.put("d", 1_799_999_400.125);
        m.put("small", 1e-7);
        m.put("list", Arrays.asList(1L, "two", 3.5));
        String text = MiniJson.write(m);
        @SuppressWarnings("unchecked")
        Map<String, Object> back = (Map<String, Object>) MiniJson.parse(text);
        assertEquals(m.get("s"), back.get("s"));
        assertEquals(true, back.get("t"));
        assertEquals(false, back.get("f"));
        assertEquals(null, back.get("n"));
        assertEquals(1_800_000_000_000L, back.get("l"));
        assertEquals(7L, back.get("i"));
        assertEquals(1_799_999_400.125, (Double) back.get("d"), 0);
        assertEquals(1e-7, (Double) back.get("small"), 0);
        assertEquals(Arrays.asList(1L, "two", 3.5), back.get("list"));
        assertEquals(m.keySet(), back.keySet());
    }

    @Test
    public void readsWhatJavaScriptWrites() {
        Object v = MiniJson.parse(" {\"a\": [1, 2.5e3, -0.5, 1E2], \"b\": {\"c\": \"\\u00e9\\ud83e\\uddb7\"}} ");
        @SuppressWarnings("unchecked")
        Map<String, Object> m = (Map<String, Object>) v;
        assertEquals(Arrays.asList(1L, 2500.0, -0.5, 100.0), m.get("a"));
        assertEquals("é🦷", ((Map<?, ?>) m.get("b")).get("c"));
    }

    @Test
    public void refusesWhatIsNotJson() {
        List<String> bad = Arrays.asList("", "{", "{\"a\":}", "[1,]", "{\"a\":1} x", "nul", "\"open", "{'a':1}", "01", "NaN", "{\"a\" 1}");
        for (String s : bad) {
            try {
                MiniJson.parse(s);
                fail("refused: " + s);
            } catch (IllegalArgumentException expected) {
                // unreadable
            }
        }
        try {
            MiniJson.write(Double.NaN);
            fail("NaN is not JSON");
        } catch (IllegalArgumentException expected) {
            // never written
        }
    }
}
