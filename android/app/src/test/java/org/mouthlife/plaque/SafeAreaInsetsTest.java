package org.mouthlife.plaque;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public class SafeAreaInsetsTest {
    private final List<String> scripts = new ArrayList<>();
    private final SafeAreaInsets insets = new SafeAreaInsets(scripts::add);

    private void assertInsets(int count, int top, int right, int bottom, int left) {
        assertEquals(count, scripts.size());
        String script = scripts.get(count - 1);
        assertTrue(script.contains("\"--safe-area-inset-top\", \"" + top + "px\""));
        assertTrue(script.contains("\"--safe-area-inset-right\", \"" + right + "px\""));
        assertTrue(script.contains("\"--safe-area-inset-bottom\", \"" + bottom + "px\""));
        assertTrue(script.contains("\"--safe-area-inset-left\", \"" + left + "px\""));
    }

    @Test
    public void firstCommitAppliesOnlyTheLatestInsetsOnce() {
        insets.update(0, 0, 0, 0, 2.625f);
        insets.pageStarted();
        insets.update(121, 0, 63, 0, 2.625f);
        assertTrue(scripts.isEmpty());
        insets.pageReady();
        insets.pageReady();
        insets.update(121, 0, 63, 0, 2.625f);
        assertInsets(1, 46, 0, 24, 0);
    }

    @Test
    public void resizeRotationAndNativePaddingRemainLiveAcrossReload() {
        insets.pageReady();
        assertTrue(scripts.isEmpty());
        insets.update(74, 0, 63, 121, 2.625f);
        assertInsets(1, 28, 0, 24, 46);
        insets.update(81, 121, 144, 0, 2.625f);
        assertInsets(2, 30, 46, 54, 0);
        insets.pageStarted();
        insets.pageReady();
        assertInsets(3, 30, 46, 54, 0);
        insets.update(0, 0, 0, 0, 2.625f);
        assertInsets(4, 0, 0, 0, 0);
    }
}
