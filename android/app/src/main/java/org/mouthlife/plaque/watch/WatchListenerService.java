package org.mouthlife.plaque.watch;

import android.util.Log;
import com.google.android.gms.wearable.CapabilityInfo;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.WearableListenerService;
import java.util.List;

/**
 * Data Layer events while the app is closed (docs/wearos-plan.md §3.4 item 2): a watch's changed
 * brush item is validated and appended to the journal as received if its id is new. It pays nothing;
 * the page settles when it next runs (the `watchRecords` event, or its start). A change of the watch
 * app's capability (a watch comes in reach, or installs the app) runs the whole reconcile of §3.3.
 */
public final class WatchListenerService extends WearableListenerService {
    @Override
    public void onDataChanged(DataEventBuffer events) {
        WatchHub hub = WatchHub.get(this);
        List<DataItemView> items;
        try {
            items = hub.layer.changedBrushItems(events);
        } catch (Exception e) {
            Log.w("MouthLifeWatch", "brush event not read: " + e);
            hub.sync.reconcileSoon();
            return;
        }
        if (!items.isEmpty()) hub.sync.received(items);
    }

    @Override
    public void onCapabilityChanged(CapabilityInfo info) {
        if (!WatchWire.WATCH_CAPABILITY.equals(info.getName())) return;
        if (info.getNodes().isEmpty()) return;
        WatchHub.get(this).sync.reconcileSoon();
    }
}
