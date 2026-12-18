#if os(macOS)
import AppKit
import Foundation
import MouthLifeCore
import Observation

/// The Mac app's "MouthLife 1.2.0 is in the App Store" note (owner's approval, 2026-12-18): asks
/// Apple's public lookup at most once a day which version the App Store offers, and tells Home when
/// it is newer than this one and was not waved away. Silent on any error. The rules are
/// `StoreUpdate` in MouthLifeCore; the note itself is `StoreUpdateNotice` on Home.
///
/// Mac only. The App Store build's sandbox allows the request through
/// `ENABLE_OUTGOING_NETWORK_CONNECTIONS` (com.apple.security.network.client) in the project. The
/// request is a plain GET to itunes.apple.com with no cookies, no cache and nothing about the player
/// or the device in it. iPhone, iPad and the watch never make it: they update automatically.
@MainActor
@Observable
final class StoreUpdateChecker {
    /// The newer version to tell the player about, or nil.
    private(set) var offer: StoreUpdate.Listing?

    /// Set by the test switch `--store-update=<version>`: the note shows that version, no request
    /// is made and nothing is stored (a dismissal hides it for this run only).
    @ObservationIgnored private var forced = false
    @ObservationIgnored private var lookup: Task<Void, Never>?
    private let defaults = UserDefaults.standard

    /// The running app's version (CFBundleShortVersionString).
    private let currentVersion: String =
        Bundle.main.object(forInfoDictionaryKey: #"CFBundleShortVersionString"#) as? String ?? #"0"#

    init() {}

    /// Test builds only (`--store-update=1.9.0`): shows the note for this version, for screenshots.
    func force(version: String) {
        guard StoreUpdate.versionParts(version) != nil else {
            crumb(#"--store-update: "\#(version)" is not a version (use e.g. 1.9.0); left automatic"#)
            return
        }
        forced = true
        lookup?.cancel()
        lookup = nil
        offer = StoreUpdate.Listing(version: version, trackId: 6838858686)
        crumb(#"--store-update=\#(version): the App Store note shows without asking Apple"#)
    }

    /// Shows what the last answer said, then asks Apple again if a day has gone by since the last
    /// check. Called whenever the app becomes active.
    func refreshIfDue(now: Date = Date()) {
        guard !forced else { return }
        let cache = storedCache()
        offer = StoreUpdate.offer(listing: cache?.listing, currentVersion: currentVersion, dismissedVersion: dismissedVersion())
        guard lookup == nil, StoreUpdate.isCheckDue(lastCheck: cache?.checkedAt, now: now) else { return }
        // Noted before the request, so a failure or a quit half-way still waits a day.
        store(StoreUpdate.cache(after: nil, previous: cache, now: now))
        lookup = Task { [weak self] in
            let listing = await Self.fetchListing()
            guard let self, !Task.isCancelled else { return }
            self.lookup = nil
            let updated = StoreUpdate.cache(after: listing, previous: cache, now: now)
            self.store(updated)
            self.offer = StoreUpdate.offer(listing: updated.listing, currentVersion: self.currentVersion,
                                           dismissedVersion: self.dismissedVersion())
            crumb(#"store update: the App Store \#(listing.map { "offers \($0.version)" } ?? "did not answer"); note \#(self.offer == nil ? "hidden" : "shown")"#)
        }
    }

    /// The close button: this version is not mentioned again (a later one is).
    func dismiss() {
        guard let offer else { return }
        if !forced { defaults.set(offer.version, forKey: StoreUpdate.dismissedKey) }
        self.offer = nil
    }

    /// Opens the app's page in the Mac App Store (the web page if the App Store app does not open).
    /// Only after the grown-up question, like every link that leaves the app.
    func openStorePage() {
        guard let offer else { return }
        let opened = NSWorkspace.shared.open(offer.storePageURL)
        if !opened { NSWorkspace.shared.open(offer.webPageURL) }
        crumb(#"store update: opened the App Store page\#(opened ? "" : " on the web")"#)
    }

    // MARK: - Private

    private func dismissedVersion() -> String? {
        defaults.string(forKey: StoreUpdate.dismissedKey)
    }

    private func storedCache() -> StoreUpdate.Cache? {
        guard let data = defaults.data(forKey: StoreUpdate.cacheKey) else { return nil }
        return try? JSONDecoder().decode(StoreUpdate.Cache.self, from: data)
    }

    private func store(_ cache: StoreUpdate.Cache) {
        guard let data = try? JSONEncoder().encode(cache) else { return }
        defaults.set(data, forKey: StoreUpdate.cacheKey)
    }

    /// One plain GET with no cookies, cache or credentials; nil on any error.
    private nonisolated static func fetchListing() async -> StoreUpdate.Listing? {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = StoreUpdate.requestTimeout
        configuration.timeoutIntervalForResource = StoreUpdate.requestTimeout
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        let session = URLSession(configuration: configuration)
        defer { session.finishTasksAndInvalidate() }
        var request = URLRequest(url: StoreUpdate.lookupURL)
        request.httpMethod = #"GET"#
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { return nil }
            return StoreUpdate.parseLookup(data)
        } catch {
            return nil
        }
    }
}
#endif
