package org.mouthlife.plaque;

import android.app.Activity;
import android.content.Context;
import android.graphics.Rect;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import androidx.core.util.Consumer;
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter;
import androidx.window.layout.DisplayFeature;
import androidx.window.layout.FoldingFeature;
import androidx.window.layout.WindowInfoTracker;
import androidx.window.layout.WindowLayoutInfo;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * Foldable / dual-screen bridge (Phase 2, docs/android-plan.md §4):
 * - Observes Jetpack WindowManager's {@link FoldingFeature} so flat unfolded inner screens (where
 *   WebView's CSS Viewport Segments reports only 1 segment) and half-open Tabletop postures both
 *   deliver exact CSS-pixel crease bounds to TypeScript {@code DuoSplit}.
 * - Optionally observes {@link Sensor#TYPE_HINGE_ANGLE} (API 30+, zero permissions) while resumed
 *   so Home's 3D upper jaw can follow a partly open hinge ({@code DuoHingeMouth}).
 */
public final class FoldBridge {

    public static final class FoldSpec {
        public final double x;
        public final double y;
        public final double width;
        public final double height;
        public final String state;
        public final String orientation;

        public FoldSpec(double x, double y, double width, double height, String state, String orientation) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
            this.state = state;
            this.orientation = orientation;
        }

        private static long q(double v) {
            return Math.round(v * 2.0); // 0.5 CSS px quantization avoids float jitter
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof FoldSpec other)) return false;
            return q(x) == q(other.x)
                && q(y) == q(other.y)
                && q(width) == q(other.width)
                && q(height) == q(other.height)
                && Objects.equals(state, other.state)
                && Objects.equals(orientation, other.orientation);
        }

        @Override
        public int hashCode() {
            return Objects.hash(q(x), q(y), q(width), q(height), state, orientation);
        }
    }

    public static final class Snapshot {
        public final List<FoldSpec> folds;
        public final Double hingeAngle;
        public final long revision;

        public Snapshot(List<FoldSpec> folds, Double hingeAngle, long revision) {
            this.folds = folds;
            this.hingeAngle = hingeAngle;
            this.revision = revision;
        }
    }

    public interface Listener {
        void onFoldStateChanged(Snapshot snapshot);
    }

    /** Converts physical window-pixel bounds to CSS-pixel {@link FoldSpec}. */
    public static FoldSpec toCssFoldSpec(
        int leftPx,
        int topPx,
        int rightPx,
        int bottomPx,
        float density,
        String state,
        String orientation
    ) {
        double d = (density > 0f && Float.isFinite(density)) ? (double) density : 1.0;
        return new FoldSpec(
            leftPx / d,
            topPx / d,
            Math.max(0, rightPx - leftPx) / d,
            Math.max(0, bottomPx - topPx) / d,
            state,
            orientation
        );
    }

    /** True when two hinge readings differ enough (>= 0.75 deg) to cross the JS bridge. */
    public static boolean hingeChangedSignificantly(Double prev, Double next) {
        if (prev == null && next == null) return false;
        if (prev == null || next == null) return true;
        return Math.abs(prev - next) >= 0.75;
    }

    public static JSObject toJsObject(Snapshot snap) {
        JSArray arr = new JSArray();
        for (FoldSpec f : snap.folds) {
            JSObject item = new JSObject();
            item.put("x", f.x);
            item.put("y", f.y);
            item.put("width", f.width);
            item.put("height", f.height);
            item.put("state", f.state);
            item.put("orientation", f.orientation);
            arr.put(item);
        }
        JSObject out = new JSObject();
        out.put("folds", arr);
        if (snap.hingeAngle != null) {
            out.put("hingeAngle", snap.hingeAngle);
        } else {
            out.put("hingeAngle", JSObject.NULL);
        }
        out.put("revision", snap.revision);
        return out;
    }

    private List<FoldSpec> currentFolds = Collections.emptyList();
    private Double currentHingeAngle = null;
    private long revision = 0;

    private WindowInfoTrackerCallbackAdapter windowAdapter;
    private Consumer<WindowLayoutInfo> layoutConsumer;
    private SensorManager sensorManager;
    private SensorEventListener hingeListener;
    private Listener listener;

    public synchronized void setListener(Listener listener) {
        this.listener = listener;
    }

    public void start(Activity activity) {
        if (activity == null || activity.isFinishing()) return;
        stop();

        WindowInfoTracker tracker = WindowInfoTracker.getOrCreate(activity);
        windowAdapter = new WindowInfoTrackerCallbackAdapter(tracker);
        layoutConsumer = info -> onWindowLayoutInfo(activity, info);
        windowAdapter.addWindowLayoutInfoListener(
            activity,
            ContextCompat.getMainExecutor(activity),
            layoutConsumer
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Object svc = activity.getSystemService(Context.SENSOR_SERVICE);
            if (svc instanceof SensorManager sm) {
                Sensor sensor = sm.getDefaultSensor(Sensor.TYPE_HINGE_ANGLE);
                if (sensor != null) {
                    sensorManager = sm;
                    hingeListener = new SensorEventListener() {
                        @Override
                        public void onSensorChanged(SensorEvent event) {
                            if (event != null && event.values != null && event.values.length > 0) {
                                float deg = event.values[0];
                                if (Float.isFinite(deg)) {
                                    updateHingeAngle((double) deg);
                                }
                            }
                        }

                        @Override
                        public void onAccuracyChanged(Sensor s, int accuracy) {}
                    };
                    sm.registerListener(hingeListener, sensor, SensorManager.SENSOR_DELAY_UI);
                }
            }
        }
    }

    public void stop() {
        if (windowAdapter != null && layoutConsumer != null) {
            try {
                windowAdapter.removeWindowLayoutInfoListener(layoutConsumer);
            } catch (Exception ignored) {}
        }
        windowAdapter = null;
        layoutConsumer = null;

        if (sensorManager != null && hingeListener != null) {
            try {
                sensorManager.unregisterListener(hingeListener);
            } catch (Exception ignored) {}
        }
        sensorManager = null;
        hingeListener = null;
    }

    private void onWindowLayoutInfo(Activity activity, WindowLayoutInfo info) {
        if (info == null || activity == null) return;
        float density = activity.getResources().getDisplayMetrics().density;
        List<FoldSpec> next = new ArrayList<>();
        for (DisplayFeature feature : info.getDisplayFeatures()) {
            if (feature instanceof FoldingFeature fold) {
                Rect b = fold.getBounds();
                String state = FoldingFeature.State.HALF_OPENED.equals(fold.getState())
                    ? "HALF_OPENED"
                    : "FLAT";
                String orientation = FoldingFeature.Orientation.VERTICAL.equals(fold.getOrientation())
                    ? "VERTICAL"
                    : "HORIZONTAL";
                next.add(toCssFoldSpec(b.left, b.top, b.right, b.bottom, density, state, orientation));
            }
        }
        updateFolds(next);
    }

    public void updateFolds(List<FoldSpec> nextFolds) {
        List<FoldSpec> safeNext = nextFolds == null
            ? Collections.emptyList()
            : Collections.unmodifiableList(new ArrayList<>(nextFolds));
        Snapshot snap = null;
        Listener target = null;
        synchronized (this) {
            if (!currentFolds.equals(safeNext)) {
                currentFolds = safeNext;
                revision++;
                snap = snapshotLocked();
                target = listener;
            }
        }
        if (snap != null && target != null) {
            target.onFoldStateChanged(snap);
        }
    }

    public void updateHingeAngle(Double nextDegrees) {
        Double clamped = (nextDegrees != null && Double.isFinite(nextDegrees))
            ? Math.max(0.0, Math.min(180.0, nextDegrees))
            : null;
        Snapshot snap = null;
        Listener target = null;
        synchronized (this) {
            if (hingeChangedSignificantly(currentHingeAngle, clamped)) {
                currentHingeAngle = clamped;
                revision++;
                snap = snapshotLocked();
                target = listener;
            }
        }
        if (snap != null && target != null) {
            target.onFoldStateChanged(snap);
        }
    }

    public synchronized Snapshot snapshot() {
        return snapshotLocked();
    }

    private Snapshot snapshotLocked() {
        return new Snapshot(currentFolds, currentHingeAngle, revision);
    }
}
