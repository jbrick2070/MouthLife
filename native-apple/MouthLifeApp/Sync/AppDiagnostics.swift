import CoreTransferable
import Foundation
import MouthLifeCore
import os
import UniformTypeIdentifiers
#if os(iOS) || os(macOS)
import MetricKit
#endif
#if os(iOS)
import AVFAudio
import UIKit
#elseif os(macOS)
import AppKit
import Security
#endif

/// Adds a line to the test diary (`TestDiary`): what the app is doing right now, in a few words.
/// Cheap and safe from any thread, but never call it from the render thread's per-frame update or
/// from the audio thread (it builds a string).
func crumb(_ text: @autoclosure () -> String) {
    // Not a test build: the text is never even put together.
    guard AppDiagnostics.isTestBuild else { return }
    AppDiagnostics.shared.diary.note(text())
}

/// Finds out where the app freezes or dies, on the device and without sending anything anywhere.
///
/// A beta tester's phone stopped answering three times and nobody could say on which screen
/// (November 2026): the app kept no trace. Now it keeps four:
/// - the diary: screens, brush stages, sound and system events, each with its time;
/// - a watchdog on its own thread that writes a HANG line when the main thread has not answered
///   for 2 s (and again at 10 s and 30 s), with what the app was last doing;
/// - a mark that the last run ended while it was on screen (a crash, or closed while frozen);
/// - the system's own crash and hang reports (MetricKit), which carry call stacks and arrive at a
///   later launch.
///
/// All of it only in test builds (TestFlight and development). The App Store build keeps no diary,
/// runs no watchdog and saves no reports: its privacy policy says the app collects no usage data,
/// and that stays true in the plainest sense. A tester shares the diary as one text file from
/// Settings; it holds no personal data, the diary is never sent anywhere (the app's only network
/// request is the Mac's once-a-day App Store version lookup, StoreUpdateChecker), and Erase Save
/// erases it with everything else.
final class AppDiagnostics: NSObject, @unchecked Sendable {
    static let shared = AppDiagnostics()

    let diary: TestDiary
    private let directory: URL?
    private let watch = OSAllocatedUnfairLock(initialState: MainThreadWatch())
    /// The watchdog's thread, and the one place the system's reports are written and thinned.
    private let watchQueue = DispatchQueue(label: "org.mouthlife.mainwatch", qos: .utility)
    private var watchTimer: DispatchSourceTimer?
    // Main thread only.
    private var started = false
    private var lastFpsBucket = -1
    private var lastFpsNoteUptime: Double = -100
    private var lastFramesNoteUptime: Double = -100
    private var latestFps = 0
    private var fpsRecheckPending = false

    private static let foregroundBuildKey = "mouthlife.diag.foregroundBuild"
    private static let reportPrefix = "report-"
    private static let reportsKept = 3

    /// The first use, from anywhere, opens this launch's part of the diary: the header is its
    /// first line whatever else is noted first (the sound engine starts before the coordinator).
    private override init() {
        let dir = Self.isTestBuild ? TestDiary.defaultDirectory() : nil
        directory = dir
        diary = TestDiary(fileURL: dir?.appendingPathComponent("diary.txt"))
        super.init()
        guard Self.isTestBuild else {
            // A previous beta can leave a crash marker and a temporary share copy
            // outside the diagnostics folder. Discard both on a non-test launch.
            UserDefaults.standard.removeObject(forKey: Self.foregroundBuildKey)
            watchQueue.async {
                try? FileManager.default.removeItem(at: Self.exportFileURL)
            }
            removeLeftoverDiagnostics()
            return
        }
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        let info = ProcessInfo.processInfo
        diary.note(
            "=== launch • MouthLife \(version) (\(Self.buildNumber)) • \(Self.deviceModel()) • \(info.operatingSystemVersionString)"
                + " • heat \(Self.name(info.thermalState)) • low power \(info.isLowPowerModeEnabled ? "on" : "off")"
        )
        // Set while the app is on screen, taken away when it leaves: still there now means the
        // last run never got to leave. On the iPhone and iPad it follows the scene (active, then
        // inactive or background); on the Mac, where quitting does not pass through the
        // background, it follows the app being frontmost, quitting and the window closing
        // (`observeMacApp`).
        if let previous = UserDefaults.standard.string(forKey: Self.foregroundBuildKey) {
            UserDefaults.standard.removeObject(forKey: Self.foregroundBuildKey)
            diary.note("the last run (build \(previous)) ended while it was on screen: a crash, or closed while frozen")
        }
    }

