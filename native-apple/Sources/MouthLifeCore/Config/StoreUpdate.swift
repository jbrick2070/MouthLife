import Foundation

/// "MouthLife 1.2.0 is in the App Store": the Mac app's quiet note that a newer version is waiting
/// in the Mac App Store (owner's approval, 2026-12-18). The App Store installs updates itself and
/// Apple does not let a Mac App Store app update itself, so the note only opens the app's page there.
///
/// Mac only: iPhone, iPad and the watch update automatically and make no network request at all.
/// At most once a day the Mac app asks Apple's public lookup which version is live, with a plain GET
/// that carries no identifier; an error of any kind is silent and the next try waits a day. What
/// it keeps (the last answer and the version the player waved away) stays in this Mac's
/// `UserDefaults.standard`, never in the save, a Sync Code or the App Group.
///
/// Pure (no network, no clock of its own, no storage): the app part is `StoreUpdateChecker` and
/// `StoreUpdateNotice`. The Windows Store app has its own note (`windows/main.cjs`,
/// `src/ui/storeUpdateNotice.ts`), which compares versions the same way.
public enum StoreUpdate {
    /// Apple's public lookup for the app's listing. One listing serves the iPhone, iPad and Mac apps
    /// (a universal purchase), so it names a single version for all of them: the iPhone's (checked
    /// 2026-12-18; `entity=macSoftware` gives the same record). The Mac build is reviewed apart and
    /// can go live a day or two later, so the note waits `settle` after the version's release.
    public static let lookupURL = URL(string: #"https://itunes.apple.com/lookup?bundleId=org.mouthlife.plaque"#)!
    /// The app this note is about. A lookup answer for anything else is ignored.
    public static let bundleId = #"org.mouthlife.plaque"#
    /// The listing names this device type while the Mac app is offered (`MacDesktop-MacDesktop`).
    public static let macDevicePrefix = #"MacDesktop"#
    /// At most one lookup a day.
    public static let checkInterval: TimeInterval = 24 * 60 * 60
    /// How long after a version's release the note waits, so the Mac build is live by then too.
    public static let settle: TimeInterval = 3 * 24 * 60 * 60
    /// How long one lookup may take before it is given up (silently).
    public static let requestTimeout: TimeInterval = 15
    /// An answer larger than this is not read (the real one is about 30 KB).
    public static let maxAnswerBytes = 512 * 1024
    /// `UserDefaults.standard` keys, on this device only.
    public static let cacheKey = #"mouthlife.storeUpdate.v1"#
    public static let dismissedKey = #"mouthlife.storeUpdate.dismissed"#

    // MARK: - Versions

    /// A version's numbers ("1.2.0" -> [1, 2, 0]): nil unless it is one to four whole numbers of at
    /// most five digits, joined by dots, with nothing else (no spaces, signs or letters).
    public static func versionParts(_ text: String) -> [Int]? {
        let pieces = text.split(separator: ".", omittingEmptySubsequences: false)
        guard (1...4).contains(pieces.count) else { return nil }
        var parts: [Int] = []
        for piece in pieces {
            guard (1...5).contains(piece.count), piece.allSatisfy({ $0.isASCII && $0.isNumber }),
                  let number = Int(piece) else { return nil }
            parts.append(number)
        }
        return parts
    }

    /// True when `candidate` is a higher version than `current`, number by number, a missing number
    /// counting as 0 (so 1.2 and 1.2.0 are the same version). False when either is not a version.
    public static func isNewer(_ candidate: String, than current: String) -> Bool {
        guard let a = versionParts(candidate), let b = versionParts(current) else { return false }
        for i in 0..<max(a.count, b.count) {
            let x = i < a.count ? a[i] : 0
            let y = i < b.count ? b[i] : 0
            if x != y { return x > y }
        }
        return false
    }

    // MARK: - The App Store's answer

    /// What the lookup says about the live listing.
    public struct Listing: Codable, Equatable, Sendable {
        /// The version the App Store offers ("1.2.0").
        public let version: String
        /// The app's App Store number (6838858686).
        public let trackId: Int
        /// When this version went live (the lookup's `currentVersionReleaseDate`), if it said.
        public let released: Date?

        public init(version: String, trackId: Int, released: Date? = nil) {
            self.version = version
            self.trackId = trackId
            self.released = released
        }

        /// The listing in the Mac App Store app.
        public var storePageURL: URL { URL(string: #"macappstore://apps.apple.com/app/id\#(trackId)"#)! }
        /// The same page on the web, if the App Store app does not open.
        public var webPageURL: URL { URL(string: #"https://apps.apple.com/app/id\#(trackId)"#)! }
    }

    /// Reads the lookup's answer: the listing for this app while it still offers the Mac app, with a
    /// valid version and App Store number. Anything else (not JSON, no result, another app, the Mac
    /// app no longer offered, a strange version) gives nil.
    public static func parseLookup(_ data: Data) -> Listing? {
        guard data.count <= maxAnswerBytes,
              let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let results = root[#"results"#] as? [[String: Any]] else { return nil }
        for result in results {
            guard result[#"bundleId"#] as? String == bundleId,
                  let devices = result[#"supportedDevices"#] as? [String],
                  devices.contains(where: { $0.hasPrefix(macDevicePrefix) }),
                  let version = result[#"version"#] as? String, versionParts(version) != nil,
                  let trackId = result[#"trackId"#] as? Int, trackId > 0 else { continue }
            let released = (result[#"currentVersionReleaseDate"#] as? String).flatMap { ISO8601DateFormatter().date(from: $0) }
            return Listing(version: version, trackId: trackId, released: released)
        }
        return nil
    }

    // MARK: - When to ask, and what to show

    /// What this Mac remembers: when it last asked, and the listing the last good answer named.
    public struct Cache: Codable, Equatable, Sendable {
        public var checkedAt: Date
        public var listing: Listing?

        public init(checkedAt: Date, listing: Listing?) {
            self.checkedAt = checkedAt
            self.listing = listing
        }
    }

    /// Whether to ask again: never asked, a day or more since, or the clock was set back before the
    /// last check (otherwise a date put back would stop the checks for that long).
    public static func isCheckDue(lastCheck: Date?, now: Date) -> Bool {
        guard let lastCheck else { return true }
        let since = now.timeIntervalSince(lastCheck)
        return since >= checkInterval || since < 0
    }

    /// The cache after a lookup at `now`: a good answer replaces the listing; a failed one (nil)
    /// keeps the last one, and still counts as the day's check.
    public static func cache(after answer: Listing?, previous: Cache?, now: Date) -> Cache {
        Cache(checkedAt: now, listing: answer ?? previous?.listing)
    }

    /// The listing to tell the player about: one newer than the running version that was not waved
    /// away, out for at least `settle` (a release date in the future counts as not yet). Waving away
    /// a version hides that version only; a later one shows again.
    public static func offer(listing: Listing?, currentVersion: String, dismissedVersion: String?, now: Date = Date()) -> Listing? {
        guard let listing, isNewer(listing.version, than: currentVersion) else { return nil }
        if let released = listing.released, now.timeIntervalSince(released) < settle { return nil }
        if let dismissedVersion, versionParts(dismissedVersion) != nil,
           !isNewer(listing.version, than: dismissedVersion) {
            return nil
        }
        return listing
    }
}
