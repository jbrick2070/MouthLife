import XCTest
@testable import MouthLifeCore

/// The Mac app's "MouthLife 1.2.0 is in the App Store" note: comparing versions, reading Apple's
/// lookup, the once-a-day check and the version waved away (`StoreUpdate`).
final class StoreUpdateTests: XCTestCase {
    // MARK: versions

    func testVersionPartsAcceptsOneToFourWholeNumbers() {
        XCTAssertEqual(StoreUpdate.versionParts("1"), [1])
        XCTAssertEqual(StoreUpdate.versionParts("1.1.3"), [1, 1, 3])
        XCTAssertEqual(StoreUpdate.versionParts("1.0.5.0"), [1, 0, 5, 0])
        XCTAssertEqual(StoreUpdate.versionParts("10.20.30"), [10, 20, 30])
        for bad in ["", "1.", ".1", "1..2", "1.2.3.4.5", "1.2b", "v1.2", " 1.2", "1.2 ", "-1.2", "+1", "1,2",
                    "１.２", "123456.0", "1.2\n"] {
            XCTAssertNil(StoreUpdate.versionParts(bad), bad)
        }
    }

    func testIsNewerComparesNumberByNumber() {
        XCTAssertTrue(StoreUpdate.isNewer("1.2.0", than: "1.1.3"))
        XCTAssertTrue(StoreUpdate.isNewer("1.10.0", than: "1.9.9")) // numbers, not text
        XCTAssertTrue(StoreUpdate.isNewer("2", than: "1.99.99"))
        XCTAssertTrue(StoreUpdate.isNewer("1.1.3.1", than: "1.1.3"))
        XCTAssertFalse(StoreUpdate.isNewer("1.1.3", than: "1.1.3"))
        XCTAssertFalse(StoreUpdate.isNewer("1.1.2", than: "1.1.3"))
        XCTAssertFalse(StoreUpdate.isNewer("1.9.9", than: "1.10.0"))
        // a missing number counts as 0: the Windows Store's 1.0.5.0 is the app's own 1.0.5
        XCTAssertFalse(StoreUpdate.isNewer("1.0.5.0", than: "1.0.5"))
        XCTAssertFalse(StoreUpdate.isNewer("1.0.5", than: "1.0.5.0"))
        XCTAssertFalse(StoreUpdate.isNewer("1.2", than: "1.2.0"))
        // anything that is not a version never counts as newer
        XCTAssertFalse(StoreUpdate.isNewer("1.2.0-beta", than: "1.1.3"))
        XCTAssertFalse(StoreUpdate.isNewer("1.2.0", than: "?"))
        XCTAssertFalse(StoreUpdate.isNewer("", than: ""))
    }

    // MARK: Apple's lookup

    /// Shaped like Apple's answer on 2026-12-18 (trimmed): one universal listing that names the Mac.
    private func lookup(version: Any = "1.1.3", trackId: Any = 6838858686, bundleId: Any = "org.mouthlife.plaque",
                        devices: [String] = ["MacDesktop-MacDesktop", "iPhone16Pro-iPhone16Pro", "Watch4-Watch4"],
                        count: Int? = nil) -> Data {
        let result: [String: Any] = [
            "wrapperType": "software", "kind": "software", "bundleId": bundleId, "version": version,
            "trackId": trackId, "supportedDevices": devices,
            "trackViewUrl": "https://apps.apple.com/us/app/mouthlife/id6838858686?uo=4",
        ]
        return try! JSONSerialization.data(withJSONObject: ["resultCount": count ?? 1, "results": [result]])
    }

    func testParseLookupReadsTheListing() {
        let listing = StoreUpdate.parseLookup(lookup(version: "1.2.0"))
        XCTAssertEqual(listing, StoreUpdate.Listing(version: "1.2.0", trackId: 6838858686))
        XCTAssertEqual(listing?.storePageURL.absoluteString, "macappstore://apps.apple.com/app/id6838858686")
        XCTAssertEqual(listing?.webPageURL.absoluteString, "https://apps.apple.com/app/id6838858686")
    }