    /// TestFlight and development builds: the only ones that show "Share test diary".
    /// Decided once, straight away and offline, when the first diary line asks.
    /// Test builds with `--frame-log`: a frame line for every window of `FrameMeter.windowSec`.
    static let logsEveryFrameWindow = isTestBuild && ProcessInfo.processInfo.arguments.contains("--frame-log")

    static let isTestBuild: Bool = {
        #if DEBUG
        return true
        #elseif os(iOS)
        return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
        #elseif os(macOS)
        return isSignedForTestFlight()
        #else
        return false
        #endif
    }()

    #if os(macOS)
    /// The Mac has no sandbox receipt to look at, so the app reads its own code signature. Apple
    /// signs a TestFlight build and an App Store build again before either reaches a Mac. The
    /// certificate it signs a TestFlight build with is said to carry one field the App Store's
    /// lacks: 1.2.840.113635.100.6.1.25.1, a mark in Apple's own branch of code-signing
    /// certificate fields (1.2.840.113635.100.6.1), the "TestFlight distribution" mark.
    /// `anchor apple generic` asks that the certificate chain end at Apple's root, so only a
    /// certificate Apple issued can carry it.
    ///
    /// Not yet seen working: unverified until a TestFlight Mac build shows "Share test diary" and
    /// an App Store build does not. Every error, and a missing field, counts as not a test build,
    /// the safe way round (no diary). Fully offline: only the signature inside the app is read
    /// (`kSecCSNoNetworkAccess`), and the files it covers are not hashed again
    /// (`kSecCSBasicValidateOnly`), which would take long for a bundle full of music.
    /// `AppTransaction.shared` would also tell, but it may need the network and can put up an
    /// Apple Account sign-in, so it is not used.
    private static func isSignedForTestFlight() -> Bool {
        let requirementText = "anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.25.1] exists"
        var code: SecStaticCode?
        guard SecStaticCodeCreateWithPath(Bundle.main.bundleURL as CFURL, [], &code) == errSecSuccess,
              let code else { return false }
        var requirement: SecRequirement?
        guard SecRequirementCreateWithString(requirementText as CFString, [], &requirement) == errSecSuccess,
              let requirement else { return false }
        let flags = SecCSFlags(rawValue: kSecCSBasicValidateOnly).union(.noNetworkAccess)
        return SecStaticCodeCheckValidity(code, flags, requirement) == errSecSuccess
    }
    #endif

    private static var buildNumber: String {
        Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?"
    }

    // MARK: - Start

    /// Once, at launch, from the main thread: starts listening to the system and the watchdog.
    func start() {
        guard Self.isTestBuild, !started else { return }
        started = true
        observeSystem()
        #if os(iOS) || os(macOS)
        MXMetricManager.shared.add(self)
        #endif
        #if os(macOS)
        observeMacApp()
        #endif
        startWatch()
    }

    // MARK: - On screen or not

    /// The app is on screen and taking touches. Main thread.
    func sceneBecameActive() {
        guard Self.isTestBuild else { return }
        #if os(iOS)
        UserDefaults.standard.set(Self.buildNumber, forKey: Self.foregroundBuildKey)
        #endif
        watch.withLock { $0.setArmed(true) }
    }

    /// A banner, Control Center or the app switcher is over the app. It may be swiped away from
    /// here without ever reaching the background, so the mark goes now: what it then catches is
    /// a run that died while really in use (a frozen app cannot get here to take it away).
    /// Main thread.
    func sceneBecameInactive() {
        #if os(iOS)
        if Self.isTestBuild { UserDefaults.standard.removeObject(forKey: Self.foregroundBuildKey) }
        #endif
        watch.withLock { $0.setArmed(false) }
    }

