package org.mouthlife.plaque.watch;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executor;

/**
 * The phone's end of the watch transport (docs/wearos-plan.md §3.3, §3.4): the journal, the Data
 * Layer behind {@link DataLayerPort}, and the one serial queue every Data Layer put and delete runs
 * on. A put carries no captured answer: when it runs it reads the journal's current answer and seq,
 * so a late put can never replace a newer answer (state table N16). The queue lives in memory; what a
 * process death loses is mended by the next {@link #reconcile()} (own acks both ways).
 *
 * Reconcile runs at every start of the app (the plugin), on its return to the front, and when the
 * watch's capability changes (the listener service); a single changed brush item arrives through
 * {@link #received}. Neither pays anything: the page is told that records are waiting, and settles.
 */
public final class WatchSync {
    /** Where a failed Data Layer call is noted (Android's log on the phone; nothing on the desk). */
    public interface Warnings {
        void warn(String message);
    }

    private static volatile Warnings warnings = message -> {};

    public static void setWarnings(Warnings w) {
        warnings = w;
    }

    private static void warn(String message) {
        warnings.warn(message);
    }

    /** What the queue did (debug builds only: Android's log; nothing in a release build or on the desk). */
    private static volatile Warnings notes = message -> {};

    public static void setNotes(Warnings n) {
        notes = n;
    }

    private static void note(String message) {
        notes.warn(message);
    }

    /** The phone's clock, in seconds since 1970. */
    public interface Clock {
        double nowSec();
    }

    /** Where the last settings revision sent is kept (it survives an erase: the watch must accept the reset settings). */
    public interface Revisions {
        double last();

        void save(double revision);
    }

    /** Told when new records are in the journal (the plugin's `watchRecords` event). */
    public interface Listener {
        void recordsChanged();
    }

    /** Revisions in memory (desk tests). */
    public static final class MemoryRevisions implements Revisions {
        private double last = 0;

        @Override
        public synchronized double last() {
            return last;
        }

        @Override
        public synchronized void save(double revision) {
            last = revision;
        }
    }

    private static final class QueueOp {
        final WatchJournal.Op journalOp;
        final boolean settings;

        QueueOp(WatchJournal.Op journalOp, boolean settings) {
            this.journalOp = journalOp;
            this.settings = settings;
        }
    }

    private final WatchJournal journal;
    private final DataLayerPort layer;
    private final Executor executor;
    private final Clock clock;
    private final Revisions revisions;
    private final List<Listener> listeners = new CopyOnWriteArrayList<>();

    private final Object queueLock = new Object();
    private final Deque<QueueOp> queue = new ArrayDeque<>();
    private final Set<String> queuedRepairs = new LinkedHashSet<>();
    private boolean drainScheduled = false;
    private boolean held = false;
    /** A put that has read the journal and not yet written (the desk tests' N16 a). */
    private String pendingId = null;
    private Map<String, Object> pendingData = null;

    private final Object settingsLock = new Object();
    private Map<String, Object> latestSettings = null;
    private boolean settingsUnsent = false;

    /**
     * @param executor runs the queue, one task at a time, off the main thread (a single-thread
     *     executor on the phone; the desk tests run it by hand)
     */
    public WatchSync(WatchJournal journal, DataLayerPort layer, Executor executor, Clock clock, Revisions revisions) {
        this.journal = journal;
        this.layer = layer;
        this.executor = executor;
        this.clock = clock;
        this.revisions = revisions;
    }

    public void addListener(Listener l) {
        listeners.add(l);
    }

    public void removeListener(Listener l) {
        listeners.remove(l);
    }

    // ------------------------------------------------------------------ reconcile (§3.3)

    /** The whole pass: every watch brush item, retirement by age, this phone's own acks. */
    public void reconcile() {
        receive();
        retire();
        ownAcks();
        synchronized (settingsLock) {
            if (settingsUnsent && latestSettings != null) enqueue(new QueueOp(null, true));
        }
    }

    /** {@link #reconcile()} on the queue's thread (from the main thread: the plugin's start and return). */
    public void reconcileSoon() {
        executor.execute(this::reconcile);
    }

    /** Appends every brush item a watch has put (and raises the seq of each already answered). */
    public void receive() {
        List<DataItemView> items;
        try {
            items = layer.items(WatchWire.BRUSH_PREFIX);
        } catch (Exception e) {
            warn("brush items not read: " + e);
            return;
        }
        received(items);
    }

    /** Brush items from a DATA_CHANGED event (or an enumeration): appended, then the page is told. */
    public void received(List<DataItemView> items) {
        int appended = journal.receive(items, clock.nowSec());
        note("brush items: " + items.size() + " read, " + appended + " appended (" + Thread.currentThread().getName() + ")");
        flushOps();
        if (appended > 0) {
            for (Listener l : listeners) l.recordsChanged();
        }
    }

    public void retire() {
        journal.retireByAge(clock.nowSec());
        flushOps();
    }

    public void ownAcks() {
        List<DataItemView> acks;
        try {
            acks = layer.items(WatchWire.ACK_PREFIX);
        } catch (Exception e) {
            warn("ack items not read: " + e);
            return;
        }
        journal.ownAckReconcile(acks);
        flushOps();
    }

    // ------------------------------------------------------------------ the page's calls

    public Map<String, Object> snapshot() throws IOException {
        return journal.snapshot();
    }

    public boolean answered(String id, WatchWire.Answer answer, String eraseId) throws IOException {
        boolean ok = journal.answered(id, answer, eraseId);
        flushOps();
        return ok;
    }

