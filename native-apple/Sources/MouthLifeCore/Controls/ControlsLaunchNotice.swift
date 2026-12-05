import Foundation

/// The one-time layout notice's launch record (A33; DESIGN §2.4, §2.13; twin of the web's
/// `InputManager` launch value, lane W). `layoutNoticeSeen` is read **once at launch, before any
/// controls write**, from the stored key and whether a save existed then
/// (`ControlModel.initialLayoutNoticeSeen`). A fresh install under the new defaults starts at the
/// current notice version; every later write that has no `layoutNoticeSeen` yet stores that value with
/// it (`ControlSettingsStore`), because the first write keeps Ship 1's shape and would otherwise make a
/// fresh install read as an upgrade. Under today's defaults the value is 0, so nothing extra is ever
/// written and the notice is never due.
///
/// The app records it in `AppCoordinator.init`, right after the save loads (Mac only in this release:
/// iPhone and iPad neither read nor write the controls key yet).
public final class ControlsLaunchNotice: @unchecked Sendable {
    public static let shared = ControlsLaunchNotice()

    private let lock = NSLock()
    private var recorded: (seen: Int, saveExists: Bool)?

    public init() {}

    /// Records the launch value from the stored key (nil when missing) and whether a save existed, and
    /// returns it. Only the first call counts; later calls return the first answer.
    @discardableResult
    public func record(raw: String?, saveExists: Bool, version: ControlModel.Version) -> Int {
        lock.lock()
        defer { lock.unlock() }
        if let recorded { return recorded.seen }
        let seen = ControlModel.initialLayoutNoticeSeen(raw.map { ControlModel.parse($0) }, saveExists: saveExists, version: version)
        recorded = (seen, saveExists)
        return seen
    }

    /// The launch value (0 before any record: nothing extra is written).
    public var value: Int {
        lock.lock()
        defer { lock.unlock() }
        return recorded?.seen ?? 0
    }

    /// A save existed at launch (true before any record, so the notice is never hidden by mistake).
    public var saveExisted: Bool {
        lock.lock()
        defer { lock.unlock() }
        return recorded?.saveExists ?? true
    }

    /// The notice is due now for the stored value (nil when the key is missing): never under legacy
    /// defaults, never for a fresh install, and no longer once OK or "Change controls" stored it as seen.
    public func isDue(raw: String?, version: ControlModel.Version) -> Bool {
        ControlModel.layoutNoticeDue(raw.map { ControlModel.parse($0) }, saveExists: saveExisted, version: version)
    }
}

extension ControlSettings {
    /// A value about to be stored, with the launch `layoutNoticeSeen` added when that is not 0 and the
    /// value has none yet. A stored `layoutNoticeSeen` is never overwritten; a value that is not a
    /// controls object is left as it is.
    public static func withLaunchNoticeSeen(_ raw: String, _ launch: Int) -> String {
        guard launch != 0, let object = storedObjectForModel(raw), object["layoutNoticeSeen"] == nil else { return raw }
        var changes = ControlChanges()
        changes.layoutNoticeSeen = launch
        return withChanges(raw, changes)
    }
}
