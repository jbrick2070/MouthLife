package org.mouthlife.plaque;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

public class FoldBridgeTest {

    @Test
    public void convertsPhysicalWindowPixelsToCssPixels() {
        FoldBridge.FoldSpec spec = FoldBridge.toCssFoldSpec(
            1104, 0, 1104, 1840, 2.5f, "FLAT", "VERTICAL"
        );
        assertEquals(441.6, spec.x, 1e-6);
        assertEquals(0.0, spec.y, 1e-6);
        assertEquals(0.0, spec.width, 1e-6);
        assertEquals(736.0, spec.height, 1e-6);
        assertEquals("FLAT", spec.state);
        assertEquals("VERTICAL", spec.orientation);
    }

    @Test
    public void deduplicatesIdenticalFoldsAndThrottlesTinyHingeJitter() {
        FoldBridge bridge = new FoldBridge();
        AtomicInteger emissions = new AtomicInteger();
        bridge.setListener(snap -> emissions.incrementAndGet());

        assertEquals(0L, bridge.snapshot().revision);
        assertTrue(bridge.snapshot().folds.isEmpty());
        assertNull(bridge.snapshot().hingeAngle);

        FoldBridge.FoldSpec book = FoldBridge.toCssFoldSpec(900, 0, 900, 1600, 2.0f, "FLAT", "VERTICAL");
        bridge.updateFolds(List.of(book));
        assertEquals(1, emissions.get());
        assertEquals(1L, bridge.snapshot().revision);

        // Identical fold bounds within 0.5 CSS px quantization should not re-emit
        bridge.updateFolds(List.of(FoldBridge.toCssFoldSpec(900, 0, 900, 1600, 2.0f, "FLAT", "VERTICAL")));
        assertEquals(1, emissions.get());
        assertEquals(1L, bridge.snapshot().revision);

        // Hinge readings move >= 0.75 deg to emit, and clamp cleanly to [0, 180]
        bridge.updateHingeAngle(105.0);
        assertEquals(2, emissions.get());
        assertEquals(105.0, bridge.snapshot().hingeAngle, 1e-6);

        bridge.updateHingeAngle(105.4);
        assertEquals(2, emissions.get());
        assertFalse(FoldBridge.hingeChangedSignificantly(105.0, 105.4));

        bridge.updateHingeAngle(112.0);
        assertEquals(3, emissions.get());
        assertEquals(112.0, bridge.snapshot().hingeAngle, 1e-6);

        // Folding closed clears the fold list and advances revision
        bridge.updateFolds(Collections.emptyList());
        assertEquals(4, emissions.get());
        assertTrue(bridge.snapshot().folds.isEmpty());
    }
}
