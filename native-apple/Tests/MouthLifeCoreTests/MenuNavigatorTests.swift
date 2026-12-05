import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b, the native menu navigator's pure core (K9; spike: docs/controls-2.8b-spike.md). The
/// samples are shared with the web's `readMenuGamepad` (tests/menuNav.test.ts); both read
/// tests/fixtures/controlBindings.json, menuNav. Repeat timing and entry arming are native only.
final class MenuNavigatorTests: XCTestCase {
    static var menuNav: [String: Any] { ControlModelTests.json["menuNav"] as! [String: Any] }

    static func sample(_ d: [String: Any]) -> MenuPadSample {
        func b(_ k: String) -> Bool { d[k] as? Bool ?? false }
        func n(_ k: String) -> Double { (d[k] as? NSNumber)?.doubleValue ?? 0 }
        return MenuPadSample(connected: d["connected"] as? Bool ?? true, a: b("a"), b: b("b"), lb: b("lb"), rb: b("rb"), menu: b("menu"),
                             up: b("up"), down: b("down"), left: b("left"), right: b("right"), stickX: n("stickX"), stickZ: n("stickZ"))
    }

    private func command(_ any: Any?) -> MenuCommand? { (any as? String).map { MenuCommand(rawValue: $0)! } }

    // MARK: Shared samples (A twin of the web's menu reader)

    func testSharedSamples() {
        for v in Self.menuNav["samples"] as! [[String: Any]] {
            let name = v["name"] as! String
            let raw = v["sample"] as! [String: Any]
            let s = Self.sample(raw)
            var reader = MenuPadReader(sections: v["sections"] as! Bool)
            reader.arm(raw["baseline"] as? Bool == true ? s : .neutral)
            XCTAssertEqual(reader.read(s, now: 1), command(v["expect"]), name)
        }
    }

    // MARK: Repeat and entry (native)

    private func run(_ steps: [[Any]], reader: inout MenuPadReader, name: String) {
        for (i, step) in steps.enumerated() {
            let t = (step[0] as! NSNumber).doubleValue
            let got = reader.read(Self.sample(step[1] as! [String: Any]), now: t)
            XCTAssertEqual(got, command(step[2]), "\(name), step \(i) at \(t) s")
        }
    }

    func testRepeatTiming() {
        XCTAssertEqual(MenuPadReader.repeatDelay, 0.4)
        XCTAssertEqual(MenuPadReader.repeatInterval, 0.12)
        for v in Self.menuNav["repeat"] as! [[String: Any]] {
            var reader = MenuPadReader()
            reader.arm(.neutral)
            run(v["steps"] as! [[Any]], reader: &reader, name: v["name"] as! String)
        }
    }

    func testAFreshPressIsNeededAfterEntry() {
        for v in Self.menuNav["entry"] as! [[String: Any]] {
            var reader = MenuPadReader()
            reader.arm(Self.sample(v["held"] as! [String: Any]))
            run(v["steps"] as! [[Any]], reader: &reader, name: v["name"] as! String)
        }
    }

    func testTheRepeatRunsOnTheInjectedClockNotOnFrames() {
        // 120 Hz and 30 Hz sampling give the same moves over one held second.
        for hz in [120.0, 30.0] {
            var reader = MenuPadReader()
            reader.arm(.neutral)
            var times: [Double] = []
            var t = 0.0
            while t <= 1.0 + 1e-9 {
                if reader.read(MenuPadSample(down: true), now: t) != nil { times.append(t) }
                t += 1 / hz
            }
            XCTAssertEqual(times.count, 7, "\(hz) Hz: at 0, 0.4, 0.52, 0.64, 0.76, 0.88 and 1.0 s")
            XCTAssertEqual(times.first, 0)
            XCTAssertEqual(times[1], 0.4, accuracy: 1 / hz + 1e-9)
        }
    }

    // MARK: Cursor

    func testTheCursorWrapsBothWays() {
        var c = MenuCursor(ids: ["a", "b", "c"])
        XCTAssertEqual(c.current, "a")
        c.move(-1)
        XCTAssertEqual(c.current, "c", "first to last")
        c.move(1)
        XCTAssertEqual(c.current, "a", "last to first")
        c.move(4)
        XCTAssertEqual(c.current, "b")
        var empty = MenuCursor()
        empty.move(1)
        XCTAssertNil(empty.current)
    }

