package org.mouthlife.plaque.wear.ritual

/**
 * The ritual's numbers, from Swift `GameConfig`, `BrushCheckpoint` and `WatchSession`. The unit
 * tests assert each against `timings` in tests/fixtures/watchRitual.json, which Swift writes.
 */
object WatchTimings {
    const val BRUSH_SEC = 120.0
    const val FLOSS_SEC = 45.0
    const val RINSE_SEC_DEFAULT = 60.0
    const val RINSE_SEC_MIN = 6.0
    const val FULL_BRUSH_GRACE_SEC = 2.0
    /** A Start card left up this long finishes the brush with what was done. */
    const val STAGE_WAIT_SEC = 600.0
    /** End before this much brushing keeps nothing (a start by mistake). */
    const val MIN_BRUSHED_SEC = 20.0
    const val RESUME_WINDOW_SEC = 30 * 60.0
    const val OUTBOX_LIMIT = 50
    const val OUTBOX_MAX_AGE_SEC = 30 * 86_400.0
    const val MAX_TICK_SEC = 2.5
    const val ARM_TIMEOUT_SEC = 3.0
    const val PROJECT_MAX_SEC = 90.0
    const val RECORD_ID_MAX_LENGTH = 64
    const val RECORD_VERSION = 1
    /** The phone's answers are remembered for this many session ids (Swift `WatchImportLedger.keep`). */
    const val LEDGER_KEEP = 200
    /** A brush is credited to the day it was brushed for at most this long. */
    const val BACKDATE_LIMIT_SEC = 2 * 86_400.0
}
