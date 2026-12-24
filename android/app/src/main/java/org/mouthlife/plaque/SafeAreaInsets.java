package org.mouthlife.plaque;

import java.util.Locale;
import java.util.function.Consumer;

/** Keep the latest inset calculation across page loads. All callbacks run on the UI thread. */
final class SafeAreaInsets {
    private record Edges(int top, int right, int bottom, int left) {}

    private final Consumer<String> inject;
    private Edges latest;
    private boolean ready;

    SafeAreaInsets(Consumer<String> inject) {
        this.inject = inject;
    }

    void pageStarted() {
        ready = false;
    }

    void pageReady() {
        if (ready) return;
        ready = true;
        apply();
    }

    void update(int top, int right, int bottom, int left, float density) {
        // Match SystemBars' conversion from physical pixels to CSS pixels.
        Edges next = new Edges((int) (top / density), (int) (right / density), (int) (bottom / density), (int) (left / density));
        if (next.equals(latest)) return;
        latest = next;
        apply();
    }

    private void apply() {
        if (!ready || latest == null) return;
        // A navigation may start between scheduling and evaluating this script.
        inject.accept(String.format(Locale.ROOT, """
            (() => {
              const apply = () => {
                const root = document.documentElement;
                if (!root) return;
                root.style.setProperty("--safe-area-inset-top", "%dpx");
                root.style.setProperty("--safe-area-inset-right", "%dpx");
                root.style.setProperty("--safe-area-inset-bottom", "%dpx");
                root.style.setProperty("--safe-area-inset-left", "%dpx");
              };
              if (document.documentElement) apply();
              else document.addEventListener("DOMContentLoaded", apply, { once: true });
            })();
            """, latest.top(), latest.right(), latest.bottom(), latest.left()));
    }
}
