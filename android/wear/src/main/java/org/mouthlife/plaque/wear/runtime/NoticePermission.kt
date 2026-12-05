package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.ui.FaceAction

/**
 * When the watch asks for `POST_NOTIFICATIONS` (W0b, docs/wearos-plan.md §3.2 and its W0b record).
 * On Wear OS 4 and later the Ongoing Activity is a notification, and the system shows it only with
 * this permission. Without it the brush still runs wrist-down (the short foreground service holds
 * it), but measured on the Wear OS 6 emulator the system moves the brushing face to the back after a
 * minute dimmed, and the watch face shows no way back. So it is asked once, in context: when the
 * wearer starts (or resumes) a brush, before the brush begins; the brush begins whatever the answer.
 * Never on a Start card (floss and rinse wait only for their own tap), never again once asked.
 */
object NoticePermission {
    /** Android 13 (Wear OS 4): the first version with the runtime permission. */
    const val FIRST_SDK = 33

    fun shouldAsk(action: FaceAction, sdk: Int, granted: Boolean, askedBefore: Boolean): Boolean =
        sdk >= FIRST_SDK && !granted && !askedBefore && (action == FaceAction.START || action == FaceAction.RESUME)
}
