package org.mouthlife.plaque.watch;

import java.text.BreakIterator;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The watch wire contract on the phone's native side (docs/wearos-plan.md §3.3), the Java twin of
 * Swift's `WatchBrushRecord.init?(dictionary:)`, Kotlin's `WatchCodec.kt` and TypeScript's
 * `watchRecord.ts`, replayed against the same Swift-written vectors (tests/fixtures/watchRitual.json).
 * The journal decodes a record only to decide whether to append it and how it is dated; the page
 * decodes it again for paying. A map holds what a Data Item holds: String, Boolean and numbers.
 * Times are seconds since 1970 as doubles.
 */
public final class WatchWire {
    private WatchWire() {}

    public static final String BRUSH_PREFIX = "/mouthlife/brush/";
    public static final String ACK_PREFIX = "/mouthlife/ack/";
    public static final String SETTINGS_PATH = "/mouthlife/settings";
    /** The capability the phone app advertises, and the one the watch app does (§3.1). */
    public static final String PHONE_CAPABILITY = "mouthlife_phone";
    public static final String WATCH_CAPABILITY = "mouthlife_watch";

    private static final double BRUSH_SEC = 120;
    private static final int RECORD_ID_MAX = 64;

    /** What the journal needs of a record. */
    public static final class Record {
        public final String id;
        public final double brushedSec;
        public final double completedAtSec;
        /** When the brushing ended; null from an older watch or a value after `at`. */
        public final Double brushAtSec;

        Record(String id, double brushedSec, double completedAtSec, Double brushAtSec) {
            this.id = id;
            this.brushedSec = brushedSec;
            this.completedAtSec = completedAtSec;
            this.brushAtSec = brushAtSec;
        }

        /** The day the erase cutoff is tested against (`brushAt ?? at`), in milliseconds. */
        public double datedMs() {
            return (brushAtSec != null ? brushAtSec : completedAtSec) * 1000;
        }
    }

    /** An answer as the wire carries it. */
    public static final class Answer {
        public final int ions;
        public final boolean stamp;
        public final boolean full;

        public Answer(int ions, boolean stamp, boolean full) {
            this.ions = ions;
            this.stamp = stamp;
            this.full = full;
        }

        @Override
        public boolean equals(Object o) {
            if (!(o instanceof Answer)) return false;
            Answer a = (Answer) o;
            return a.ions == ions && a.stamp == stamp && a.full == full;
        }

        @Override
        public int hashCode() {
            return ions * 4 + (stamp ? 2 : 0) + (full ? 1 : 0);
        }

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("ions", (long) ions);
            m.put("stamp", stamp);
            m.put("full", full);
            return m;
        }
    }

    private static boolean isNumber(Object v) {
        return v instanceof Number;
    }

    /** A whole number, as Swift's `as? Int` reads an NSNumber. */
    private static Long wholeInt(Object v) {
        if (!isNumber(v)) return null;
        if (v instanceof Long || v instanceof Integer || v instanceof Short || v instanceof Byte) return ((Number) v).longValue();
        double d = ((Number) v).doubleValue();
        if (Double.isNaN(d) || Double.isInfinite(d) || Math.floor(d) != d) return null;
        return (long) d;
    }

    /** User-perceived characters, as Swift's `String.count`. */
    private static int characterCount(String s) {
        BreakIterator it = BreakIterator.getCharacterInstance();
        it.setText(s);
        int n = 0;
        while (it.next() != BreakIterator.DONE) n++;
        return n;
    }

    private static boolean outcome(Object v) {
        return "timed".equals(v) || "markedDone".equals(v) || "skipped".equals(v) || "notOffered".equals(v) || "pending".equals(v);
    }

    /** A record from a Data Item's map, or null when Swift's decoder would refuse it. */
    public static Record decodeRecord(Map<String, Object> d) {
        if (d == null || !"brush".equals(d.get("kind"))) return null;
        Long v = wholeInt(d.get("v"));
        if (v == null || v < 1) return null;
        Object idValue = d.get("id");
        if (!(idValue instanceof String)) return null;
        String id = (String) idValue;
        if (id.isEmpty() || characterCount(id) > RECORD_ID_MAX) return null;
        Object brushedValue = d.get("brushed");
        if (!isNumber(brushedValue)) return null;
        double brushed = ((Number) brushedValue).doubleValue();
        if (Double.isNaN(brushed) || Double.isInfinite(brushed)) return null;
        if (!outcome(d.get("floss")) || !outcome(d.get("rinse"))) return null;
        if (!(d.get("rinseOffered") instanceof Boolean)) return null;
        Object atValue = d.get("at");
        if (!isNumber(atValue)) return null;
        double at = ((Number) atValue).doubleValue();
        if (Double.isNaN(at) || Double.isInfinite(at)) return null;
        // a brushing end after the ritual ended, or not a number, is dropped; the record still counts
        Double brushAt = null;
        Object b = d.get("brushAt");
        if (isNumber(b)) {
            double x = ((Number) b).doubleValue();
            if (!Double.isNaN(x) && !Double.isInfinite(x) && x <= at) brushAt = x;
        }
        return new Record(id, Math.min(Math.max(0, brushed), BRUSH_SEC), at, brushAt);
    }

    /** The ack's map: the Apple dictionary, with `seq` only when it is above 1 (as Kotlin and TypeScript write it). */
    public static Map<String, Object> ackMap(String id, Answer a, long seq) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kind", "ack");
        d.put("id", id);
        d.put("ions", a.ions);
        d.put("stamp", a.stamp);
        d.put("full", a.full);
        if (seq > 1) d.put("seq", seq);
        return d;
    }

    /** The settings' map (Swift `WatchPhoneSettings.dictionary`): language and voice only when known. */
    public static Map<String, Object> settingsMap(boolean includeRinse, double rinseSec, String language, double revision, Boolean voice) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kind", "settings");
        d.put("rinse", includeRinse);
        d.put("rinseSec", rinseSec);
        d.put("rev", revision);
        if (language != null) d.put("lang", language);
        if (voice != null) d.put("voice", voice);
        return d;
    }

    /** Always above the last revision sent, and from the clock (Swift `nextRevision(after:now:)`). */
    public static double nextRevision(double after, double now) {
        double lastSent = Double.isNaN(after) || Double.isInfinite(after) ? 0 : after;
        return Math.max(lastSent + 1, Math.floor(now));
    }
}
