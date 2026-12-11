package org.mouthlife.plaque.wear.runtime

import org.mouthlife.plaque.wear.session.WatchHaptic

/**
 * One wrist tap as pulses and the gaps between them, in milliseconds. Felt by how many pulses there
 * are and how long, never by strength alone (docs/wearos-plan.md §7), so every pattern plays at the
 * vibrator's default strength.
 */
data class HapticPattern(val pulsesMs: List<Long>, val gapsMs: List<Long>) {
    init {
        require(pulsesMs.isNotEmpty() && gapsMs.size == pulsesMs.size - 1)
    }

    val totalMs: Long get() = pulsesMs.sum() + gapsMs.sum()

    /** `VibrationEffect.createWaveform` timings: no delay, then on, off, on, ... */
    fun waveform(): LongArray {
        val out = LongArray(1 + pulsesMs.size + gapsMs.size)
        var i = 1
        for (k in pulsesMs.indices) {
            out[i++] = pulsesMs[k]
            if (k < gapsMs.size) out[i++] = gapsMs[k]
        }
        return out
    }
}

/**
 * The fixed table from the Apple Watch's taps (`WatchController.play`: WatchKit's start,
 * notification, click, directionUp, directionDown, success, stop) to Wear OS vibrations. No two
 * share both their pulse count and their length.
 */
object HapticPatterns {
    private fun p(vararg ms: Long): HapticPattern {
        val pulses = ms.filterIndexed { i, _ -> i % 2 == 0 }
        val gaps = ms.filterIndexed { i, _ -> i % 2 == 1 }
        return HapticPattern(pulses, gaps)
    }

    fun of(haptic: WatchHaptic): HapticPattern = when (haptic) {
        // a surface change or a 3-2-1 count: the lightest touch
        WatchHaptic.CLICK -> p(30)
        // a stage starts (or the brush carries on): one long pulse
        WatchHaptic.START -> p(250)
        // a new quarter: short, then long
        WatchHaptic.DIRECTION_UP -> p(50, 90, 150)
        // floss halfway: long, then short
        WatchHaptic.DIRECTION_DOWN -> p(180, 90, 60)
        // a Start card is waiting for a tap: three even pulses
        WatchHaptic.NOTIFICATION -> p(90, 110, 90, 110, 90)
        // Done: two short and a long
        WatchHaptic.SUCCESS -> p(70, 90, 70, 90, 300)
        // paused, or a brush dropped: two long
        WatchHaptic.STOP -> p(300, 120, 300)
    }
}
