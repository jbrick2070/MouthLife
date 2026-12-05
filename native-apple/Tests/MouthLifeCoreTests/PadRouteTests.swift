import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b wiring on the Mac: which screen owns the one controller (`PadRoute`), the pause card's
/// cursor ids, and the handoffs between the stage route and the menu routes. The adapter
/// (`MacStageGamepad`) only reads the controller and calls these; X14 with a synthetic controller and
/// M12 with a real one are for QA and the owner.
final class PadRouteTests: XCTestCase {
    // MARK: Route arbitration

    private func facts(_ change: (inout PadRouteFacts) -> Void = { _ in }) -> PadRouteFacts {
        var f = PadRouteFacts()
        f.appActive = true
        f.stageLive = true
        f.stageWindowKey = true
        change(&f)
        return f
    }

    func testAStageAtPlayOwnsTheController() {
        XCTAssertEqual(PadRoute.choose(facts()), .stage)
        XCTAssertEqual(PadRoute.choose(facts { $0.stageSuspended = true }), .none, "Escape or the HUD suspended it")
        XCTAssertEqual(PadRoute.choose(facts { $0.paused = true }), .none, "paused, and the card is not mounted yet")
        XCTAssertEqual(PadRoute.choose(facts { $0.finale = true }), .none)
        XCTAssertEqual(PadRoute.choose(facts { $0.stageWindowKey = false }), .none, "a sheet or another window is in front")
        XCTAssertEqual(PadRoute.choose(facts { $0.stageLive = false }), .none, "Home, a brush or a finished stage")
    }

    func testTheMountedPauseCardOwnsItWhilePaused() {
        XCTAssertEqual(PadRoute.choose(facts { $0.pauseCardMounted = true; $0.paused = true }), .pauseCard)
        XCTAssertEqual(PadRoute.choose(facts { $0.pauseCardMounted = true }), .none, "mounted before the pause reached the game")
        XCTAssertEqual(PadRoute.choose(facts { $0.pauseCardMounted = true; $0.paused = true; $0.stageWindowKey = false }), .none)
    }

    func testTheControlsScreenOwnsItWheneverItsWindowIsKeyFromAnyEntry() {
        // Over the pause card (its sheet is key, so the stage window is not).
        XCTAssertEqual(PadRoute.choose(facts { $0.pauseCardMounted = true; $0.paused = true; $0.stageWindowKey = false; $0.controlsWindowKey = true }), .controls)
        // From Home or Settings: no stage at all.
        var home = PadRouteFacts()
        home.appActive = true
        home.controlsWindowKey = true
        XCTAssertEqual(PadRoute.choose(home), .controls)
        // A finale cannot cover an open Controls screen, but the screen wins if both are reported.
        XCTAssertEqual(PadRoute.choose(facts { $0.controlsWindowKey = true; $0.finale = true }), .controls)
    }

    func testNothingOwnsItWhileTheAppIsNotInFront() {
        XCTAssertEqual(PadRoute.choose(facts { $0.appActive = false }), .none)
        XCTAssertEqual(PadRoute.choose(facts { $0.appActive = false; $0.controlsWindowKey = true }), .none)
        XCTAssertEqual(PadRoute.choose(facts { $0.modalWindow = true; $0.controlsWindowKey = true }), .none)
        XCTAssertEqual(PadRoute.choose(PadRouteFacts()), .none)
    }

    // MARK: The pause card's cursor

    func testThePauseCardRegistersResumeControlsExitAndTheNoticeButtons() {
        XCTAssertEqual(PauseCardIDs.ordered(noticeShown: false), ["pause.controls", "pause.resume", "pause.exit"],
                       "the card's own order, top to bottom")
        XCTAssertEqual(PauseCardIDs.focus(noticeShown: false), "pause.resume", "the cursor starts where Return goes")
        XCTAssertEqual(PauseCardIDs.ordered(noticeShown: true),
                       ["pause.notice.ok", "pause.notice.change", "pause.controls", "pause.resume", "pause.exit"])
        XCTAssertEqual(PauseCardIDs.focus(noticeShown: true), "pause.notice.ok", "the layout notice's OK first")
    }

    // MARK: The menu sample

    func testTheMenuSampleComesFromTheStandardValuesWithTheFixedMenuButtonsOnly() {
        var s = PadSampler.Sample()
        s[.buttonA] = 1
        s[.dpadDown] = 1
        s[.buttonX] = 1
        s[.rightTrigger] = 1
        s.leftStick = Vec2(x: 0.2, z: 0.9)
        s.rightStick = Vec2(x: 1, z: 0)
        let menu = MenuPadSample(s)
        XCTAssertEqual(menu, MenuPadSample(a: true, down: true, stickX: 0.2, stickZ: -0.9),
                       "A and the D-pad; X, RT and the right stick never steer a menu; +Y up becomes -Z")
        XCTAssertFalse(MenuPadSample(s, connected: false).connected)
    }

