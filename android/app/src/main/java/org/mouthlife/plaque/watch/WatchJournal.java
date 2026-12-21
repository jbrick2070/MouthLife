package org.mouthlife.plaque.watch;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The phone's native watch journal (docs/wearos-plan.md §3.4 item 1; every rule and crash point in
 * docs/wearos-settlement-state-table.md §1-§3): what the watch sent, the answers given, the erase
 * boundary, the capture-token bindings of the kept copies. The TypeScript page settles against a
 * snapshot of it; nothing here pays, and nothing here originates an answer.
 *
 * Its rules are those of the reference model the state table was agreed against (`FakeJournal` in
 * tests/helpers/watchWorld.ts); tests/fixtures/watchJournal.json is replayed by both.
 *
 * - One process-wide instance, one lock: every append, answer, erase and binding is synchronized.
 * - Every change is a whole new file written durably ({@link Store}) before it counts: a failed write
 *   leaves the journal as it was and is reported. A change to the Data Layer (a put or delete of an
 *   ack) is handed out only after its write ({@link #takeOps()}).
 * - A file that does not read stops everything (every call but {@link #receive} throws
 *   {@link Unreadable}; {@code receive} appends nothing). It is never treated as empty and never
 *   overwritten; each call reads it again, so it works again once it reads.
 * - Seqs come from one journal-wide counter. Append numbers from another.
 * - Retirement: an answered entry 30 days after its {@code receivedAtSec} (not one received "in the
 *   future", after the phone's clock was set back), or the oldest answered entry while more than 200
 *   are held. Received and unresolved entries are never retired.
 */
public final class WatchJournal {
    /** Where the journal's text lives (a durable file on the phone; see {@link DurableFileStore}). */
    public interface Store {
        /** The text last written, or null when there is none yet. */
        String read() throws IOException;

        /** Replaces the text durably: when this returns, the new text is what the next read gets. */
        void write(String text) throws IOException;
    }

    /** The journal's file exists and does not read: nothing is settled or answered until it does. */
    public static final class Unreadable extends IOException {
        Unreadable(String why, Throwable cause) {
            super(why, cause);
        }
    }

    /** A change for the Data Layer, run on the serial queue, which reads the journal when it runs. */
    public static final class Op {
        public enum Kind { PUT_ACK, DELETE_ACK }

        public final Kind kind;
        public final String id;
        /** True only for duplicate-delivery / missing-ack repairs that can safely coalesce per ID. */
        public final boolean coalescible;

        Op(Kind kind, String id) {
            this(kind, id, false);
        }

        Op(Kind kind, String id, boolean coalescible) {
            this.kind = kind;
            this.id = id;
            this.coalescible = coalescible;
        }

        @Override
        public String toString() {
            return kind + " " + id;
        }
    }

    /** `watchErased` (state table §3.1). */
    public static final class EraseArgs {
        public final String id;
        public final List<String> superseded;
        public final double cutoffMs;
        /** The journal's last append number when the erasing page read it; null when it could not. */
        public final Long upToN;
        /** The save's stored answers for the journal's ids: they win over the journal's own. */
        public final Map<String, WatchWire.Answer> answers;
        /** Erase step 2: every entry present becomes terminal. A retry uses {@code upToN} or the date. */
        public final boolean atOnce;

        public EraseArgs(String id, List<String> superseded, double cutoffMs, Long upToN, Map<String, WatchWire.Answer> answers, boolean atOnce) {
            this.id = id;
            this.superseded = superseded;
            this.cutoffMs = cutoffMs;
            this.upToN = upToN;
            this.answers = answers;
            this.atOnce = atOnce;
        }
    }

    public static final String ROOT_ERASE_ID = "root";
    static final double RETAIN_SEC = 30 * 86_400;
    static final int RETAIN_COUNT = 200;
    static final int SEEN_MAX = 64;
    private static final int FILE_VERSION = 1;

    private static final class Entry {
        String id;
        long n;
        double receivedAtSec;
        Map<String, Object> record;
        WatchWire.Answer answer;
        Long seq;
        boolean terminal;
        boolean unresolved;

        Entry copy() {
            Entry e = new Entry();
            e.id = id;
            e.n = n;
            e.receivedAtSec = receivedAtSec;
            e.record = record == null ? null : new LinkedHashMap<>(record);
            e.answer = answer;
            e.seq = seq;
            e.terminal = terminal;
            e.unresolved = unresolved;
            return e;
        }
    }

    private static final class State {
        String eraseId = ROOT_ERASE_ID;
        List<String> seen = new ArrayList<>(Collections.singletonList(ROOT_ERASE_ID));
        double cutoffMs = 0;
        long appendN = 0;
        long seqN = 0;
        LinkedHashMap<String, String> bindings = new LinkedHashMap<>();
        LinkedHashMap<String, Entry> entries = new LinkedHashMap<>();

        State copy() {
            State s = new State();
            s.eraseId = eraseId;
            s.seen = new ArrayList<>(seen);
            s.cutoffMs = cutoffMs;
            s.appendN = appendN;
            s.seqN = seqN;
            s.bindings = new LinkedHashMap<>(bindings);
            for (Entry e : entries.values()) s.entries.put(e.id, e.copy());
            return s;
        }
    }

    private final Store store;
    private State state;
    private final List<Op> ops = new ArrayList<>();

    public WatchJournal(Store store) {
        this.store = store;
    }

    // ------------------------------------------------------------------ the operations

    /**
     * The listener service's and the plugin's enumeration (§3.3): appends each valid brush item from a
     * watch whose id is new; a known id with an answer gets its seq raised, once per call, so its ack
     * is put again (redelivery). A record dated at or before the cutoff is appended as an unresolved
     * terminal entry: no details, no ack. Returns how many were appended; an unreadable journal
     * appends nothing.
     */
    public synchronized int receive(List<DataItemView> items, double nowSec) {
        State s;
        try {
            s = loaded().copy();
        } catch (IOException unreadable) {
            return 0;
        }
        List<DataItemView> sorted = new ArrayList<>(items);
        // the model's order: by path, so append numbers come out the same on both sides
        Collections.sort(sorted, (a, b) -> a.path.compareTo(b.path));
        List<Op> next = new ArrayList<>();
        Set<String> raised = new LinkedHashSet<>();
        int appended = 0;
        boolean changed = false;
        for (DataItemView item : sorted) {
            if (!item.path.startsWith(WatchWire.BRUSH_PREFIX) || !item.fromOtherNode) continue;
            String id = item.path.substring(WatchWire.BRUSH_PREFIX.length());
            WatchWire.Record record = WatchWire.decodeRecord(item.data);
            if (record == null || !record.id.equals(id)) continue;
            Entry known = s.entries.get(id);
            if (known != null) {
                if (known.answer != null && raised.add(id)) {
                    known.seq = ++s.seqN;
                    next.add(new Op(Op.Kind.PUT_ACK, id, true));
                    changed = true;
                }
                continue;
            }
            Entry e = new Entry();
            e.id = id;
            e.n = ++s.appendN;
            e.receivedAtSec = nowSec;
            if (record.datedMs() <= s.cutoffMs) {
                e.terminal = true;
                e.unresolved = true;
            } else {
                e.record = plainRecord(item.data);
            }
            s.entries.put(id, e);
            appended++;
            changed = true;
        }
        changed |= retireByCount(s, next);
        if (!changed) return 0;
        try {
            commit(s, next);
        } catch (IOException failed) {
            // nothing appended: the item is still there, and the next enumeration finds it
            return 0;
        }
        return appended;
    }

    /** Retires answered entries 30 days after their receive time; returns the ack deletions it queued. */
    public synchronized List<Op> retireByAge(double nowSec) {
        State s;
        try {
            s = loaded().copy();
        } catch (IOException unreadable) {
            return Collections.emptyList();
        }
        List<Op> next = new ArrayList<>();
        for (Entry e : new ArrayList<>(s.entries.values())) {
            if (e.answer == null || e.unresolved) continue;
            if (e.receivedAtSec > nowSec) continue;
            if (nowSec - e.receivedAtSec >= RETAIN_SEC) {
                s.entries.remove(e.id);
                next.add(new Op(Op.Kind.DELETE_ACK, e.id));
            }
        }
        if (next.isEmpty()) return next;
        try {
            commit(s, next);
        } catch (IOException failed) {
            return Collections.emptyList();
        }
        return next;
    }

    /**
     * The phone's own acks against the journal, both ways (§3.3): for every entry with an answer, its
     * ack must exist with that seq (a missing or older one is put again); this phone's ack with no
     * entry is deleted. Another node's items are never touched.
     */
    public synchronized void ownAckReconcile(List<DataItemView> ackItems) {
        State s;
        try {
            s = loaded();
        } catch (IOException unreadable) {
            return;
        }
        Map<String, DataItemView> byPath = new LinkedHashMap<>();
        for (DataItemView item : ackItems) byPath.put(item.path, item);
        for (Entry e : s.entries.values()) {
            if (e.answer == null || e.seq == null) continue;
            DataItemView item = byPath.get(WatchWire.ACK_PREFIX + e.id);
            Long seq = item == null ? null : ackSeq(item.data);
            if (seq == null || seq < e.seq) ops.add(new Op(Op.Kind.PUT_ACK, e.id, true));
        }
        for (DataItemView item : ackItems) {
            if (!item.path.startsWith(WatchWire.ACK_PREFIX) || item.fromOtherNode) continue;
            String id = item.path.substring(WatchWire.ACK_PREFIX.length());
            if (!s.entries.containsKey(id)) ops.add(new Op(Op.Kind.DELETE_ACK, id));
        }
    }

    /** The header and every entry, in append order, as the page reads them. */
    public synchronized Map<String, Object> snapshot() throws IOException {
        State s = loaded();
        Map<String, Object> m = header(s);
        m.put("entries", entriesJson(s));
        return m;
    }

    /**
     * An answer from the page: refused (false) unless {@code eraseId} is the journal's current one and
     * the journal holds the id. Otherwise recorded under the next seq, durably, before its ack is put.
     */
    public synchronized boolean answered(String id, WatchWire.Answer answer, String eraseId) throws IOException {
        State current = loaded();
        if (!current.eraseId.equals(eraseId)) return false;
        if (!current.entries.containsKey(id)) return false;
        State s = current.copy();
        Entry e = s.entries.get(id);
        e.answer = answer;
        e.seq = ++s.seqN;
        e.unresolved = false;
        List<Op> next = new ArrayList<>();
        next.add(new Op(Op.Kind.PUT_ACK, id));
        retireByCount(s, next);
        commit(s, next);
        return true;
    }

    /** `watchErased`, idempotent on its id (state table §3.1): "applied", "agreed" or "superseded". */
    public synchronized String erased(EraseArgs args) throws IOException {
        State current = loaded();
        if (args.id.equals(current.eraseId)) return "agreed";
        if (current.seen.contains(args.id)) return "superseded";
        State s = current.copy();
        List<Op> next = new ArrayList<>();
        for (Entry e : new ArrayList<>(s.entries.values())) {
            if (e.terminal) continue;
            WatchWire.Record rec = e.record == null ? null : WatchWire.decodeRecord(e.record);
            Double dated = rec == null ? null : rec.datedMs();
            boolean inside = args.atOnce
                || (args.upToN != null && e.n <= args.upToN)
                || (dated != null && dated <= args.cutoffMs);
            if (!inside) continue;
            WatchWire.Answer answer = args.answers.containsKey(e.id) ? args.answers.get(e.id) : e.answer;
            Entry t = new Entry();
            t.id = e.id;
            t.n = e.n;
            t.receivedAtSec = e.receivedAtSec;
            t.terminal = true;
            if (answer != null) {
                boolean changed = !answer.equals(e.answer) || e.seq == null;
                t.answer = answer;
                t.seq = e.seq;
                if (changed) {
                    t.seq = ++s.seqN;
                    next.add(new Op(Op.Kind.PUT_ACK, e.id));
                }
            } else {
                t.unresolved = true;
            }
            s.entries.put(e.id, t);
        }
        s.cutoffMs = Math.max(s.cutoffMs, args.cutoffMs);
        s.eraseId = args.id;
        List<String> seen = new ArrayList<>();
        for (String id : s.seen) if (!args.superseded.contains(id) && !id.equals(args.id)) seen.add(id);
        for (String id : args.superseded) if (!id.equals(args.id)) seen.add(id);
        seen.add(args.id);
        List<String> rest = new ArrayList<>();
        for (String id : new LinkedHashSet<>(seen)) if (!id.equals(ROOT_ERASE_ID)) rest.add(id);
        List<String> kept = new ArrayList<>();
        kept.add(ROOT_ERASE_ID);
        kept.addAll(rest.subList(Math.max(0, rest.size() - (SEEN_MAX - 1)), rest.size()));
        s.seen = kept;
        commit(s, next);
        return "applied";
    }

    /** Binds a kept copy's capture token to the current erase id, once (§3.4); returns the bound id. */
    public synchronized String bindCapture(String token) throws IOException {
        State current = loaded();
        String bound = current.bindings.get(token);
        if (bound != null) return bound;
        State s = current.copy();
        s.bindings.put(token, s.eraseId);
        commit(s, Collections.emptyList());
        return s.eraseId;
    }

    // ------------------------------------------------------------------ for the serial queue

    /** The ack a put should write now: the journal's current answer and seq, or null (none, or unreadable). */
    public synchronized Map<String, Object> ackPayload(String id) {
        try {
            Entry e = loaded().entries.get(id);
            if (e == null || e.answer == null || e.seq == null) return null;
            return WatchWire.ackMap(id, e.answer, e.seq);
        } catch (IOException unreadable) {
            return null;
        }
    }

    /** Whether the journal holds {@code id}; an unreadable journal is taken to hold everything (delete nothing). */
    public synchronized boolean holds(String id) {
        try {
            return loaded().entries.containsKey(id);
        } catch (IOException unreadable) {
            return true;
        }
    }

    /** The Data Layer changes the last calls produced, in order, each handed out once. */
    public synchronized List<Op> takeOps() {
        List<Op> out = new ArrayList<>(ops);
        ops.clear();
        return out;
    }

    /** Drops what is in memory, so the next call reads the file (a new process; the desk tests' reload). */
    synchronized void forget() {
        state = null;
        ops.clear();
    }

    // ------------------------------------------------------------------ inside

    private boolean retireByCount(State s, List<Op> next) {
        boolean changed = false;
        while (s.entries.size() > RETAIN_COUNT) {
            Entry oldest = null;
            for (Entry e : s.entries.values()) {
                if (e.answer == null || e.unresolved) continue;
                if (oldest == null || e.n < oldest.n) oldest = e;
            }
            if (oldest == null) return changed;
            s.entries.remove(oldest.id);
            next.add(new Op(Op.Kind.DELETE_ACK, oldest.id));
            changed = true;
        }
        return changed;
    }

    private void commit(State s, List<Op> next) throws IOException {
        store.write(MiniJson.write(fileJson(s)));
        state = s;
        ops.addAll(next);
    }

    private State loaded() throws IOException {
        if (state != null) return state;
        String text;
        try {
            text = store.read();
        } catch (IOException e) {
            throw new Unreadable("the journal file does not read", e);
        }
        if (text == null) {
            state = new State();
            return state;
        }
        try {
            state = parseFile(text);
        } catch (RuntimeException e) {
            throw new Unreadable("the journal file does not parse", e);
        }
        return state;
    }

    /** A Data Item's map as the journal keeps it: strings, booleans and finite numbers only. */
    private static Map<String, Object> plainRecord(Map<String, Object> data) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : data.entrySet()) {
            Object v = e.getValue();
            if (v instanceof String || v instanceof Boolean) {
                out.put(e.getKey(), v);
            } else if (v instanceof Number) {
                double d = ((Number) v).doubleValue();
                if (Double.isNaN(d) || Double.isInfinite(d)) continue;
                boolean integral = v instanceof Integer || v instanceof Long || v instanceof Short || v instanceof Byte;
                out.put(e.getKey(), integral ? (Object) ((Number) v).longValue() : (Object) d);
            }
        }
        return out;
    }

    /** The seq an ack item carries (1 when absent, as Apple's answer), or null when it is not an ack. */
    private static Long ackSeq(Map<String, Object> d) {
        if (d == null || !"ack".equals(d.get("kind")) || !(d.get("id") instanceof String)) return null;
        Object ions = d.get("ions");
        if (!(ions instanceof Number)) return null;
        double i = ((Number) ions).doubleValue();
        if (Double.isNaN(i) || Double.isInfinite(i)) return null;
        Object seq = d.get("seq");
        if (seq instanceof Number) {
            double q = ((Number) seq).doubleValue();
            if (!Double.isNaN(q) && !Double.isInfinite(q) && Math.floor(q) == q && q >= 1) return (long) q;
        }
        return 1L;
    }

    private static Object number(double d) {
        if (Math.floor(d) == d && Math.abs(d) < 9.0e15) return (long) d;
        return d;
    }

    private static Map<String, Object> header(State s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("eraseId", s.eraseId);
        m.put("seenEraseIds", new ArrayList<>(s.seen));
        m.put("cutoffMs", number(s.cutoffMs));
        m.put("lastN", s.appendN);
        m.put("seqN", s.seqN);
        return m;
    }

    private static List<Object> entriesJson(State s) {
        List<Entry> sorted = new ArrayList<>(s.entries.values());
        Collections.sort(sorted, (a, b) -> Long.compare(a.n, b.n));
        List<Object> out = new ArrayList<>();
        for (Entry e : sorted) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", e.id);
            m.put("n", e.n);
            m.put("receivedAtSec", number(e.receivedAtSec));
            if (e.record != null) m.put("record", new LinkedHashMap<>(e.record));
            if (e.answer != null) m.put("answer", e.answer.toMap());
            if (e.seq != null) m.put("seq", e.seq);
            if (e.terminal) m.put("terminal", true);
            if (e.unresolved) m.put("unresolved", true);
            out.add(m);
        }
        return out;
    }

    private static Map<String, Object> fileJson(State s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("v", FILE_VERSION);
        m.put("eraseId", s.eraseId);
        m.put("seenEraseIds", new ArrayList<>(s.seen));
        m.put("cutoffMs", number(s.cutoffMs));
        m.put("appendN", s.appendN);
        m.put("seqN", s.seqN);
        m.put("bindings", new LinkedHashMap<>(s.bindings));
        m.put("entries", entriesJson(s));
        return m;
    }

    // a file that is not exactly what this writes is unreadable: never guessed at, never emptied

    private static State parseFile(String text) {
        Map<String, Object> m = map(MiniJson.parse(text));
        long v = whole(m.get("v"));
        if (v < 1) throw new IllegalArgumentException("journal version " + v);
        State s = new State();
        s.eraseId = str(m.get("eraseId"));
        s.seen = new ArrayList<>();
        for (Object o : list(m.get("seenEraseIds"))) s.seen.add(str(o));
        if (!s.seen.contains(ROOT_ERASE_ID)) throw new IllegalArgumentException("root missing from seenEraseIds");
        s.cutoffMs = finite(m.get("cutoffMs"));
        s.appendN = whole(m.get("appendN"));
        s.seqN = whole(m.get("seqN"));
        for (Map.Entry<String, Object> b : map(m.get("bindings")).entrySet()) s.bindings.put(b.getKey(), str(b.getValue()));
        for (Object o : list(m.get("entries"))) {
            Map<String, Object> em = map(o);
            Entry e = new Entry();
            e.id = str(em.get("id"));
            e.n = whole(em.get("n"));
            e.receivedAtSec = finite(em.get("receivedAtSec"));
            if (em.containsKey("record")) e.record = plainRecord(map(em.get("record")));
            if (em.containsKey("answer")) {
                Map<String, Object> a = map(em.get("answer"));
                e.answer = new WatchWire.Answer((int) whole(a.get("ions")), bool(a.get("stamp")), bool(a.get("full")));
            }
            if (em.containsKey("seq")) e.seq = whole(em.get("seq"));
            e.terminal = em.containsKey("terminal") && bool(em.get("terminal"));
            e.unresolved = em.containsKey("unresolved") && bool(em.get("unresolved"));
            if (s.entries.put(e.id, e) != null) throw new IllegalArgumentException("entry " + e.id + " twice");
        }
        return s;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) {
        if (!(o instanceof Map)) throw new IllegalArgumentException("expected an object");
        return (Map<String, Object>) o;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object o) {
        if (!(o instanceof List)) throw new IllegalArgumentException("expected a list");
        return (List<Object>) o;
    }

    private static String str(Object o) {
        if (!(o instanceof String)) throw new IllegalArgumentException("expected a string");
        return (String) o;
    }

    private static boolean bool(Object o) {
        if (!(o instanceof Boolean)) throw new IllegalArgumentException("expected a boolean");
        return (Boolean) o;
    }

    private static double finite(Object o) {
        if (!(o instanceof Number)) throw new IllegalArgumentException("expected a number");
        double d = ((Number) o).doubleValue();
        if (Double.isNaN(d) || Double.isInfinite(d)) throw new IllegalArgumentException("expected a finite number");
        return d;
    }

    private static long whole(Object o) {
        double d = finite(o);
        if (Math.floor(d) != d) throw new IllegalArgumentException("expected a whole number");
        return (long) d;
    }
}
