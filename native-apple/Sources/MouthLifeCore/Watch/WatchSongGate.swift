import Foundation

/// When the watch may try to start a song (the Apple Watch's `WatchMusic`): never while a call,
/// Siri or an alarm is known to have the audio, and not again for a few seconds after a failed try.
public struct WatchSongGate: Equatable, Sendable {
    public static let retrySec: TimeInterval = 5

    private var interrupted = false
    private var retryAt: TimeInterval = 0

    public init() {}

    /// The system took the audio away, or gave it back.
    public mutating func interruption(began: Bool) {
        interrupted = began
        if !began { retryAt = 0 }
    }

    /// The player pressed Start or Resume. The system does not always say an interruption ended,
    /// so try again; if something still has the audio, the try fails and waits as any other.
    public mutating func playerAsked() {
        interrupted = false
        retryAt = 0
    }

    public func mayTry(at uptime: TimeInterval) -> Bool { !interrupted && uptime >= retryAt }
    public mutating func failed(at uptime: TimeInterval) { retryAt = uptime + Self.retrySec }
    public mutating func started() { retryAt = 0 }
}
