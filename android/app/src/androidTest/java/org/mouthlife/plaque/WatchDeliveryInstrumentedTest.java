package org.mouthlife.plaque;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import android.content.Context;
import android.os.Bundle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.mouthlife.plaque.watch.AndroidDurability;
import org.mouthlife.plaque.watch.DataItemView;
import org.mouthlife.plaque.watch.DurableFileStore;
import org.mouthlife.plaque.watch.WatchHub;
import org.mouthlife.plaque.watch.WatchJournal;

/**
 * docs/wearos-plan.md §6.4 (slice W5b), on a phone emulator: a watch brush delivered while the
 * phone app's activity is dead is in the journal when the app is next launched, and that launch's
 * page finds it and answers it. Run only on the paired QA emulator, never a physical phone:
 *
 *   ANDROID_SERIAL=emulator-5556 ./gradlew :app:connectedDebugAndroidTest -PmouthlifeQaId=wearqa
 *
 * `am instrument` stops the app first, so each test starts in a process with no activity: the
 * journal on disk is all a "next launch" can know. The first test delivers through the listener
 * service's own entry ({@code WatchSync.received}, what {@code onDataChanged} calls once Play
 * services' event is read). The second takes a brush the real paired watch put while the app was
 * stopped (the run's id, `-Pandroid.testInstrumentationRunnerArguments.pairedBrushId=<id>`), and
 * is skipped without it.
 */
@RunWith(AndroidJUnit4.class)
public class WatchDeliveryInstrumentedTest {
    private static final long LAUNCH_ANSWER_TIMEOUT_MS = 60_000;

    private static Context app() {
        return InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationContext();
    }

    /** The journal as a new process reads it: a fresh instance over the file on disk. */
    private static Map<String, Object> entryOnDisk(String id) throws Exception {
        File dir = new File(app().getNoBackupFilesDir(), "watch-journal");
        WatchJournal fresh = new WatchJournal(new DurableFileStore(dir, AndroidDurability.INSTANCE));
        Map<String, Object> snapshot = fresh.snapshot();
        Object entries = snapshot.get("entries");
        if (!(entries instanceof List)) return null;
        for (Object o : (List<?>) entries) {
            if (o instanceof Map && id.equals(((Map<?, ?>) o).get("id"))) {
                @SuppressWarnings("unchecked")
                Map<String, Object> entry = (Map<String, Object>) o;
                return entry;
            }
        }
        return null;
    }

    private static void assertNoActivity() {
        AtomicBoolean none = new AtomicBoolean();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            boolean any = false;
            for (Stage stage : new Stage[] {Stage.PRE_ON_CREATE, Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED}) {
                any |= !ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage).isEmpty();
            }
            none.set(!any);
        });
        assertTrue("the phone app's activity must be dead for this test", none.get());
    }

    /** Launches MainActivity and waits until the page has answered the entry (journal on disk). */
    private static Map<String, Object> launchAndAwaitAnswer(String id) throws Exception {
        try (ActivityScenario<MainActivity> ignored = ActivityScenario.launch(MainActivity.class)) {
            long until = System.currentTimeMillis() + LAUNCH_ANSWER_TIMEOUT_MS;
            while (System.currentTimeMillis() < until) {
                Map<String, Object> entry = entryOnDisk(id);
                if (entry != null && entry.get("answer") != null) return entry;
                Thread.sleep(250);
            }
        }
        return entryOnDisk(id);
    }

    /** A finished watch brush as the watch puts it (Swift's dictionary, docs/wearos-plan.md §3.3). */
    private static Map<String, Object> watchRecord(String id, double atSec) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("kind", "brush");
        d.put("v", 1);
        d.put("id", id);
        d.put("brushed", 120.0);
        d.put("floss", "timed");
        d.put("rinse", "skipped");
        d.put("rinseOffered", true);
        d.put("at", atSec);
        d.put("brushAt", atSec - 120);
        return d;
    }

    @Test
    public void aRecordDeliveredWithTheActivityDeadIsInTheJournalAtTheNextLaunch() throws Exception {
        assertNoActivity();
        String id = "W5B-INSTR-" + UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
        double now = System.currentTimeMillis() / 1000.0;
        assertNull(entryOnDisk(id));

        // delivered as the listener service does it, with no activity and no page
        List<DataItemView> event = new ArrayList<>(Collections.singletonList(
            new DataItemView("/mouthlife/brush/" + id, true, watchRecord(id, now - 30))));
        WatchHub.get(app()).sync.received(event);
        assertNoActivity();

        // on disk, as received, before any launch
        Map<String, Object> received = entryOnDisk(id);
        assertNotNull("the delivered record is in the journal file", received);
        assertNull("nothing is paid without the page", received.get("answer"));
        assertNotNull("the whole record is kept until it is answered", received.get("record"));

        // the next launch finds it and answers it
        Map<String, Object> answered = launchAndAwaitAnswer(id);
        assertNotNull(answered);
        assertNotNull("the launch's page answered the delivered record", answered.get("answer"));
        assertEquals(received.get("n"), answered.get("n"));
    }

    @Test
    public void aBrushThePairedWatchPutWhileTheAppWasStoppedIsInTheJournalAtTheNextLaunch() throws Exception {
        Bundle args = InstrumentationRegistry.getArguments();
        String id = args.getString("pairedBrushId");
        assumeTrue("run with -Pandroid.testInstrumentationRunnerArguments.pairedBrushId=<id> after a watch brush", id != null && !id.isEmpty());
        assertNoActivity();

        Map<String, Object> received = entryOnDisk(id);
        assertNotNull("Play services woke the listener with the app stopped, and it appended " + id, received);

        Map<String, Object> answered = launchAndAwaitAnswer(id);
        assertNotNull(answered);
        assertNotNull("the launch's page answered the watch's brush", answered.get("answer"));
    }
}