    // MARK: Handoffs (§5.6: a fresh press after every change of owner)

    private static let controlsIds = ["controls.how.scrub", "controls.switcher", "controls.tutorial", "controls.reset.input", "controls.reset.all"]

    private static func supports(_ id: String, _ command: MenuCommand) -> Bool { command == .activate }

    private func held(_ elements: [PadButtons.Element]) -> PadSampler.Sample {
        var s = PadSampler.Sample()
        for e in elements { s[e] = 1 }
        return s
    }

    func testAnAHeldIntoTheControlsScreenActivatesNothing() {
        // The pause card's A opened Controls; the Controls route takes the pad with A still down.
        var nav = MenuNavigator()
        let a = held([.buttonA])
        nav.enter(ids: Self.controlsIds, focus: "controls.tutorial", sample: MenuPadSample(a))
        for i in 0..<40 {
            XCTAssertEqual(nav.step(MenuPadSample(a), now: Double(i) * 0.05, supports: Self.supports), .none, "held A, step \(i)")
        }
        XCTAssertEqual(nav.step(MenuPadSample(held([])), now: 2.1, supports: Self.supports), .none)
        XCTAssertEqual(nav.step(MenuPadSample(a), now: 2.2, supports: Self.supports), .control("controls.tutorial", .activate),
                       "a fresh press activates")
    }

    func testAHeldDirectionIntoTheControlsScreenMovesNothing() {
        var nav = MenuNavigator()
        let down = held([.dpadDown])
        nav.enter(ids: Self.controlsIds, sample: MenuPadSample(down))
        for i in 0..<30 {
            XCTAssertEqual(nav.step(MenuPadSample(down), now: Double(i) * 0.1, supports: Self.supports), .none, "no repeat from a held D-pad")
        }
        _ = nav.step(MenuPadSample(held([])), now: 3.1, supports: Self.supports)
        XCTAssertEqual(nav.step(MenuPadSample(down), now: 3.2, supports: Self.supports), .moved("controls.switcher"))
    }

    /// The stage route after a menu: the sampler and the live table, as the adapter wires them.
    private struct Stage {
        var sampler = PadSampler()
        var controls: StageControls
        var mailbox = ControlMailbox()

        init(stored: String?, baseline: PadSampler.Sample) {
            controls = StageControls(stored: stored, platform: .mac)
            sampler.baseline(baseline)
            if sampler.isArmed { controls.rearm(.pad, tokens: PadSampler.allTokens) }
        }

        mutating func update(_ change: PadSampler.Change) {
            let wasArmed = sampler.isArmed
            guard let out = sampler.update(change) else {
                if !wasArmed, sampler.isArmed { controls.rearm(.pad, tokens: PadSampler.allTokens) }
                return
            }
            _ = controls.applyPad(out)
            controls.publish(into: &mailbox)
        }

        mutating func step() -> ControlMailbox { mailbox.take() }
    }

    func testOnResumeAHeldADoesNotFloss() {
        // A table where A Flosses (the 2.12 defaults do this; today a stored override does).
        let stored = #"{"v":1,"pad":{"floss":["p:0"]}}"#
        XCTAssertEqual(StageControls(stored: stored, platform: .mac).action("p:0"), .floss)

        // The pause card's cursor is on Resume; A activates it.
        var nav = MenuNavigator()
        nav.enter(ids: PauseCardIDs.ordered(noticeShown: false), focus: PauseCardIDs.focus(noticeShown: false), sample: .neutral)
        let a = held([.buttonA])
        XCTAssertEqual(nav.step(MenuPadSample(a), now: 0.1, supports: Self.supports), .control("pause.resume", .activate))

        // The card closes; the stage route takes the pad with A still down.
        var stage = Stage(stored: stored, baseline: a)
        XCTAssertFalse(stage.sampler.isArmed)
        for _ in 0..<5 {
            stage.update(.button(.buttonA, 1))
            XCTAssertFalse(stage.step().flossFire, "the A that pressed Resume never Flosses")
        }
        stage.update(.button(.buttonA, 0))
        XCTAssertTrue(stage.sampler.isArmed)
        XCTAssertFalse(stage.step().flossFire)
        stage.update(.button(.buttonA, 1))
        XCTAssertTrue(stage.step().flossFire, "a fresh A Flosses")
    }