    func testNewIdsKeepTheCursorWhereItCan() {
        var c = MenuCursor(ids: ["a", "b", "c"], current: "b")
        c.setIds(["x", "b", "y"])
        XCTAssertEqual(c.current, "b", "still there")
        c.setIds(["p", "q", "r", "s"], prefer: "s")
        XCTAssertEqual(c.current, "s", "the screen asked for it")
        c.setIds(["m", "n"])
        XCTAssertEqual(c.current, "n", "gone: the id now at its old place, clamped")
        c.focus("m")
        XCTAssertEqual(c.current, "m")
        c.focus("zz")
        XCTAssertEqual(c.current, "m", "an id the screen does not show is ignored")
        XCTAssertEqual(MenuCursor(ids: ["a"], current: "zz").current, "a")
    }

    // MARK: Routing

    func testCommandsGoToTheControlOrTheScreen() {
        var nav = MenuNavigator(ids: ["seg", "button", "plain"])
        let actions: [String: Set<MenuCommand>] = ["seg": [.left, .right, .activate], "button": [.activate, .increment, .decrement]]
        let supports: (String, MenuCommand) -> Bool = { actions[$0]?.contains($1) ?? false }
        XCTAssertEqual(nav.perform(.right, supports: supports), .control("seg", .right))
        XCTAssertEqual(nav.perform(.increment, supports: supports), .control("seg", .right), "increment falls back to right")
        XCTAssertEqual(nav.perform(.down, supports: supports), .moved("button"))
        XCTAssertEqual(nav.perform(.left, supports: supports), .control("button", .decrement), "left falls back to decrement")
        XCTAssertEqual(nav.perform(.activate, supports: supports), .control("button", .activate))
        XCTAssertEqual(nav.perform(.down, supports: supports), .moved("plain"))
        XCTAssertEqual(nav.perform(.activate, supports: supports), .none, "nothing registered")
        XCTAssertEqual(nav.perform(.down, supports: supports), .moved("seg"), "wraps")
        for cmd in [MenuCommand.back, .menu, .prevSection, .nextSection] {
            XCTAssertEqual(nav.perform(cmd, supports: supports), .screen(cmd))
        }
    }

    /// The seam for the single pad owner (lane M's 2.4 adapter): it already reads the 16 standard
    /// values for `PadButtons`, and the menu route hands the same values here. Only the fixed menu
    /// buttons count: A, B, LB, RB, Menu and the D-pad, plus the left stick.
    func testTheStandardPadValuesGiveTheFixedMenuSample() {
        func values(_ on: [Int], level: Double = 1) -> [Double] {
            (0..<16).map { on.contains($0) ? level : 0 }
        }
        XCTAssertEqual(MenuPadSample(padValues: values([0]), stickX: 0, stickY: 0), MenuPadSample(a: true))
        XCTAssertEqual(MenuPadSample(padValues: values([1]), stickX: 0, stickY: 0), MenuPadSample(b: true))
        XCTAssertEqual(MenuPadSample(padValues: values([4, 5]), stickX: 0, stickY: 0), MenuPadSample(lb: true, rb: true))
        XCTAssertEqual(MenuPadSample(padValues: values([9]), stickX: 0, stickY: 0), MenuPadSample(menu: true))
        XCTAssertEqual(MenuPadSample(padValues: values([12, 13, 14, 15]), stickX: 0, stickY: 0),
                       MenuPadSample(up: true, down: true, left: true, right: true))
        XCTAssertEqual(MenuPadSample(padValues: values([2, 3, 6, 7, 8, 10, 11]), stickX: 0, stickY: 0), .neutral,
                       "X, Y, the triggers, View and the stick clicks are not menu buttons")
        XCTAssertEqual(MenuPadSample(padValues: values([0], level: 0.49), stickX: 0, stickY: 0), .neutral, "a button is held at 0.5 or more")
        XCTAssertEqual(MenuPadSample(padValues: values([0], level: 0.5), stickX: 0, stickY: 0), MenuPadSample(a: true))
        XCTAssertEqual(MenuPadSample(padValues: [], stickX: 0.4, stickY: 0.8), MenuPadSample(stickX: 0.4, stickZ: -0.8),
                       "the stick's up is negative z, as on the web; missing values are released")
        XCTAssertEqual(MenuPadSample(padValues: values([0]), stickX: 0, stickY: 0, connected: false), MenuPadSample(connected: false, a: true))

        // Fed through the reader, a stick pushed up moves up and Menu is Menu.
        var reader = MenuPadReader()
        reader.arm(MenuPadSample(padValues: [], stickX: 0, stickY: 0))
        XCTAssertEqual(reader.read(MenuPadSample(padValues: [], stickX: 0, stickY: 0.9), now: 0), .up)
        XCTAssertEqual(reader.read(MenuPadSample(padValues: values([9]), stickX: 0, stickY: 0), now: 0.1), .menu)
    }