    func testParseLookupIgnoresAnythingElse() {
        XCTAssertNil(StoreUpdate.parseLookup(Data()))
        XCTAssertNil(StoreUpdate.parseLookup(Data("<html>".utf8)))
        XCTAssertNil(StoreUpdate.parseLookup(Data(#"{"resultCount":0,"results":[]}"#.utf8)))
        XCTAssertNil(StoreUpdate.parseLookup(Data(#"[1,2]"#.utf8)))
        XCTAssertNil(StoreUpdate.parseLookup(lookup(bundleId: "org.example.other")))
        XCTAssertNil(StoreUpdate.parseLookup(lookup(devices: ["iPhone16Pro-iPhone16Pro"])), "the Mac app is no longer offered")
        XCTAssertNil(StoreUpdate.parseLookup(lookup(version: "1.2.0 beta")))
        XCTAssertNil(StoreUpdate.parseLookup(lookup(version: 120)))
        XCTAssertNil(StoreUpdate.parseLookup(lookup(trackId: "6838858686")))
        XCTAssertNil(StoreUpdate.parseLookup(lookup(trackId: 0)))
        var huge = lookup(version: "1.2.0")
        huge.append(Data(count: StoreUpdate.maxAnswerBytes))
        XCTAssertNil(StoreUpdate.parseLookup(huge))
    }

    func testTheLiveListingMatchingThisBuildShowsNoNote() {
        // Apple's answer on 2026-12-18 named 1.1.3, the version this project builds: nothing to say.
        let live = StoreUpdate.parseLookup(lookup(version: "1.1.3"))
        XCTAssertNotNil(live)
        XCTAssertNil(StoreUpdate.offer(listing: live, currentVersion: "1.1.3", dismissedVersion: nil))
    }

    // MARK: once a day

    func testTheCheckRunsAtMostOnceADay() {
        let start = Date(timeIntervalSince1970: 1_800_000_000)
        XCTAssertTrue(StoreUpdate.isCheckDue(lastCheck: nil, now: start))
        XCTAssertFalse(StoreUpdate.isCheckDue(lastCheck: start, now: start))
        XCTAssertFalse(StoreUpdate.isCheckDue(lastCheck: start, now: start.addingTimeInterval(23 * 3600)))
        XCTAssertTrue(StoreUpdate.isCheckDue(lastCheck: start, now: start.addingTimeInterval(24 * 3600)))
        // the clock was set back: ask again instead of waiting until the old date comes round
        XCTAssertTrue(StoreUpdate.isCheckDue(lastCheck: start, now: start.addingTimeInterval(-60)))
    }

    func testAFailedLookupKeepsTheLastAnswerAndStillCountsAsTheDaysCheck() {
        let day1 = Date(timeIntervalSince1970: 1_800_000_000)
        let day2 = day1.addingTimeInterval(86_400)
        let first = StoreUpdate.cache(after: StoreUpdate.Listing(version: "1.2.0", trackId: 1), previous: nil, now: day1)
        XCTAssertEqual(first.listing?.version, "1.2.0")
        let failed = StoreUpdate.cache(after: nil, previous: first, now: day2)
        XCTAssertEqual(failed.checkedAt, day2)
        XCTAssertEqual(failed.listing?.version, "1.2.0")
        XCTAssertFalse(StoreUpdate.isCheckDue(lastCheck: failed.checkedAt, now: day2.addingTimeInterval(3600)))
        let newer = StoreUpdate.cache(after: StoreUpdate.Listing(version: "1.3.0", trackId: 1), previous: failed, now: day2)
        XCTAssertEqual(newer.listing?.version, "1.3.0")
        // what is kept round-trips through UserDefaults' Data
        let data = try! JSONEncoder().encode(newer)
        XCTAssertEqual(try! JSONDecoder().decode(StoreUpdate.Cache.self, from: data), newer)
    }

    // MARK: what to show

    func testANewerVersionShowsUntilItIsWavedAway() {
        let listing = StoreUpdate.Listing(version: "1.2.0", trackId: 6838858686)
        XCTAssertEqual(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: nil), listing)
        XCTAssertNil(StoreUpdate.offer(listing: nil, currentVersion: "1.1.3", dismissedVersion: nil))
        XCTAssertNil(StoreUpdate.offer(listing: listing, currentVersion: "1.2.0", dismissedVersion: nil), "already installed")
        XCTAssertNil(StoreUpdate.offer(listing: listing, currentVersion: "1.3.0", dismissedVersion: nil), "a newer test build")
        XCTAssertNil(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: "1.2.0"), "waved away")
        XCTAssertNil(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: "1.2"), "the same version")
        // a later version shows again; a broken dismissal never hides anything
        let later = StoreUpdate.Listing(version: "1.2.1", trackId: 6838858686)
        XCTAssertEqual(StoreUpdate.offer(listing: later, currentVersion: "1.1.3", dismissedVersion: "1.2.0"), later)
        XCTAssertEqual(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: "junk"), listing)
    }

    func testANewVersionWaitsThreeDaysSoTheMacBuildIsLiveToo() {
        let released = Date(timeIntervalSince1970: 1_800_000_000)
        let listing = StoreUpdate.Listing(version: "1.2.0", trackId: 6838858686, released: released)
        let day: TimeInterval = 24 * 60 * 60
        XCTAssertNil(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: nil, now: released + day), "the Mac build may still be in review")
        XCTAssertNil(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: nil, now: released - day), "dated in the future")
        XCTAssertEqual(StoreUpdate.offer(listing: listing, currentVersion: "1.1.3", dismissedVersion: nil, now: released + 3 * day), listing)
        // Apple's answer carries the date
        var answer = try! JSONSerialization.jsonObject(with: lookup(version: "1.2.0")) as! [String: Any]
        var result = (answer["results"] as! [[String: Any]])[0]
        result["currentVersionReleaseDate"] = "2026-12-14T10:52:49Z"
        answer["results"] = [result]
        let parsed = StoreUpdate.parseLookup(try! JSONSerialization.data(withJSONObject: answer))
        XCTAssertEqual(parsed?.released, ISO8601DateFormatter().date(from: "2026-12-14T10:52:49Z"))
        XCTAssertNotNil(parsed?.released)
    }

    func testWhatIsKeptStaysOnThisDevice() {
        // Device-local keys beside the controls settings: never the save's key, which a Sync Code carries.
        XCTAssertTrue(StoreUpdate.cacheKey.hasPrefix("mouthlife.storeUpdate."))
        XCTAssertTrue(StoreUpdate.dismissedKey.hasPrefix("mouthlife.storeUpdate."))
        XCTAssertNotEqual(StoreUpdate.cacheKey, StoreUpdate.dismissedKey)
        XCTAssertEqual(StoreUpdate.lookupURL.host, "itunes.apple.com")
        XCTAssertEqual(StoreUpdate.lookupURL.scheme, "https")
    }
}
