package org.mouthlife.plaque.watch;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * The Wearable Data Layer as the phone's code sees it, in memory: items by path, each from this
 * phone or from another node (a watch). Puts from this phone; deletes of this phone's items only.
 * A test can make the next calls fail.
 */
final class FakeDataLayer implements DataLayerPort {
    static final class Item {
        final boolean fromOtherNode;
        final Map<String, Object> data;

        Item(boolean fromOtherNode, Map<String, Object> data) {
            this.fromOtherNode = fromOtherNode;
            this.data = data;
        }
    }

    final TreeMap<String, Item> items = new TreeMap<>();
    final List<String> log = new ArrayList<>();
    int failPuts = 0;
    int failLists = 0;

    void fromWatch(String path, Map<String, Object> data) {
        items.put(path, new Item(true, new LinkedHashMap<>(data)));
    }

    void fromPhone(String path, Map<String, Object> data) {
        items.put(path, new Item(false, new LinkedHashMap<>(data)));
    }

    @Override
    public List<DataItemView> items(String pathPrefix) throws Exception {
        if (failLists > 0) {
            failLists--;
            throw new Exception("data layer unavailable");
        }
        List<DataItemView> out = new ArrayList<>();
        for (Map.Entry<String, Item> e : items.entrySet()) {
            if (!e.getKey().startsWith(pathPrefix)) continue;
            out.add(new DataItemView(e.getKey(), e.getValue().fromOtherNode, new LinkedHashMap<>(e.getValue().data)));
        }
        return out;
    }

    @Override
    public void put(String path, Map<String, Object> data) throws Exception {
        if (failPuts > 0) {
            failPuts--;
            log.add("put failed " + path);
            throw new Exception("put failed");
        }
        log.add("put " + path);
        items.put(path, new Item(false, new LinkedHashMap<>(data)));
    }

    @Override
    public void deleteOwn(String path) {
        Item item = items.get(path);
        log.add("delete " + path);
        if (item != null && !item.fromOtherNode) items.remove(path);
    }
}
