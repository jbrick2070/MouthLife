import Foundation
@testable import MouthLifeCore

// A stage driven through the real controls path, test-only: physical presses go to the resolver,
// the resolver publishes into the mailbox, each fixed step takes it, merges it into the session
// command (zipActive and surgeAutoReady read from the session, as the step does) and steps the real
// WorldSession at 60 Hz. Its twin is tests/support/controlStage.ts. Used by the 2.6a session vectors
// (A7 Floss repeat, A8 Surge auto-fire, hands-free).

let stageDt: Double = 1.0 / 60.0

/// Today's web keys (legacy table): E Floss, Q Surge, R Scan, Space scrub, W up.
enum StageKey {
    static let floss = "k:8"
    static let surge = "k:20"
    static let scan = "k:21"
    static let scrub = "k:44"
    static let up = "k:26"
}

final class ControlStage {
    let session: WorldSession
    var resolver: ControlResolver
    var mailbox = ControlMailbox()
    var mergeState = ControlMergeState()
    var analog = ControlResolver.Analog()
    private(set) var steps = 0
    /// Step numbers (1-based count after the step) of each Floss slice, and whether it zipped.
    private(set) var slices: [(step: Int, zipped: Bool)] = []
    private(set) var rinses: [Int] = []
    private(set) var readies: [Int] = []

    init(_ cart: WorldCartridge, mode: ActivePlayMode, settings: ControlResolver.Settings, editSave: ((inout MouthLifeSaveV2) -> Void)? = nil) {
        var save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        editSave?(&save)
        let events = EventBus()
        session = WorldSession(cartridge: cart, save: save, mode: mode, events: events)
        resolver = ControlResolver(table: ControlBindings.effectiveTable(ControlModel.parse(nil), platform: .web, version: .legacy), settings: settings)
        events.subscribe { [unowned self] event in
            switch event {
            case .flossSliced(_, _, _, _, let zipped, _): slices.append((steps + 1, zipped))
            case .rinseSurged: rinses.append(steps + 1)
            case .surgeReady: readies.append(steps + 1)
            default: break
            }
        }
    }

    func press(_ token: String, aim: Vec2? = nil) {
        _ = resolver.press(token, lane: .dom, fresh: true, aim: aim)
    }

    func release(_ token: String) {
        resolver.release(token, lane: .dom)
    }

    /// A let-go (pause, a mode change, a screen change): the resolver and the merge state.
    func letGo() {
        resolver.letGo()
        mergeState = ControlMergeState()
    }

    /// One fixed step through the controls path; returns the command the session got.
    @discardableResult
    func step(_ base: SessionInputCommand = .idle) -> SessionInputCommand {
        resolver.publish(into: &mailbox, analog: analog)
        let cmd = ControlMerge.merge(base, mailbox.take(), probe: session.probePos, flossLength: GameConfig.flossLength,
                                     zipActive: session.probeZip != nil, surgeAutoReady: session.surgeAutoFireReady, state: &mergeState)
        session.step(dt: stageDt, input: cmd)
        steps += 1
        return cmd
    }

    func run(_ n: Int, _ base: SessionInputCommand = .idle) {
        for _ in 0..<n { step(base) }
    }
}
