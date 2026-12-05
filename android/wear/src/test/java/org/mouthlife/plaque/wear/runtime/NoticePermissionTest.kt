package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ui.FaceAction

/**
 * When the watch asks for notifications (W0b): once, on Wear OS 4 and later (Android 13+), when
 * the wearer starts or resumes a brush, so the Ongoing Activity can keep the brushing face in front
 * with the wrist down. Never on a Start card, never again after it was asked, never when allowed.
 */
class NoticePermissionTest {
    @Test
    fun theFirstStartOrResumeAsksOnAndroid13AndLater() {
        for (sdk in listOf(33, 34, 36)) {
            assertTrue(NoticePermission.shouldAsk(FaceAction.START, sdk, granted = false, askedBefore = false))
            assertTrue(NoticePermission.shouldAsk(FaceAction.RESUME, sdk, granted = false, askedBefore = false))
        }
    }

    @Test
    fun wearOs3HasNoSuchPermission() {
        for (sdk in 30..32) assertFalse(NoticePermission.shouldAsk(FaceAction.START, sdk, granted = false, askedBefore = false))
    }

    @Test
    fun itIsAskedOnceAndNeverWhenAllowed() {
        assertFalse(NoticePermission.shouldAsk(FaceAction.START, 36, granted = false, askedBefore = true))
        assertFalse(NoticePermission.shouldAsk(FaceAction.START, 36, granted = true, askedBefore = false))
    }

    @Test
    fun noOtherTapAsks() {
        for (action in FaceAction.entries - setOf(FaceAction.START, FaceAction.RESUME)) {
            assertFalse(action.name, NoticePermission.shouldAsk(action, 36, granted = false, askedBefore = false))
        }
    }
}
