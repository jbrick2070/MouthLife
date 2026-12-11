package org.mouthlife.plaque.watch;

import android.content.Context;
import android.net.Uri;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.DataClient;
import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataItemBuffer;
import com.google.android.gms.wearable.DataMap;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.PutDataRequest;
import com.google.android.gms.wearable.Wearable;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * The Wearable Data Layer itself (play-services-wearable, docs/wearos-plan.md §3.3), behind
 * {@link DataLayerPort}. Every call blocks (Tasks.await, with a timeout) and runs off the main thread:
 * on the serial queue or the listener service's thread. A phone without Play services or without a
 * watch fails each call, which the queue notes and the next reconcile retries; nothing is shown.
 * Puts are urgent (§3.3). An item's node is its URI's host: this phone's own items are the ones it
 * may delete, and only another node's brush items are appended.
 */
public final class PlayDataLayer implements DataLayerPort {
    private static final long TIMEOUT_SEC = 15;

    private final Context context;
    private volatile String localNode;

    public PlayDataLayer(Context context) {
        this.context = context.getApplicationContext();
    }

    private DataClient data() {
        return Wearable.getDataClient(context);
    }

    private <T> T await(Task<T> task) throws Exception {
        return Tasks.await(task, TIMEOUT_SEC, TimeUnit.SECONDS);
    }

    private String localNode() throws Exception {
        String id = localNode;
        if (id == null) {
            id = await(Wearable.getNodeClient(context).getLocalNode()).getId();
            localNode = id;
        }
        return id;
    }

    @Override
    public List<DataItemView> items(String pathPrefix) throws Exception {
        String self = localNode();
        Uri uri = new Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME).path(pathPrefix).build();
        DataItemBuffer buffer = await(data().getDataItems(uri, DataClient.FILTER_PREFIX));
        List<DataItemView> out = new ArrayList<>();
        try {
            for (DataItem item : buffer) {
                DataItemView view = view(item, self);
                if (view != null) out.add(view);
            }
        } finally {
            buffer.release();
        }
        return out;
    }

    @Override
    public void put(String path, Map<String, Object> data) throws Exception {
        PutDataMapRequest request = PutDataMapRequest.create(path);
        fill(request.getDataMap(), data);
        await(data().putDataItem(request.asPutDataRequest().setUrgent()));
    }

    @Override
    public void deleteOwn(String path) throws Exception {
        Uri uri = new Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME).authority(localNode()).path(path).build();
        await(data().deleteDataItems(uri, DataClient.FILTER_LITERAL));
    }

    /** The changed brush items of a DATA_CHANGED event, read before the buffer is released. */
    public List<DataItemView> changedBrushItems(DataEventBuffer events) throws Exception {
        String self = localNode();
        List<DataItemView> out = new ArrayList<>();
        for (DataEvent event : events) {
            if (event.getType() != DataEvent.TYPE_CHANGED) continue;
            DataItem item = event.getDataItem();
            String path = item.getUri().getPath();
            if (path == null || !path.startsWith(WatchWire.BRUSH_PREFIX)) continue;
            DataItemView view = view(item, self);
            if (view != null) out.add(view);
        }
        return out;
    }

    private static DataItemView view(DataItem item, String self) {
        Uri uri = item.getUri();
        String path = uri.getPath();
        if (path == null) return null;
        Map<String, Object> map;
        try {
            map = toMap(DataMapItem.fromDataItem(item).getDataMap());
        } catch (RuntimeException notADataMap) {
            return null;
        }
        return new DataItemView(path, !self.equals(uri.getHost()), map);
    }

    private static Map<String, Object> toMap(DataMap dataMap) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (String key : dataMap.keySet()) {
            Object v = dataMap.get(key);
            if (v instanceof String || v instanceof Boolean || v instanceof Number) m.put(key, v);
        }
        return m;
    }

    private static void fill(DataMap dataMap, Map<String, Object> data) {
        for (Map.Entry<String, Object> e : data.entrySet()) {
            Object v = e.getValue();
            String k = e.getKey();
            if (v instanceof String) dataMap.putString(k, (String) v);
            else if (v instanceof Boolean) dataMap.putBoolean(k, (Boolean) v);
            else if (v instanceof Integer) dataMap.putInt(k, (Integer) v);
            else if (v instanceof Long) dataMap.putLong(k, (Long) v);
            else if (v instanceof Number) dataMap.putDouble(k, ((Number) v).doubleValue());
        }
    }
}
