package org.mouthlife.plaque.watch;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What crosses the Capacitor bridge for the watch journal (docs/wearos-plan.md §3.4 item 3): one
 * JSON string in, one out, so the plugin methods only pass strings and every conversion is tested on
 * the desk. The page's port (`nativeWatchJournal` in src/engine/nativePlatform.ts) writes and reads
 * exactly these shapes. A malformed argument is refused with an IllegalArgumentException before
 * anything changes; a journal that cannot be read is an IOException (the page stops, §3.4).
 */
public final class WatchBridge {
    private final WatchSync sync;

    public WatchBridge(WatchSync sync) {
        this.sync = sync;
    }

    /** `{eraseId, seenEraseIds, cutoffMs, lastN, seqN, entries}`. */
    public String snapshot() throws IOException {
        return MiniJson.write(sync.snapshot());
    }

    /** `{id, answer:{ions,stamp,full}, eraseId}` → `{ok}`. */
    public String answered(String json) throws IOException {
        Map<String, Object> a = object(json);
        String id = string(a, "id");
        WatchWire.Answer answer = answer(a.get("answer"));
        String eraseId = string(a, "eraseId");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", sync.answered(id, answer, eraseId));
        return MiniJson.write(out);
    }

    /** `{id, superseded, cutoffMs, upToN?, answers, atOnce}` → `{result}` (applied, agreed or superseded). */
    public String erased(String json) throws IOException {
        Map<String, Object> a = object(json);
        String id = string(a, "id");
        Object sup = a.get("superseded");
        if (!(sup instanceof List)) throw new IllegalArgumentException("superseded must be a list");
        List<String> superseded = new ArrayList<>();
        for (Object o : (List<?>) sup) {
            if (!(o instanceof String)) throw new IllegalArgumentException("superseded holds erase ids");
            superseded.add((String) o);
        }
        double cutoffMs = finite(a.get("cutoffMs"), "cutoffMs");
        Long upToN = null;
        if (a.containsKey("upToN") && a.get("upToN") != null) upToN = whole(a.get("upToN"), "upToN");
        Object ans = a.get("answers");
        if (!(ans instanceof Map)) throw new IllegalArgumentException("answers must be an object");
        Map<String, WatchWire.Answer> answers = new LinkedHashMap<>();
        for (Map.Entry<?, ?> e : ((Map<?, ?>) ans).entrySet()) answers.put(String.valueOf(e.getKey()), answer(e.getValue()));
        Object atOnce = a.get("atOnce");
        if (!(atOnce instanceof Boolean)) throw new IllegalArgumentException("atOnce must be a boolean");
        String result = sync.erased(new WatchJournal.EraseArgs(id, superseded, cutoffMs, upToN, answers, (Boolean) atOnce));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("result", result);
        return MiniJson.write(out);
    }

    /** `{token}` → `{eraseId}`: the erase id the token is bound to. */
    public String bindCapture(String json) throws IOException {
        Map<String, Object> a = object(json);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("eraseId", sync.bindCapture(string(a, "token")));
        return MiniJson.write(out);
    }

    /** `{rinse, rinseSec, lang?, voice?}` → `{rev}`. */
    public String pushSettings(String json) {
        Map<String, Object> a = object(json);
        Object rinse = a.get("rinse");
        if (!(rinse instanceof Boolean)) throw new IllegalArgumentException("rinse must be a boolean");
        double rinseSec = finite(a.get("rinseSec"), "rinseSec");
        Object lang = a.get("lang");
        if (lang != null && !(lang instanceof String)) throw new IllegalArgumentException("lang must be a string");
        Object voice = a.get("voice");
        if (voice != null && !(voice instanceof Boolean)) throw new IllegalArgumentException("voice must be a boolean");
        double rev = sync.pushSettings((Boolean) rinse, rinseSec, (String) lang, (Boolean) voice);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rev", rev);
        return MiniJson.write(out);
    }

    // ------------------------------------------------------------------ argument checks

    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(String json) {
        Object v = MiniJson.parse(json);
        if (!(v instanceof Map)) throw new IllegalArgumentException("arguments must be an object");
        return (Map<String, Object>) v;
    }

    private static String string(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (!(v instanceof String)) throw new IllegalArgumentException(key + " must be a string");
        return (String) v;
    }

    private static double finite(Object v, String key) {
        if (!(v instanceof Number)) throw new IllegalArgumentException(key + " must be a number");
        double d = ((Number) v).doubleValue();
        if (Double.isNaN(d) || Double.isInfinite(d)) throw new IllegalArgumentException(key + " must be finite");
        return d;
    }

    private static long whole(Object v, String key) {
        double d = finite(v, key);
        if (Math.floor(d) != d) throw new IllegalArgumentException(key + " must be a whole number");
        return (long) d;
    }

    private static WatchWire.Answer answer(Object v) {
        if (!(v instanceof Map)) throw new IllegalArgumentException("answer must be an object");
        Map<?, ?> m = (Map<?, ?>) v;
        long ions = whole(m.get("ions"), "ions");
        if (ions < 0 || ions > Integer.MAX_VALUE) throw new IllegalArgumentException("ions out of range");
        Object stamp = m.get("stamp");
        Object full = m.get("full");
        if (!(stamp instanceof Boolean) || !(full instanceof Boolean)) throw new IllegalArgumentException("stamp and full must be booleans");
        return new WatchWire.Answer((int) ions, (Boolean) stamp, (Boolean) full);
    }
}