    func testThePadMapIsFixedAndNeverReadsTheRemapTable() throws {
        let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/Sources/MouthLifeCore/Controls/MenuNavigator.swift"), encoding: .utf8)
        for needle in ["BindingTable", "ControlModel", "effectiveTable", "ControlResolver", "UserDefaults"] {
            XCTAssertFalse(src.contains(needle), needle)
        }
    }

    // MARK: X14 on the pure core

    /// A small stand-in for the app: the stage, the pause card and a Controls screen with the
    /// Menu rule (with Controls open, Menu or B closes only Controls; a second Menu resumes). The
    /// navigator gets only controller samples, never a key or a pointer event.
    private struct App {
        enum Screen: Equatable { case stage, pause, controls, list, conflict, confirmReset }
        var screen = Screen.stage
        var nav = MenuNavigator()
        var input = "pad"
        var scrub = "hold"
        var floss = ["k:8"]
        var scan = ["k:21"]
        var log: [String] = []
        var t = 0.0

        static let pauseIds = ["pause.resume", "pause.controls", "pause.exit"]
        var controlsIds: [String] {
            ["controls.how.scrub", "controls.switcher", "controls.kbm.move", "controls.kbm.scrub", "controls.kbm.floss",
             "controls.kbm.surge", "controls.kbm.scan", "controls.kbm.pause", "controls.reset.input", "controls.reset.all"]
        }

        static func supports(_ id: String, _ cmd: MenuCommand) -> Bool {
            switch id {
            case "controls.how.scrub", "controls.switcher": return [.left, .right, .activate].contains(cmd)
            default: return cmd == .activate
            }
        }

        mutating func open(_ next: Screen, ids: [String], focus: String? = nil, held: MenuPadSample) {
            screen = next
            nav.enter(ids: ids, focus: focus, sample: held)
        }

        mutating func press(_ s: MenuPadSample) {
            t += 0.05
            if screen == .stage {
                // The stage route: Menu pauses. The navigator takes the pad with Menu still held.
                if s.menu { open(.pause, ids: Self.pauseIds, held: s); log.append("paused") }
                return
            }
            let effect = nav.step(s, now: t, supports: App.supports)
            switch effect {
            case .none, .moved: break
            case let .control(id, cmd): control(id, cmd, held: s)
            case let .screen(cmd): screenCommand(cmd, held: s)
            }
            t += 0.05
            _ = nav.step(.neutral, now: t) { _, _ in false }
        }

        mutating func control(_ id: String, _ cmd: MenuCommand, held: MenuPadSample) {
            switch (id, cmd) {
            case ("pause.controls", .activate): open(.controls, ids: controlsIds, focus: "controls.switcher", held: held); log.append("controls")
            case ("pause.resume", .activate): screen = .stage; log.append("resumed")
            case ("controls.how.scrub", .right): scrub = scrub == "hold" ? "toggle" : "auto"; log.append("scrub \(scrub)")
            case ("controls.kbm.floss", .activate):
                open(.list, ids: ["list.k:15", "list.k:21", "list.k:9", "list.cancel"], held: held)
            case ("list.k:21", .activate):
                open(.conflict, ids: ["conflict.swap", "conflict.replace", "conflict.cancel"], held: held)
            case ("conflict.swap", .activate):
                (floss, scan) = (["k:21"], ["k:8"])
                open(.controls, ids: controlsIds, focus: "controls.kbm.floss", held: held); log.append("swapped")
            case ("controls.reset.all", .activate):
                open(.confirmReset, ids: ["reset.confirm", "reset.cancel"], held: held)
            case ("reset.confirm", .activate):
                (floss, scan, scrub) = (["k:8"], ["k:21"], "hold")
                open(.controls, ids: controlsIds, focus: "controls.reset.all", held: held); log.append("reset")
            default: break
            }
        }