    /// The app has left the screen in good order. Main thread.
    func sceneWentToBackground() {
        #if os(iOS)
        UserDefaults.standard.removeObject(forKey: Self.foregroundBuildKey)
        #endif
        watch.withLock { $0.setArmed(false) }
    }

    #if os(macOS)
    /// The Mac's mark of a run that ended on screen. Quitting there does not pass through the
    /// background, so the mark follows the app: set while it is the frontmost app, taken away when
    /// another app comes to the front, when the window closes (which quits the game) and when it
    /// quits. A Mac has no memory warnings to listen for. Main thread, once, from `start`.
    private func observeMacApp() {
        let nc = NotificationCenter.default
        let key = Self.foregroundBuildKey
        let build = Self.buildNumber
        let markOnScreen: @Sendable () -> Void = { UserDefaults.standard.set(build, forKey: key) }
        let clearMark: @Sendable () -> Void = { UserDefaults.standard.removeObject(forKey: key) }
        _ = nc.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            markOnScreen()
        }
        _ = nc.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
            clearMark()
        }
        _ = nc.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: .main) { _ in
            clearMark()
        }
        _ = nc.addObserver(forName: NSWindow.willCloseNotification, object: nil, queue: .main) { note in
            // The game's own window, not a sheet or a panel closing over it.
            let isGameWindow = MainActor.assumeIsolated {
                guard let window = note.object as? NSWindow else { return false }
                return window.sheetParent == nil && window.canBecomeMain
            }
            if isGameWindow { clearMark() }
        }
        // Started before the app came to the front, as a rule; if it is in front already, the
        // notification above has been missed. (`NSApp` is still nil when this runs that early.)
        let alreadyInFront = MainActor.assumeIsolated { NSApp?.isActive == true }
        if alreadyInFront { markOnScreen() }
    }
    #endif

    // MARK: - Frame rate

    /// Notes the frame rate when it moves from one band to another (smooth, 60, slow, crawling),
    /// at most every few seconds. The reading only arrives when it changes, so a move that comes
    /// too soon after the last line is looked at again once the wait is over: a slow-down that
    /// stays is not missed. Main thread.
    func noteFps(_ fps: Int) {
        guard Self.isTestBuild else { return }
        latestFps = fps
        let bucket = Self.fpsBucket(fps)
        guard bucket != lastFpsBucket else { return }
        let wait = Self.fpsNoteGapSec - (Self.uptime() - lastFpsNoteUptime)
        if wait > 0 {
            guard !fpsRecheckPending else { return }
            fpsRecheckPending = true
            DispatchQueue.main.asyncAfter(deadline: .now() + wait + 0.05) { [self] in
                fpsRecheckPending = false
                noteFps(latestFps)
            }
            return
        }
        lastFpsBucket = bucket
        lastFpsNoteUptime = Self.uptime()
        diary.note("frame rate \(fps)", rememberAsLast: false)
    }

    /// A `FrameMeter` window (every 10 s while drawing): how many frames came late and the longest
    /// gap, beside the haptic patterns played then, so a stutter can be matched to a screen and to
    /// haptics. Not remembered as what the app was last doing. Main thread.
    func noteFrames(_ s: FrameMeter.Summary, screen: String, haptics: Int) {
        guard Self.isTestBuild else { return }
        // At most one line every 30 s (a smooth stretch once a minute), so frame lines never crowd
        // out what the diary is for: it keeps its last few hundred lines.
        let now = Self.uptime()
        let smooth = s.stalls == 0 && s.late < 12
        // `--frame-log` (test builds, for measuring on a phone): every window, also on the console.
        if !Self.logsEveryFrameWindow, now - lastFramesNoteUptime < (smooth ? 60 : 30) { return }
        lastFramesNoteUptime = now
        let longestMs = Int((s.longestGapSec * 1000).rounded())
        let line = "frames on \(screen): \(s.fps) fps (usual \(s.usualFps)), \(s.late) late, \(s.stalls) over 50 ms, longest \(longestMs) ms; own update longest \(Self.oneDecimal(s.longestWorkSec * 1000)) ms, \(s.slowWork) over 8 ms; music wait longest \(Self.oneDecimal(s.longestAudioSec * 1000)) ms; haptics \(haptics)"
        if Self.logsEveryFrameWindow { print("FRAMES \(line); heat \(Self.name(ProcessInfo.processInfo.thermalState))") }
        diary.note(line, rememberAsLast: false)
    }

    private static let fpsNoteGapSec: Double = 3
    private static func fpsBucket(_ fps: Int) -> Int {
        fps >= 100 ? 3 : (fps >= 50 ? 2 : (fps >= 28 ? 1 : 0))
    }

    // MARK: - System events

    private func observeSystem() {
        let nc = NotificationCenter.default
        let diary = self.diary
        _ = nc.addObserver(forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: nil) { _ in
            diary.note("heat \(Self.name(ProcessInfo.processInfo.thermalState))", rememberAsLast: false)
        }
        _ = nc.addObserver(forName: .NSProcessInfoPowerStateDidChange, object: nil, queue: nil) { _ in
            diary.note("low power \(ProcessInfo.processInfo.isLowPowerModeEnabled ? "on" : "off")", rememberAsLast: false)
        }
        #if os(iOS)
        _ = nc.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: nil) { _ in
            diary.note("memory warning", rememberAsLast: false)
        }
        _ = nc.addObserver(forName: AVAudioSession.mediaServicesWereLostNotification, object: nil, queue: nil) { _ in
            diary.note("sound: the system's media services were lost")
        }
        _ = nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { _ in
            diary.note("sound: the system's media services were reset")
        }
        #endif
    }

    // MARK: - Watchdog

    private func startWatch() {
        let timer = DispatchSource.makeTimerSource(queue: watchQueue)
        timer.schedule(deadline: .now() + 1.0, repeating: 1.0, leeway: .milliseconds(100))
        timer.setEventHandler { [weak self] in self?.watchTick() }
        timer.resume()
        watchTimer = timer
    }

    private func watchTick() {
        let now = Self.uptime()
        switch watch.withLock({ $0.tick(nowSec: now) }) {
        case .none:
            break
        case .ping:
            DispatchQueue.main.async { [self] in
                let answeredAt = Self.uptime()
                if let gone = watch.withLock({ $0.mainAnswered(nowSec: answeredAt) }) {
                    diary.note("main thread answers again after \(Self.oneDecimal(gone)) s", rememberAsLast: false)
                }
            }
        case .report(let stalledSec):
            // Written before this returns: the app may be closed the next moment.
            diary.noteNow("HANG main thread has not answered for \(Self.oneDecimal(stalledSec)) s • last: \(diary.lastNote)")
        }
    }

    // MARK: - Erase Save

    /// Erase Save erases everything the app has kept: the diary, the system's reports and the
    /// mark of the last run. Main thread.
    func eraseEverything() -> Bool {
        UserDefaults.standard.removeObject(forKey: Self.foregroundBuildKey)
        // Erased while the game is on screen: the mark of this run comes straight back.
        if Self.isTestBuild, watch.withLock({ $0.armed }) {
            UserDefaults.standard.set(Self.buildNumber, forKey: Self.foregroundBuildKey)
        }
        // Order erase with both report delivery and sharing. A share immediately
        // after a successful reset must never pick up a report from the old save.
        return watchQueue.sync {
            let cleared = diary.clear()
            let removedExport = Self.removeIfPresent(Self.exportFileURL)
            guard let directory else {
                guard let folder = Self.diagnosticsFolder else { return false }
                return Self.removeIfPresent(folder) && removedExport && cleared
            }
            do {
                var removedReports = true
                for name in try Self.reportNames(in: directory) {
                    if !Self.removeIfPresent(directory.appendingPathComponent(name)) { removedReports = false }
                }
                return cleared && removedExport && removedReports
            } catch {
                return false
            }
        }
    }

    private static func removeIfPresent(_ url: URL) -> Bool {
        do {
            try FileManager.default.removeItem(at: url)
            return true
        } catch CocoaError.fileNoSuchFile {
            return true
        } catch {
            return false
        }
    }

    private static var diagnosticsFolder: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("MouthLifeDiagnostics", isDirectory: true)
    }

    /// The folder a test build writes its diary and reports to, removed whole in a build that keeps
    /// no diary (found without creating it).
    private func removeLeftoverDiagnostics() {
        guard let folder = Self.diagnosticsFolder else { return }
        watchQueue.async { _ = Self.removeIfPresent(folder) }
    }

    // MARK: - Sharing

    /// The diary and the newest system reports as one text file, for the share sheet.
    func writeExportFile() throws -> URL {
        try watchQueue.sync { try writeExportOnQueue() }
    }

    private func writeExportOnQueue() throws -> URL {
        var out = diary.text()
        if let directory {
            for name in try Self.reportNames(in: directory).reversed() {
                guard let data = try? Data(contentsOf: directory.appendingPathComponent(name)) else { continue }
                out += "\n=== system report \(name) ===\n"
                out += String(decoding: data.prefix(150_000), as: UTF8.self)
                out += "\n"
            }
        }
        let url = Self.exportFileURL
        try Data(out.utf8).write(to: url, options: .atomic)
        return url
    }

    private static var exportFileURL: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("MouthLife-test-diary.txt")
    }

    /// The saved system reports' file names, oldest first (the name starts with its time).
    private static func reportNames(in directory: URL) throws -> [String] {
        let names = try FileManager.default.contentsOfDirectory(atPath: directory.path)
        return names.filter { $0.hasPrefix(reportPrefix) && $0.hasSuffix(".json") }.sorted()
    }

    private func saveSystemReport(_ json: Data) {
        guard let directory else { return }
        let name = "\(Self.reportPrefix)\(Int(Date().timeIntervalSince1970))-\(UUID().uuidString.prefix(8)).json"
        try? json.write(to: directory.appendingPathComponent(name), options: .atomic)
        guard let names = try? Self.reportNames(in: directory) else { return }
        for old in names.dropLast(Self.reportsKept) {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(old))
        }
    }

    // MARK: - Small helpers

    /// Seconds on a clock that stands still while the device sleeps.
    private static func uptime() -> Double {
        Double(DispatchTime.now().uptimeNanoseconds) / 1_000_000_000
    }

    private static func oneDecimal(_ value: Double) -> String {
        String(format: "%.1f", value)
    }

    static func name(_ state: ProcessInfo.ThermalState) -> String {
        switch state {
        case .nominal: return "nominal"
        case .fair: return "fair"
        case .serious: return "serious"
        case .critical: return "critical"
        @unknown default: return "unknown"
        }
    }

    /// The hardware's own name ("iPhone13,3"), which says more than "iPhone".
    private static func deviceModel() -> String {
        var system = utsname()
        uname(&system)
        return withUnsafeBytes(of: &system.machine) { raw in
            String(decoding: raw.prefix(while: { $0 != 0 }), as: UTF8.self)
        }
    }
}

#if os(iOS) || os(macOS)
extension AppDiagnostics: MXMetricManagerSubscriber {
    /// The system's crash and hang reports for earlier runs. Called on a background thread.
    func didReceive(_ payloads: [MXDiagnosticPayload]) {
        for payload in payloads {
            let crashes = payload.crashDiagnostics?.count ?? 0
            let hangs = payload.hangDiagnostics?.count ?? 0
            let cpu = payload.cpuExceptionDiagnostics?.count ?? 0
            diary.note("system report arrived: \(crashes) crash, \(hangs) hang, \(cpu) cpu", rememberAsLast: false)
            let json = payload.jsonRepresentation()
            watchQueue.async { [self] in saveSystemReport(json) }
        }
    }
}
#endif

/// The test diary as a file for the share sheet, written only when someone really shares it.
struct TestDiaryFile: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: .plainText) { _ in
            SentTransferredFile(try AppDiagnostics.shared.writeExportFile())
        }
    }
}
