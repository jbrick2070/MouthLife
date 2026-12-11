package org.mouthlife.plaque;

import static org.junit.Assert.*;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Instrumented test, which will execute on an Android device.
 *
 * @see <a href="http://d.android.com/tools/testing">Testing documentation</a>
 */
@RunWith(AndroidJUnit4.class)
public class ExampleInstrumentedTest {

    @Test
    public void useAppContext() throws Exception {
        // Context of the app under test.
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();

        // org.mouthlife.plaque, or the isolated QA identity's suffix (docs/wearos-plan.md §5:
        // instrumented runs use -PmouthlifeQaId=wearqa, never the production id on a device)
        assertTrue(appContext.getPackageName(), appContext.getPackageName().matches("org\\.mouthlife\\.plaque(\\.[a-z]+qa)?"));
        assertEquals(BuildConfig.APPLICATION_ID, appContext.getPackageName());
    }
}