        mutating func screenCommand(_ cmd: MenuCommand, held: MenuPadSample) {
            switch (screen, cmd) {
            case (.controls, .nextSection): input = input == "pad" ? "kbm" : "pad"; log.append("input \(input)")
            case (.controls, .back), (.controls, .menu):
                open(.pause, ids: Self.pauseIds, focus: "pause.controls", held: held); log.append("closed controls")
            case (.list, .back), (.conflict, .back), (.confirmReset, .back):
                open(.controls, ids: controlsIds, held: held)
            case (.pause, .back), (.pause, .menu): screen = .stage; log.append("resumed")
            default: break
            }
        }

        var cursor: String? { screen == .stage ? nil : nav.cursor.current }
    }

    func testX14OnThePureCore() {
        var app = App()
        var ids: [String?] = []
        func press(_ s: MenuPadSample) { app.press(s); ids.append(app.cursor) }

        press(MenuPadSample(menu: true))                       // 1. Menu opens the pause card
        press(MenuPadSample(menu: true))                       //    still held: nothing
        press(.neutral)
        press(MenuPadSample(down: true))                       // 2. D-pad to Controls
        press(MenuPadSample(a: true))                          //    and activate
        press(MenuPadSample(rb: true))                         // 3. RB: Keyboard & Mouse
        for _ in 0..<3 { press(MenuPadSample(down: true)) }    // 4. down to Floss
        press(MenuPadSample(a: true))                          //    Choose from a list
        press(MenuPadSample(down: true))                       //    the second key
        press(MenuPadSample(a: true))                          //    pick it: the conflict prompt
        press(MenuPadSample(a: true))                          //    Swap (first and default)
        press(MenuPadSample(up: true))                         // 5. up to the Scrub choice
        press(MenuPadSample(up: true))
        press(MenuPadSample(up: true))
        press(MenuPadSample(up: true))
        press(MenuPadSample(right: true))                      //    right twice: Automatic
        press(MenuPadSample(right: true))
        press(MenuPadSample(up: true))                         // 6. up wraps to Reset all
        press(MenuPadSample(a: true))                          //    and confirm
        press(MenuPadSample(a: true))
        press(MenuPadSample(b: true))                          // 7. B closes only Controls
        press(MenuPadSample(menu: true))                       //    Menu resumes

        XCTAssertEqual(ids, [
            "pause.resume", "pause.resume", "pause.resume",
            "pause.controls", "controls.switcher",
            "controls.switcher",
            "controls.kbm.move", "controls.kbm.scrub", "controls.kbm.floss",
            "list.k:15", "list.k:21", "conflict.swap", "controls.kbm.floss",
            "controls.kbm.scrub", "controls.kbm.move", "controls.switcher", "controls.how.scrub",
            "controls.how.scrub", "controls.how.scrub",
            "controls.reset.all", "reset.confirm", "controls.reset.all",
            "pause.controls", nil,
        ])
        XCTAssertEqual(app.log, ["paused", "controls", "input kbm", "swapped", "scrub toggle", "scrub auto", "reset", "closed controls", "resumed"],
                       "each side effect exactly once")
        XCTAssertEqual(app.screen, .stage)
    }

    func testAHeldConfirmDoesNotCarryIntoTheNextScreen() {
        var app = App()
        app.press(MenuPadSample(menu: true))
        app.press(MenuPadSample(down: true))
        // A pressed and held: Controls opens, and the held A does nothing there.
        app.t += 0.05
        let effect = app.nav.step(MenuPadSample(a: true), now: app.t, supports: App.supports)
        guard case let .control(id, cmd) = effect else { return XCTFail("A activates") }
        app.control(id, cmd, held: MenuPadSample(a: true))
        XCTAssertEqual(app.screen, .controls)
        for i in 0..<30 {
            let now = app.t + Double(i) * 0.05
            XCTAssertEqual(app.nav.step(MenuPadSample(a: true), now: now, supports: App.supports), .none)
        }
    }
}