    func testMenuOrBInControlsClosesOnlyControlsAndASecondMenuResumes() {
        var f = facts { $0.pauseCardMounted = true; $0.paused = true }
        XCTAssertEqual(PadRoute.choose(f), .pauseCard)

        // The pause card: A on Controls opens the screen.
        var pause = MenuNavigator()
        pause.enter(ids: PauseCardIDs.ordered(noticeShown: false), focus: "pause.controls", sample: .neutral)
        XCTAssertEqual(pause.step(MenuPadSample(a: true), now: 0.1, supports: Self.supports), .control("pause.controls", .activate))

        // Its sheet is key: the Controls route takes the pad with A down.
        f.stageWindowKey = false
        f.controlsWindowKey = true
        XCTAssertEqual(PadRoute.choose(f), .controls)
        var controls = MenuNavigator()
        controls.enter(ids: Self.controlsIds, sample: MenuPadSample(a: true))
        _ = controls.step(.neutral, now: 0.2, supports: Self.supports)

        // Menu there is a screen command: the screen closes itself, never the card.
        XCTAssertEqual(controls.step(MenuPadSample(menu: true), now: 0.3, supports: Self.supports), .screen(.menu))
        f.controlsWindowKey = false
        f.stageWindowKey = true
        XCTAssertEqual(PadRoute.choose(f), .pauseCard, "still paused: the card owns the pad again")

        // The card takes it back with Menu still down: that Menu does not resume.
        pause.enter(ids: PauseCardIDs.ordered(noticeShown: false), focus: "pause.controls", sample: MenuPadSample(menu: true))
        for i in 0..<10 {
            XCTAssertEqual(pause.step(MenuPadSample(menu: true), now: 0.4 + Double(i) * 0.05, supports: Self.supports), .none)
        }
        XCTAssertEqual(pause.step(.neutral, now: 1.0, supports: Self.supports), .none)
        XCTAssertEqual(pause.step(MenuPadSample(menu: true), now: 1.1, supports: Self.supports), .screen(.menu), "a second Menu resumes")
        XCTAssertEqual(pause.cursor.current, "pause.controls")

        // B in Controls is the same: Back, a screen command.
        controls.enter(ids: Self.controlsIds, sample: .neutral)
        XCTAssertEqual(controls.step(MenuPadSample(b: true), now: 2.0, supports: Self.supports), .screen(.back))
    }

    // MARK: The app's wiring (source text, as the other native wiring tests read it)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testThePadOwnerFeedsTheCursorOfTheScreenThatOwnsIt() throws {
        let pad = try source("native-apple/MouthLifeApp/Render/MacStageGamepad.swift")
        for needle in [
            "case controls(ObjectIdentifier)",                  // the Controls screen is a menu screen of the one owner
            ".enter(MenuPadSample(",                            // entry: re-baseline with fresh-press arming
            ".step(MenuPadSample(",                             // every reading goes to the cursor
            "Timer(timeInterval:",                              // held directions repeat on a steady clock
            "RunLoop.main.add(timer, forMode: .common)",
            "CACurrentMediaTime()",
        ] {
            XCTAssertTrue(pad.contains(needle), needle)
        }
        XCTAssertFalse(pad.contains("receivePausedMenu"), "the pause card reads its cursor, not Menu alone")

        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        XCTAssertTrue(view.contains("PadRoute.choose("), "the viewport asks the pure arbitration")
        XCTAssertTrue(view.contains("PadCursorController.active"), "the Controls screen on top, from any entry")
        XCTAssertTrue(view.contains("PadCursorController.activeDidChange"), "a screen appearing or going re-routes the pad")
        XCTAssertTrue(view.contains("ControlsScreen.openedNotification"), "the screen opening lets go of gameplay input (§5.6)")
    }

    func testThePauseCardRegistersItsButtonsWithItsCursor() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        for needle in [
            ".padCursor(id: PauseCardIDs.resume", ".padCursor(id: PauseCardIDs.controls", ".padCursor(id: PauseCardIDs.exit",
            ".padCursor(id: PauseCardIDs.noticeOK", ".padCursor(id: PauseCardIDs.noticeChange",
            ".padCursorHost(pauseCursor, publishesActive: false)",
            "mountPauseCard(pauseCard, for: gamepadPauseStage, cursor: pauseCursor)",
        ] {
            XCTAssertTrue(hud.contains(needle), needle)
        }
    }

    func testTheControlsScreenLetsGoOnEntryAndTellsThePadOwnerWhereItIs() throws {
        let screen = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        XCTAssertTrue(screen.contains("static let openedNotification"))
        XCTAssertTrue(screen.contains("NotificationCenter.default.post(name: ControlsScreen.openedNotification"))
        XCTAssertTrue(screen.contains("static let activeDidChange"))
        XCTAssertTrue(screen.contains("weak var window: NSWindow?"), "the screen's own window: the route needs it to be key")
        let scene = try source("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift")
        XCTAssertTrue(scene.contains("ControlsRemap.changedNotification"), "a remap edit reaches the stage")
        XCTAssertTrue(scene.contains("stageControls.setTable(stored:"), "an edit is setTable: it lets go (§5.6)")
    }
}
