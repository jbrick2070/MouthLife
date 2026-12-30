import Foundation

/// The finale's show time, kept apart from the sound and SceneKit so it can be tested: when the show
/// began, its pauses while the app is away (owner's choice, 29 November: an interrupted show carries
/// on from the same moment), Skip's jump to the ending, and which recorded song is due at a moment.
/// The app's `FinaleClock` (CityFinaleView.swift) drives it and plays the songs.
public struct FinaleShowTime: Equatable, Sendable {
    /// How long the city's part lasts (0 for the ending alone).
    public let cityLength: Double
    /// The whole show's length.
    public let total: Double
    /// How long before time 0 the show begins: its opening flight round the city's landmarks (FinaleTour), or 0. Set
    /// before it begins.
    public var lead = 0.0
    /// When the show's time is 0, or nil until it begins.
    public private(set) var start: Date?
    /// When the show was paused, or nil while it runs.
    public private(set) var pausedAt: Date?

    /// A song that would not start (sound off, or still interrupted) is tried again this often, in
    /// show time.
    public static let retryEverySec = 1.0

    public init(cityLength: Double, total: Double) {
        self.cityLength = cityLength
        self.total = total
    }

    public var started: Bool { start != nil }
    public var paused: Bool { pausedAt != nil }

    /// The show's time at `date`: `-lead` before it begins, held still while paused.
    public func time(at date: Date) -> Double {
        guard let start else { return -lead }
        return (pausedAt ?? date).timeIntervalSince(start)
    }

    /// The last moment that is drawn, a hair before `total`: its screen takes a moment to fade away, and a city's show
    /// drawn past its end is the first frame of the grand ending (a dark sky, and another city's models loaded for it).
    public var lastDrawnTime: Double { total - 0.001 }

    /// The time to draw at `date`: the show's time, held on its last moment once it is over.
    public func drawnTime(at date: Date) -> Double {
        min(time(at: date), lastDrawnTime)
    }

    public mutating func begin(at date: Date) {
        start = date.addingTimeInterval(lead)
        pausedAt = nil
    }

    /// Holds the show still. False when there is nothing to pause (not begun, or already paused).
    @discardableResult
    public mutating func pause(at date: Date) -> Bool {
        guard start != nil, pausedAt == nil else { return false }
        pausedAt = date
        return true
    }

    /// Carries on from where it paused. False when it was not paused.
    @discardableResult
    public mutating func resume(at date: Date) -> Bool {
        guard let start, let pausedAt else { return false }
        self.start = start.addingTimeInterval(max(0, date.timeIntervalSince(pausedAt)))
        self.pausedAt = nil
        return true
    }

    /// Skip: the show is at time `t` from `date` on.
    public mutating func jump(toTime t: Double, at date: Date) {
        start = date.addingTimeInterval(-t)
    }

    /// The song the show's clock says should be playing at `t` (the city's, part `worldIndex`, then
    /// the ending's, part -1), and how far into it; nil when no song is due (the opening flight, or a
    /// city with no ending past its end).
    public func dueTrack(at t: Double, worldIndex: Int) -> (part: Int, offset: Double)? {
        if t < 0 && lead > 0 { return nil }
        if cityLength > 0 && t < cityLength { return (worldIndex, max(0, t)) }
        guard total > cityLength else { return nil }
        return (-1, max(0, t - cityLength))
    }

    /// Whether to try again to start a song that would not start: none is playing and a second of
    /// show time has passed since the last try.
    public static func shouldRetry(playingPart: Int?, at t: Double, lastTryAt: Double) -> Bool {
        playingPart == nil && t - lastTryAt >= retryEverySec
    }
}

/// Where a pointer point lands in SceneKit's view space. Pointer points arrive measured from the
/// view's top-left on every platform (UIKit's way, and what the Mac view sends so drags orbit as on
/// iPhone); an unflipped view (the Mac's SCNView) counts from the bottom-left, so `hitTest` and
/// `unprojectPoint` need the point turned back. Without this, Mac clicks landed mirrored top to
/// bottom (agy review BUG-07, 29 November).
public enum ScenePoint {
    public static func forSceneKit(x: Double, y: Double, viewHeight: Double, viewIsFlipped: Bool) -> (x: Double, y: Double) {
        viewIsFlipped ? (x, y) : (x, viewHeight - y)
    }
}
