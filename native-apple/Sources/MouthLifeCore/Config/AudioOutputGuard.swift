/// Conditions for the app's output graph and Float32 source buffers. A newly started
/// device or a route in transition can temporarily have no usable audio hardware.
public enum AudioOutputGuard {
    public static func sourceRate(sampleRate: Double, channels: UInt32) -> Double? {
        guard sampleRate.isFinite, sampleRate > 0, channels > 0 else { return nil }
        // Stay within the synth kernel's supported range. AVAudioMixerNode resamples
        // the source for routes outside that range, including narrowband Bluetooth.
        return min(96_000, max(22_050, sampleRate))
    }

    /// Check the reported storage before writing. Division also avoids an overflow
    /// for a nonsensical frame count. This runs on the real-time thread.
    @inlinable
    public static func canWrite(frames: Int, channels: UInt32, byteCount: UInt32) -> Bool {
        guard frames > 0, channels == 1 || channels == 2 else { return false }
        return frames <= Int(byteCount) / (MemoryLayout<Float>.stride * Int(channels))
    }
}
