import Foundation

/// Counts frames that came late, for the test diary (test builds only).
///
/// The owner felt "micro stutters" on an iPhone 16 Pro (28 November) and Instruments could not
/// record the phone, so the app measures itself: the render thread hands it the gap before each
/// frame, and every `windowSec` it gives back one summary line's worth of numbers. Pure arithmetic
/// on stored values: no allocation, safe to call every frame.
///
/// A frame is late when its gap is over `lateFactor` times the usual gap (at 120 Hz: a refresh or
/// more was missed); a gap over `stallSec` is a stall anyone would see. The usual gap follows the
/// display's own rate (120 Hz, or 60 in Low Power Mode), so a steady 60 is not counted as late,
/// and a gap over `breakSec` (the app in the background, a long load) starts a new window instead
/// of counting.
public struct FrameMeter: Sendable {
    public static let windowSec: Double = 10
    public static let lateFactor: Double = 1.6
    public static let stallSec: Double = 0.05
    public static let breakSec: Double = 1.0
    /// A frame's own update over this left the frame no time to be drawn at 120 Hz.
    public static let slowWorkSec: Double = 0.008

    public struct Summary: Equatable, Sendable {
        public let frames: Int
        public let seconds: Double
        public let late: Int
        public let stalls: Int
        public let longestGapSec: Double
        /// The usual gap at the end of the window, as frames per second.
        public let usualFps: Int
        /// The longest the app's own per-frame update took, and how many took over `slowWorkSec`.
        public let longestWorkSec: Double
        public let slowWork: Int
        /// The longest a frame waited on the music's position (`addAudio`).
        public let longestAudioSec: Double

        public var fps: Int { seconds > 0 ? Int((Double(frames) / seconds).rounded()) : 0 }
    }

    private var windowStart: Double?
    private var frames = 0
    private var late = 0
    private var stalls = 0
    private var longestGapSec = 0.0
    private var longestWorkSec = 0.0
    private var slowWork = 0
    private var longestAudioSec = 0.0
    private(set) var usualGapSec = 1.0 / 120.0

    public init() {}

    /// The frame drawn at `time` came `gapSec` after the one before. Returns a summary when a
    /// window of `windowSec` has filled, and starts the next one.
    public mutating func add(gapSec: Double, at time: Double) -> Summary? {
        guard gapSec > 0 else { return nil }
        guard gapSec < Self.breakSec, let start = windowStart else {
            restart(at: time)
            return nil
        }
        frames += 1
        if gapSec > usualGapSec * Self.lateFactor { late += 1 }
        if gapSec > Self.stallSec { stalls += 1 }
        longestGapSec = max(longestGapSec, gapSec)
        // Follows the display's rate, slowly, and a single long gap moves it little.
        usualGapSec += (min(gapSec, usualGapSec * 2) - usualGapSec) * 0.02
        let elapsed = time - start
        guard elapsed >= Self.windowSec else { return nil }
        let summary = Summary(
            frames: frames,
            seconds: elapsed,
            late: late,
            stalls: stalls,
            longestGapSec: longestGapSec,
            usualFps: Int((1.0 / usualGapSec).rounded()),
            longestWorkSec: longestWorkSec,
            slowWork: slowWork,
            longestAudioSec: longestAudioSec
        )
        restart(at: time)
        return summary
    }

    /// The app's own update for a frame took `sec` (counted in the window under way).
    public mutating func addWork(sec: Double) {
        longestWorkSec = max(longestWorkSec, sec)
        if sec > Self.slowWorkSec { slowWork += 1 }
    }

    /// A frame waited `sec` for the music's position.
    public mutating func addAudio(sec: Double) {
        longestAudioSec = max(longestAudioSec, sec)
    }

    private mutating func restart(at time: Double) {
        windowStart = time
        frames = 0
        late = 0
        stalls = 0
        longestGapSec = 0
        longestWorkSec = 0
        slowWork = 0
        longestAudioSec = 0
    }
}
