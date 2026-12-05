package org.mouthlife.plaque.watch;

import java.util.List;
import java.util.Map;

/**
 * The Wearable Data Layer as the phone uses it (docs/wearos-plan.md §3.3), behind a small interface so
 * the desk tests drive the journal and its queue with a fake. Every call blocks and is made off the
 * main thread (the serial queue, the listener service's thread). {@link PlayDataLayer} is the real one.
 */
public interface DataLayerPort {
    /** Every item whose path starts with {@code pathPrefix}, from this phone and from other nodes. */
    List<DataItemView> items(String pathPrefix) throws Exception;

    /** Puts (creates or replaces) this phone's item at {@code path}, urgently. */
    void put(String path, Map<String, Object> data) throws Exception;

    /** Deletes this phone's own item at {@code path} (never another node's). */
    void deleteOwn(String path) throws Exception;
}
