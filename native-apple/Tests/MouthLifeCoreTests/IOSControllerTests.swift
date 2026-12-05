import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 3.4, the controller on iPad and iPhone (DESIGN §2.11 "Apple controller", §2.13, §6 row 3.4,
/// Q16; pre-code nav §6). The one pad owner (`StageGamepad`) and its menu routes are the Mac's, now
/// built for iOS too; this pins the iOS route facts, X14 on the pure core with the iPhone's three
/// inputs, the Info.plist keys and the wiring. X4-iOS and X14-iOS with a synthetic controller on the
/// simulators, and I1 on a device, are QA checks.
final class IOSControllerTests: XCTestCase {
    // MARK: The route (acceptance 3.4 item 1)

    private func ios(_ change: (inout PadRouteFacts.IOS) -> Void = { _ in }) -> PadRouteFacts {
        var s = PadRouteFacts.IOS()
        s.foregroundActive = true
        s.stageLive = true
        change(&s)
        return PadRouteFacts(ios: s)
    }

    func testTheStageRouteIsLiveOnlyWhenTheStageIsAtPlayInFront() {
        XCTAssertEqual(PadRoute.choose(ios()), .stage)
        XCTAssertEqual(PadRoute.choose(ios { $0.foregroundActive = false }), .none, "background, lock, Control Center, the app switcher")
        XCTAssertEqual(PadRoute.choose(ios { $0.resigning = true }), .none, "on its way out")
        XCTAssertEqual(PadRoute.choose(ios { $0.sheetPresented = true }), .none, "a sheet is up")
        XCTAssertEqual(PadRoute.choose(ios { $0.finale = true }), .none)
        XCTAssertEqual(PadRoute.choose(ios { $0.paused = true }), .none, "paused, card not mounted yet")
        XCTAssertEqual(PadRoute.choose(ios { $0.stageSuspended = true }), .none)
        XCTAssertEqual(PadRoute.choose(ios { $0.stageLive = false }), .none, "Home, 2-Min Brush, a finished stage")
    }

    func testThePauseCardAndTheControlsScreenTakeItOnIOS() {
        XCTAssertEqual(PadRoute.choose(ios { $0.pauseCardMounted = true; $0.paused = true }), .pauseCard)
        // The Controls screen as a sheet over the card: it wins, and Menu or B closes only it.
        XCTAssertEqual(PadRoute.choose(ios { $0.pauseCardMounted = true; $0.paused = true; $0.sheetPresented = true; $0.controlsShowing = true }), .controls)
        // From Settings (a sheet over Home): no stage.
        var home = PadRouteFacts.IOS()
        home.foregroundActive = true
        home.sheetPresented = true
        home.controlsShowing = true
        XCTAssertEqual(PadRoute.choose(PadRouteFacts(ios: home)), .controls)
        home.foregroundActive = false
        XCTAssertEqual(PadRoute.choose(PadRouteFacts(ios: home)), .none)
    }

    // MARK: X14-iOS on the pure core (acceptance 3.4 item 5)

    /// The iPhone's Controls screen as the screen model builds it: Touch, Keyboard & Mouse and
    /// Controller, the real ids, the real remap model, the real pause card ids. Only the screen's own
    /// reactions (what a registered action does) are written here, as `ControlsScreen` does them.
    private struct IOSApp {
        enum Screen { case stage, pause, controls }
        var nav = MenuNavigator()
        var t = 0.0
        var screen = Screen.stage
        var input = ControlsGuide.Input.pad
        var remap = ControlsRemap(raw: nil, platform: .ios, version: .legacy)
        var panelReturn: String?
        var log: [String] = []
        let platform: ControlsGuide.Platform

        init(platform: ControlsGuide.Platform) { self.platform = platform }

        var env: ControlsGuide.Env {
            var env = ControlsGuide.Env(platform: platform)
            env.iosKeyboard = true
            env.iosController = true
            env.padName = "Xbox Wireless Controller"
            env.lastGameplayInput = .pad
            return env
        }

        var inputs: [ControlsGuide.Input] { ControlsGuide.inputs(env).map(\.input) }

        var controlsIDs: [String] {
            let model = remap.model
            var s = ControlsScreenIDs.Screen(
                block: ControlsGuide.howButtonsWork(env, input: input, scrubMode: model.scrubMode, flossMode: model.flossMode,
                                                    surgeMode: model.surgeMode),
                inputCount: inputs.count, input: input,
                options: ControlsGuide.options(input, platform: platform, duoFoldSeen: false)
            )
            if input != .touch {
                let cls: BindingClass = input == .pad ? .pad : .kbm
                var guide = ControlsGuide.Options(platform: platform, table: remap.table)
                guide.scrubMode = model.scrubMode
                s.remapRows = ControlsGuide.rows(input, guide).flatMap(\.rows)
                s.remapClass = cls
                s.swapSticks = cls == .pad
                s.buttonNames = cls == .pad
            }
            s.panel = remap.panel
            if let target = remap.target, case .list = remap.panel { s.listTokens = remap.listTokens(target) }
            return ControlsScreenIDs.ordered(s)
        }

        /// `PadCursorController.setOrder`.
        mutating func refresh(prefer: String? = nil) {
            nav.cursor.setIds(controlsIDs, prefer: prefer)
        }

        static func supports(_ id: String, _ cmd: MenuCommand) -> Bool {
            if id.hasPrefix("controls.how.") || id == ControlsScreenIDs.switcher { return [.left, .right].contains(cmd) }
            return cmd == .activate
        }

        mutating func press(_ s: MenuPadSample) {
            t += 0.05
            if screen == .stage {
                if s.menu {
                    screen = .pause
                    nav.enter(ids: PauseCardIDs.ordered(noticeShown: false), focus: PauseCardIDs.focus(noticeShown: false), sample: s)
                    log.append("paused")
                }
                return
            }
            switch nav.step(s, now: t, supports: Self.supports) {
            case .none, .moved: break
            case let .control(id, cmd): control(id, cmd, held: s)
            case let .screen(cmd): screenCommand(cmd, held: s)
            }
            t += 0.05
            _ = nav.step(.neutral, now: t) { _, _ in false }
        }

        mutating func control(_ id: String, _ cmd: MenuCommand, held: MenuPadSample) {
            if screen == .pause {
                switch id {
                case PauseCardIDs.controls:
                    screen = .controls
                    input = ControlsGuide.opensOn(env)
                    nav.enter(ids: controlsIDs, sample: held)
                    log.append("controls on \(input.rawValue)")
                case PauseCardIDs.resume:
                    screen = .stage
                    log.append("resumed")
                default: break
                }
                return
            }
            let table = remap.table
            switch (id, cmd) {
            case (ControlsScreenIDs.howScrub, .right):
                let choices: [ScrubMode] = [.hold, .toggle, .auto]
                let at = choices.firstIndex(of: remap.model.scrubMode)!
                if at + 1 < choices.count { _ = remap.setScrubMode(choices[at + 1]); log.append("scrub \(choices[at + 1].rawValue)") }
                refresh()
            case (ControlsScreenIDs.row(.kbm, .floss), .activate):
                panelReturn = id
                remap.openChip(.floss, .kbm, token: table.kbm[.floss]![0])
                refresh(prefer: controlsIDs.first)
            case (ControlsScreenIDs.chipChange, .activate):
                if case let .chip(action, cls, token, _) = remap.panel { remap.beginChange(action, cls, oldToken: token) }
                refresh(prefer: controlsIDs.first)
            case (ControlsScreenIDs.captureList, .activate):
                remap.chooseFromList()
                refresh(prefer: controlsIDs.first)
            case (ControlsScreenIDs.conflict(.swap), .activate):
                if remap.resolve(.swap) == .stored { log.append("swapped") }
                refresh(prefer: panelReturn)
            case (ControlsScreenIDs.resetAll, .activate):
                panelReturn = id
                remap.askReset(.all)
                refresh(prefer: controlsIDs.first)
            case (ControlsScreenIDs.confirmReset, .activate):
                if remap.confirmReset() == .stored { log.append("reset") }
                refresh(prefer: panelReturn)
            default:
                if id.hasPrefix("controls.list.k:") {
                    _ = remap.choose(String(id.dropFirst("controls.list.".count)))
                    refresh(prefer: controlsIDs.first)
                }
            }
        }

        mutating func screenCommand(_ cmd: MenuCommand, held: MenuPadSample) {
            switch (screen, cmd) {
            case (.controls, .prevSection), (.controls, .nextSection):
                let list = inputs
                let at = list.firstIndex(of: input)!
                input = list[(at + (cmd == .nextSection ? 1 : -1) + list.count) % list.count]
                refresh()
                log.append("input \(input.rawValue)")
            case (.controls, .back), (.controls, .menu):
                if remap.panel != nil {
                    remap.cancel()
                    refresh(prefer: panelReturn)
                } else {
                    screen = .pause
                    nav.enter(ids: PauseCardIDs.ordered(noticeShown: false), focus: PauseCardIDs.controls, sample: held)
                    log.append("closed controls")
                }
            case (.pause, .back), (.pause, .menu):
                screen = .stage
                log.append("resumed")
            default: break
            }
        }

        var cursor: String? { screen == .stage ? nil : nav.cursor.current }
    }

    private func runX14(_ platform: ControlsGuide.Platform) {
        var app = IOSApp(platform: platform)
        func press(_ s: MenuPadSample, times: Int = 1) { for _ in 0..<times { app.press(s) } }

        press(MenuPadSample(menu: true))                        // 1. Menu opens the pause card
        XCTAssertEqual(app.cursor, PauseCardIDs.resume)
        press(MenuPadSample(menu: true))                        //    still held: nothing
        XCTAssertEqual(app.screen, .pause)
        press(MenuPadSample(up: true))                          // 2. D-pad to Controls (above Resume)
        XCTAssertEqual(app.cursor, PauseCardIDs.controls)
        press(MenuPadSample(a: true))                           //    and activate: opens on the Controller
        XCTAssertEqual(app.input, .pad)
        XCTAssertEqual(app.cursor, ControlsScreenIDs.howScrub)
        // 3. Keyboard & Mouse. iOS has three inputs (Touch, Keyboard & Mouse, Controller), so from the
        //    Controller the left bumper is the neighbour (the right one wraps to Touch).
        press(MenuPadSample(lb: true))
        XCTAssertEqual(app.input, .kbm)
        XCTAssertEqual(app.cursor, ControlsScreenIDs.howScrub, "the cursor stays where it was")
        // 4. Down to Floss: Scrub, Floss and Surge choices, the switcher, the tutorial, Move, Scrub, Floss.
        press(MenuPadSample(down: true), times: 7)
        XCTAssertEqual(app.cursor, ControlsScreenIDs.row(.kbm, .floss))
        press(MenuPadSample(a: true))                           //    its chip: Change
        XCTAssertEqual(app.cursor, ControlsScreenIDs.chipChange)
        press(MenuPadSample(a: true))                           //    capture: Choose from a list…
        XCTAssertEqual(app.cursor, ControlsScreenIDs.captureList)
        press(MenuPadSample(a: true))                           //    the list
        let list = app.controlsIDs
        let scan = try! XCTUnwrap(list.firstIndex(of: ControlsScreenIDs.listItem("k:21")), "R, Scan's key, is offered")
        press(MenuPadSample(down: true), times: scan)
        XCTAssertEqual(app.cursor, ControlsScreenIDs.listItem("k:21"))
        press(MenuPadSample(a: true))                           //    pick it: the conflict prompt, Swap first
        XCTAssertEqual(app.cursor, ControlsScreenIDs.conflict(.swap))
        press(MenuPadSample(a: true))                           //    Swap
        XCTAssertEqual(app.cursor, ControlsScreenIDs.row(.kbm, .floss), "back to the row")
        XCTAssertEqual(app.remap.table.kbm[.floss], ["k:21"])
        XCTAssertEqual(app.remap.table.kbm[.scan], ["k:8"])
        press(MenuPadSample(up: true), times: 7)                // 5. up to the Scrub choice
        XCTAssertEqual(app.cursor, ControlsScreenIDs.howScrub)
        press(MenuPadSample(right: true), times: 2)             //    right twice: Automatic
        XCTAssertEqual(app.remap.model.scrubMode, .auto)
        press(MenuPadSample(up: true))                          // 6. up wraps to Reset all
        XCTAssertEqual(app.cursor, ControlsScreenIDs.resetAll)
        press(MenuPadSample(a: true))
        XCTAssertEqual(app.cursor, ControlsScreenIDs.confirmReset)
        press(MenuPadSample(a: true))                           //    confirm
        XCTAssertEqual(app.cursor, ControlsScreenIDs.resetAll)
        XCTAssertEqual(app.remap.table, ControlBindings.defaults(.legacy, .ios))
        press(MenuPadSample(b: true))                           // 7. B closes only Controls
        XCTAssertEqual(app.screen, .pause)
        XCTAssertEqual(app.cursor, PauseCardIDs.controls)
        press(MenuPadSample(menu: true))                        //    Menu resumes
        XCTAssertNil(app.cursor)

        XCTAssertEqual(app.log, ["paused", "controls on pad", "input kbm", "swapped", "scrub toggle", "scrub auto", "reset",
                                 "closed controls", "resumed"], "each side effect exactly once (\(platform))")
    }

    func testX14OnThePureCoreOnIPhoneAndIPad() {
        runX14(.iphone)
        runX14(.ipad)
    }

    // MARK: Info.plist (Q16; acceptance 3.4 item 10)

    func testTheInfoPlistDeclaresOnlyTheExtendedGamepadProfile() throws {
        let url = ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Info.plist")
        let plist = try XCTUnwrap(PropertyListSerialization.propertyList(from: Data(contentsOf: url), format: nil) as? [String: Any])
        // Pre-code nav §6 item 10: GCSupportsControllerUserInteraction waits for the iOS S2 result
        // (does the system turn pad input into UI events), which needs a real pad.
        XCTAssertNil(plist["GCSupportsControllerUserInteraction"], "added only once S2 on iOS shows it is needed and harmless")
        let profiles = try XCTUnwrap(plist["GCSupportedGameControllers"] as? [[String: Any]])
        XCTAssertEqual(profiles.compactMap { $0["ProfileName"] as? String }, ["ExtendedGamepad"])
        XCTAssertNil(plist["GCRequiresControllerUserInteraction"], "touch stays the default: a controller is supported, never required")
    }

    // MARK: The app's wiring (source text)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testTheOnePadOwnerIsBuiltForIOS() throws {
        let pad = try source("native-apple/MouthLifeApp/Render/StageGamepad.swift")
        XCTAssertFalse(pad.contains("#if os(macOS)"), "the same owner on every OS")
        XCTAssertFalse(pad.contains("import AppKit"))
        XCTAssertTrue(pad.contains("final class StageGamepad"))
        XCTAssertFalse(FileManager.default.fileExists(atPath: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Render/MacStageGamepad.swift").path))
    }

    func testTheIOSViewportOwnsTheControllerThroughTheRoute() throws {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let start = try XCTUnwrap(view.range(of: "#if canImport(UIKit)"))
        let end = try XCTUnwrap(view.range(of: "#elseif canImport(AppKit)"))
        let uikit = String(view[start.upperBound..<end.lowerBound])
        for needle in [
            "StageGamepad(",
            "PadRoute.choose(PadRouteFacts(ios:",
            "PadCursorController.active",
            "PadCursorController.activeDidChange",
            "ControlsScreen.openedNotification",
            "gamepad?.suspend()",
            "UIApplication.didBecomeActiveNotification",
            "mountPauseCard(",
        ] {
            XCTAssertTrue(uikit.contains(needle), needle)
        }
    }

    func testTheGlyphsAndTheSourceFollowTheStoredSettingsOnIOS() throws {
        let glyphs = try source("native-apple/MouthLifeApp/Render/PadGlyphProvider.swift")
        XCTAssertFalse(glyphs.contains("iPhone and iPad do not read the controls settings in this release"))
        let sourceFn = try XCTUnwrap(glyphs.range(of: "static func source(_ controller: GCController) -> PadInputSource {"))
        XCTAssertFalse(glyphs[sourceFn.upperBound...].prefix(300).contains("#if os(macOS)"), "F9 on iOS too")
        XCTAssertTrue(glyphs.contains("platform: .ios"), "the iOS legends read the iOS table")
    }

    func testThePauseCardMountsItsCursorOnEveryOS() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        let mount = try XCTUnwrap(hud.range(of: "mountPauseCard(pauseCard, for: gamepadPauseStage, cursor: pauseCursor)"))
        let before = hud[hud.startIndex..<mount.lowerBound]
        let lastIf = try XCTUnwrap(before.range(of: "#if", options: .backwards))
        let lastEnd = before.range(of: "#endif", options: .backwards)
        let insideMacOnly = before[lastIf.lowerBound...].hasPrefix("#if os(macOS)") && (lastEnd.map { $0.lowerBound < lastIf.lowerBound } ?? true)
        XCTAssertFalse(insideMacOnly, "the pause card's cursor is mounted on iPad and iPhone too")
    }
}