    public String erased(WatchJournal.EraseArgs args) throws IOException {
        String result = journal.erased(args);
        flushOps();
        return result;
    }

    public String bindCapture(String token) throws IOException {
        return journal.bindCapture(token);
    }

    /**
     * The phone's settings for the watch (Swift `pushWatchSettings`): one item, latest wins, under a
     * revision always above the last one sent. Returns the revision.
     */
    public double pushSettings(boolean includeRinse, double rinseSec, String language, Boolean voice) {
        double rev;
        synchronized (settingsLock) {
            rev = WatchWire.nextRevision(revisions.last(), clock.nowSec());
            revisions.save(rev);
            latestSettings = WatchWire.settingsMap(includeRinse, rinseSec, language, rev, voice);
            settingsUnsent = true;
        }
        enqueue(new QueueOp(null, true));
        return rev;
    }

    // ------------------------------------------------------------------ the serial queue

    private void flushOps() {
        for (WatchJournal.Op op : journal.takeOps()) enqueue(new QueueOp(op, false));
    }

    private void enqueue(QueueOp op) {
        boolean schedule = false;
        synchronized (queueLock) {
            if (!op.settings && op.journalOp != null) {
                if (op.journalOp.kind == WatchJournal.Op.Kind.PUT_ACK && op.journalOp.coalescible) {
                    if (!queuedRepairs.add(op.journalOp.id)) return;
                } else {
                    // Explicit answer/correction or delete acts as a barrier for future repairs of this ID.
                    queuedRepairs.remove(op.journalOp.id);
                }
            }
            queue.addLast(op);
            if (!drainScheduled) {
                drainScheduled = true;
                schedule = true;
            }
        }
        if (schedule) {
            try {
                executor.execute(this::runQueue);
            } catch (RuntimeException e) {
                synchronized (queueLock) {
                    drainScheduled = false;
                }
                throw e;
            }
        }
    }

    /** Runs the waiting puts and deletes, in order, until none is left (or the queue is held). */
    public void runQueue() {
        boolean finishedCleanly = false;
        try {
            while (true) {
                QueueOp op;
                String writeId = null;
                Map<String, Object> writeData = null;
                synchronized (queueLock) {
                    if (held) {
                        drainScheduled = false;
                        finishedCleanly = true;
                        return;
                    }
                    if (pendingId != null) {
                        writeId = pendingId;
                        writeData = pendingData;
                        pendingId = null;
                        pendingData = null;
                    }
                    op = writeId == null ? queue.pollFirst() : null;
                    if (writeId == null && op == null) {
                        drainScheduled = false;
                        finishedCleanly = true;
                        return;
                    }
                    // Release the coalescing marker on dequeue (before reading journal.ackPayload) so
                    // a repair requested during an in-flight write can queue a successor.
                    if (op != null && !op.settings && op.journalOp != null && op.journalOp.coalescible) {
                        queuedRepairs.remove(op.journalOp.id);
                    }
                }
                if (writeId != null) {
                    putAck(writeId, writeData);
                    continue;
                }
                run(op);
            }
        } finally {
            if (!finishedCleanly) {
                synchronized (queueLock) {
                    drainScheduled = false;
                }
            }
        }
    }

    private void run(QueueOp op) {
        if (op.settings) {
            Map<String, Object> data;
            synchronized (settingsLock) {
                data = latestSettings;
                if (data == null || !settingsUnsent) return;
                settingsUnsent = false;
            }
            try {
                layer.put(WatchWire.SETTINGS_PATH, data);
                note("settings put, rev " + data.get("rev"));
            } catch (Exception e) {
                warn("settings not put: " + e);
                synchronized (settingsLock) {
                    if (latestSettings == data) settingsUnsent = true;
                }
            }
            return;
        }
        String id = op.journalOp.id;
        if (op.journalOp.kind == WatchJournal.Op.Kind.PUT_ACK) {
            // read when it runs: the journal's answer and seq now, never a captured one
            putAck(id, journal.ackPayload(id));
        } else if (!journal.holds(id)) {
            try {
                layer.deleteOwn(WatchWire.ACK_PREFIX + id);
                note("ack deleted " + id);
            } catch (Exception e) {
                warn("ack not deleted: " + e);
            }
        }
    }

    private void putAck(String id, Map<String, Object> data) {
        if (data == null) return;
        try {
            layer.put(WatchWire.ACK_PREFIX + id, data);
            note("ack put " + id + " seq " + data.get("seq") + " ions " + data.get("ions"));
        } catch (Exception e) {
            // mended by the next reconcile: a missing or older ack is put again
            warn("ack not put: " + e);
        }
    }

    // ------------------------------------------------------------------ desk-test hooks

    void holdQueue(boolean hold) {
        synchronized (queueLock) {
            held = hold;
        }
    }

    /** The first waiting put reads the journal and stops before writing (state table N16 a). */
    void stepRead() {
        synchronized (queueLock) {
            QueueOp op = queue.peekFirst();
            if (op == null || op.settings || op.journalOp.kind != WatchJournal.Op.Kind.PUT_ACK) {
                throw new IllegalStateException("no put waiting");
            }
            queue.pollFirst();
            if (op.journalOp.coalescible) queuedRepairs.remove(op.journalOp.id);
            pendingId = op.journalOp.id;
            pendingData = journal.ackPayload(pendingId);
        }
    }

    /** The process ends: whatever waited in memory is gone. */
    void dropQueue() {
        synchronized (queueLock) {
            queue.clear();
            queuedRepairs.clear();
            drainScheduled = false;
            pendingId = null;
            pendingData = null;
        }
    }
}
