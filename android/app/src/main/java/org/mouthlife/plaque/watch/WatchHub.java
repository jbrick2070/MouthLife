package org.mouthlife.plaque.watch;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.util.Log;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The one process-wide watch journal and its queue (docs/wearos-plan.md §3.4 item 1), shared by the
 * listener service and the plugin. The journal lives in the app's no-backup files (the save is on this
 * phone only, as the save is); the queue is one background thread; the last settings revision sent is
 * kept in the app's preferences, apart from the save, so an erase never lowers it.
 */
public final class WatchHub {
    private static final String TAG = "MouthLifeWatch";
    private static final String PREFS = "mouthlife_watch";
    private static final String REV_KEY = "settingsRevBits";
    private static WatchHub instance;

    public final WatchSync sync;
    public final WatchBridge bridge;
    final PlayDataLayer layer;

    public static synchronized WatchHub get(Context context) {
        if (instance == null) instance = new WatchHub(context.getApplicationContext());
        return instance;
    }

    private WatchHub(Context app) {
        WatchSync.setWarnings(message -> Log.w(TAG, message));
        // debug builds only: each read, put and delete in the log, for the paired-emulator runs (W5b)
        if ((app.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WatchSync.setNotes(message -> Log.i(TAG, message));
        }
        File dir = new File(app.getNoBackupFilesDir(), "watch-journal");
        WatchJournal journal = new WatchJournal(new DurableFileStore(dir, AndroidDurability.INSTANCE));
        ExecutorService queue = Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "MouthLifeWatchQueue");
            t.setDaemon(true);
            return t;
        });
        layer = new PlayDataLayer(app);
        sync = new WatchSync(journal, layer, queue, () -> System.currentTimeMillis() / 1000.0, new PrefsRevisions(app));
        bridge = new WatchBridge(sync);
    }

    /** The settings revision, in preferences (written with commit: on the disk before the put). */
    private static final class PrefsRevisions implements WatchSync.Revisions {
        private final SharedPreferences prefs;

        PrefsRevisions(Context app) {
            prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        }

        @Override
        public double last() {
            return prefs.contains(REV_KEY) ? Double.longBitsToDouble(prefs.getLong(REV_KEY, 0)) : 0;
        }

        @Override
        public void save(double revision) {
            prefs.edit().putLong(REV_KEY, Double.doubleToRawLongBits(revision)).commit();
        }
    }
}
