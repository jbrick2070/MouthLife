package org.mouthlife.plaque.watch;

import java.util.Map;

/** One Data Item as the phone's code reads it: its path, whether another node (a watch) put it, its map. */
public final class DataItemView {
    public final String path;
    public final boolean fromOtherNode;
    public final Map<String, Object> data;

    public DataItemView(String path, boolean fromOtherNode, Map<String, Object> data) {
        this.path = path;
        this.fromOtherNode = fromOtherNode;
        this.data = data;
    }
}
