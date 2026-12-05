import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8, the native remap rows for keyboard and pointer (DESIGN §2.13 "Capture", §5.2–§5.5;
/// A30, A31, A32, A38, K6–K8, K10, X13/X14 on the pure core). `ControlsRemap` is the screen's model:
/// every vector in tests/fixtures/controlBindings.json (bindings.validate and bindings.edits, the
/// same vectors the web reads) is driven through the screen's own steps (capture, list, warning,
/// conflict, chip panel) and must land where `ControlBindings.validate` / `apply` say. The SwiftUI
/// screen is read as source, as ControlsScreenNativeTests does; hands-on capture is for QA.
final class ControlsRemapTests: XCTestCase {
    private var bindings: [String: Any] { ControlModelTests.bindings }

    private func base(_ name: String) -> (raw: String?, version: ControlModel.Version) {
        let b = (bindings["bases"] as! [String: [String: Any]])[name]!
        return (b["raw"] as? String, (b["version"] as! String) == "legacy" ? .legacy : .v2)
    }

    private func remap(_ baseName: String, _ platform: ControlPlatform) -> ControlsRemap {
        let b = base(baseName)
        return ControlsRemap(raw: b.raw, platform: platform, version: b.version)
    }

    /// DESIGN-212 F4: the screen-step cases below were written on the legacy rows (E Flosses, one key per
    /// action), so they name that version now that the defaults are v2; the v2 rows run through the shared
    /// vectors and `testTheDefaultsComeFromTheDefaultsVersion`.
    private func mac(_ raw: String? = nil) -> ControlsRemap {
        ControlsRemap(raw: raw, platform: .mac, version: .legacy)
    }

    private func screenSource() throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift"), encoding: .utf8)
    }

    // MARK: A30: the shared vectors, through the screen's steps

    func testEveryValidateVectorLandsWhereTheSharedCheckSays() {
        for v in bindings["validate"] as! [[String: Any]] {
            let name = v["name"] as! String
            let platform = ControlPlatform(rawValue: v["platform"] as! String)!
            var r = remap(v["base"] as! String, platform)
            let action = ControlAction(rawValue: v["action"] as! String)!
            let cls = BindingClass(rawValue: v["class"] as! String)!
            let token = v["token"] as! String
            let mode = ControlBindings.EditMode(rawValue: v["mode"] as! String)!
            let e = v["expect"] as! [String: Any]
            let status = e["status"] as! String
            let before = r.table

            if mode == .add && status == "refused" && e["reason"] as? String == "full" {
                XCTAssertFalse(r.canAdd(action, cls), "\(name): a full row offers no + Add")
                r.beginAdd(action, cls)
                XCTAssertNil(r.panel, name)
                continue
            }
            if mode == .add && !r.canAdd(action, cls) {
                // A full row offers no "+ Add" (Floss has four slots in the v2 base), so its refusals
                // and duplicates are reached the way a player reaches them: by changing a slot.
                XCTAssertTrue(status == "refused" || status == "duplicate", "\(name): only a refusal or a duplicate on a full row")
                r.beginChange(action, cls, oldToken: r.table[cls, action].last!)
            } else if mode == .add {
                r.beginAdd(action, cls)
            } else {
                r.beginChange(action, cls, oldToken: v["oldToken"] as! String)
            }
            guard let target = r.target else { XCTFail("\(name): no capture opened"); continue }
            XCTAssertEqual(r.listTokens(target).contains(token), status == "ok" || status == "conflict",
                           "\(name): the list offers exactly what the check accepts (A38)")

            var outcome = r.choose(token)
            let warning = (e["warning"] as? String).flatMap(ControlBindings.BindingWarning.init(rawValue:))
            // DESIGN-212 lane P: Shift and Enter warn everywhere, Space on the Mac; the warning comes first.
            if let warning, ControlsRemap.showsWarning(warning, platform: platform) {
                XCTAssertEqual(r.panel, .warning(target, token: token), "\(name): the \(warning) warning comes first")
                outcome = r.confirmWarning()
            }
            switch status {
            case "refused":
                let refusal = ControlsRemap.Refusal(reason: .init(rawValue: e["reason"] as! String)!, token: token, action: action, cls: cls)
                XCTAssertEqual(outcome, .refused(refusal), name)
                XCTAssertEqual(r.panel, .capture(target, refusal: refusal), "\(name): capture stays open and says why")
                XCTAssertEqual(r.table, before, name)
            case "duplicate":
                XCTAssertEqual(outcome, .none, name)
                XCTAssertNil(r.panel, name)
                XCTAssertEqual(r.table, before, name)
            case "ok":
                XCTAssertEqual(outcome, .stored, name)
                XCTAssertNil(r.panel, name)
                XCTAssertTrue(r.table[cls, action].contains(token), name)
                XCTAssertEqual(r.announcement, .nowBound(action, token: token), name)
            default:
                let offers = (e["offers"] as! [String]).map { ControlBindings.ConflictOffer(rawValue: $0)! }
                XCTAssertEqual(outcome, .none, name)
                XCTAssertEqual(r.panel, .conflict(target, token: token, other: ControlAction(rawValue: e["other"] as! String)!,
                                                  offers: offers, replaceBlocked: e["replaceBlocked"] != nil), name)
                XCTAssertEqual(r.table, before, name)
            }
        }
    }

    func testEveryEditVectorRoundTripsThroughTheStoredValue() {
        for v in bindings["edits"] as! [[String: Any]] {
            let name = v["name"] as! String
            let platform = ControlPlatform(rawValue: v["platform"] as! String)!
            var r = remap(v["base"] as! String, platform)
            let b = base(v["base"] as! String)
            var direct = r.table
            var lastOutcome = ControlsRemap.Outcome.none
            var blockedReplace = false
            for e in v["edits"] as! [[String: String]] {
                let cls = BindingClass(rawValue: e["class"]!)!, action = ControlAction(rawValue: e["action"]!)!, token = e["token"]!
                let resolve = e["resolve"].flatMap(ControlBindings.Edit.Resolve.init(rawValue:))
                direct = ControlBindings.apply(ControlBindings.Edit(op: .init(rawValue: e["op"]!)!, cls: cls, action: action, token: token,
                                                                    oldToken: e["oldToken"], resolve: resolve),
                                               to: direct, defaults: r.defaults, platform: platform).table
                switch e["op"]! {
                case "remove":
                    lastOutcome = r.remove(action, cls, token: token)
                case let op:
                    if op == "add" { r.beginAdd(action, cls) } else { r.beginChange(action, cls, oldToken: e["oldToken"]!) }
                    lastOutcome = r.choose(token)
                    if case let .conflict(_, _, _, offers, blocked) = r.panel {
                        if let resolve, offers.contains(resolve == .swap ? .swap : .replace) {
                            lastOutcome = r.resolve(resolve == .swap ? .swap : .replace)
                        } else {
                            blockedReplace = blocked && resolve == .replace
                            XCTAssertEqual(r.resolve(.cancel), .none, name)
                        }
                    }
                }
            }
            let expect = v["expect"] as! [String: Any]
            XCTAssertEqual(r.table, direct, "\(name): the screen's steps give apply's table")
            XCTAssertEqual(ControlsRemap(raw: r.raw, platform: platform, version: b.version).table, direct,
                           "\(name): the written overrides read back as the same table")
            for cls in BindingClass.allCases {
                for (action, tokens) in (expect[cls.rawValue] as? [String: [String]]) ?? [:] {
                    XCTAssertEqual(r.table[cls, ControlAction(rawValue: action)!], tokens, "\(name): \(cls).\(action)")
                }
            }
            if expect["status"] as? String == "refused" {
                let reason = ControlBindings.RefusalReason(rawValue: expect["reason"] as! String)!
                if blockedReplace {
                    XCTAssertEqual(reason, .needsOne, "\(name): the screen offers no Replace that apply would refuse")
                } else if case let .refused(refusal) = lastOutcome {
                    XCTAssertEqual(refusal.reason, reason, name)
                } else {
                    XCTFail("\(name): expected a refusal, got \(lastOutcome)")
                }
            }
        }
    }

    // MARK: A38 and K7: what the dialogs offer

    func testSwapIsOfferedOnlyWhenChangingASlot() {
        var r = mac()
        r.beginAdd(.floss, .kbm)
        _ = r.choose("k:26") // W, one of Move up's two keys
        guard case let .conflict(_, _, other, addOffers, _) = r.panel else { return XCTFail("\(String(describing: r.panel))") }
        XCTAssertEqual(other, .moveUp)
        XCTAssertEqual(addOffers, [.replace, .cancel], "+ Add never offers Swap")
        r.cancel()

        r.beginChange(.floss, .kbm, oldToken: "k:8")
        _ = r.choose("k:26")
        guard case let .conflict(_, _, _, changeOffers, _) = r.panel else { return XCTFail() }
        XCTAssertEqual(changeOffers, [.swap, .replace, .cancel], "Change offers Swap first")
        XCTAssertEqual(r.resolve(.swap), .stored)
        XCTAssertEqual(r.table[.kbm, .floss], ["k:26"])
        XCTAssertEqual(r.table[.kbm, .moveUp], ["k:8", "k:82"], "Swap keeps the other action's slot position")
        XCTAssertEqual(r.announcement, .nowBound(.floss, token: "k:26"))
        XCTAssertTrue(r.isCustom(.kbm))
        XCTAssertFalse(r.isCustom(.pad))
    }

    func testReplaceIsWithheldWhereItWouldEmptyAnActionWithADefault() {
        var r = mac()
        r.beginAdd(.floss, .kbm)
        _ = r.choose("k:41") // Esc: Pause only
        XCTAssertEqual(r.panel, .capture(ControlsRemap.Target(action: .floss, cls: .kbm, mode: .add),
                                         refusal: ControlsRemap.Refusal(reason: .escPauseOnly, token: "k:41", action: .floss, cls: .kbm)))
        r.cancel()
        r.beginAdd(.floss, .kbm)
        _ = r.choose("k:21") // Scan's only key
        guard case let .conflict(_, _, _, offers, blocked) = r.panel else { return XCTFail() }
        XCTAssertTrue(blocked)
        XCTAssertEqual(offers, [.cancel])
        XCTAssertEqual(r.resolve(.replace), .none, "an offer the dialog does not show does nothing")
    }

    func testTheListOffersOnlyWhatTheCheckAccepts() {
        let r = mac()
        let pause = r.listTokens(.init(action: .pause, cls: .kbm, mode: .add))
        let floss = r.listTokens(.init(action: .floss, cls: .kbm, mode: .add))
        XCTAssertTrue(pause.contains("k:41") == false, "Esc is already Pause's: a duplicate is not offered")
        var noEsc = mac()
        noEsc.beginAdd(.pause, .kbm)
        _ = noEsc.choose("k:19")
        XCTAssertEqual(noEsc.remove(.pause, .kbm, token: "k:41"), .stored)
        XCTAssertTrue(noEsc.listTokens(.init(action: .pause, cls: .kbm, mode: .add)).contains("k:41"), "Esc is offered for Pause")
        XCTAssertFalse(floss.contains("k:41"), "Esc is offered only for Pause")
        for token in ["k:43", "k:224", "k:228", "k:225", "k:57", "m:0"] where token != "k:225" {
            XCTAssertFalse(floss.contains(token), "\(token) is never offered")
        }
        XCTAssertTrue(floss.contains("k:225"), "Left Shift is offered (with its warning)")
        XCTAssertTrue(floss.contains("m:2"))
        XCTAssertTrue(floss.contains("k:20"), "a key another action holds is offered and leads to the conflict prompt")
        let pad = r.listTokens(.init(action: .floss, cls: .pad, mode: .add))
        XCTAssertFalse(pad.contains("p:16"), "the Guide button is never offered")
        XCTAssertFalse(pad.contains(where: { $0.hasPrefix("k:") || $0.hasPrefix("m:") }))
        XCTAssertEqual(ControlsRemap.allTokens(.pad).count, 17)
    }

    func testCancelGoesOneStepBack() {
        var r = mac()
        r.beginAdd(.floss, .kbm)
        r.chooseFromList()
        XCTAssertEqual(r.panel, .list(.init(action: .floss, cls: .kbm, mode: .add)))
        r.cancel()
        XCTAssertEqual(r.panel, .capture(.init(action: .floss, cls: .kbm, mode: .add), refusal: nil), "the list goes back to capture")
        r.cancel()
        XCTAssertNil(r.panel)
    }

    func testTheShiftWarningNamesItsKeyAndCancelChangesNothing() {
        var r = mac()
        r.beginAdd(.floss, .kbm)
        XCTAssertEqual(r.choose("k:229"), .none)
        guard case .warning(_, "k:229") = r.panel else { return XCTFail() }
        r.cancel()
        XCTAssertNil(r.panel)
        XCTAssertNil(r.raw)
    }

    // MARK: K6, A32 and X12: the last key

    func testTheLastKeyOfAnActionWithADefaultCannotBeRemoved() {
        var r = mac()
        XCTAssertEqual(r.remove(.pause, .kbm, token: "k:41"),
                       .refused(.init(reason: .needsOne, token: "k:41", action: .pause, cls: .kbm)))
        guard case let .chip(_, _, _, refusal?) = r.panel else { return XCTFail("the chip's panel says why") }
        XCTAssertEqual(ControlsScreenCopy.refusalText(refusal, chip: "Esc", action: "Pause"), "Pause needs at least one key.")
        XCTAssertNil(r.raw)
    }

    func testAddPThenRemoveEscLeavesP() {
        var r = mac()
        r.beginAdd(.pause, .kbm)
        XCTAssertEqual(r.choose("k:19"), .stored)
        XCTAssertEqual(r.remove(.pause, .kbm, token: "k:41"), .stored)
        XCTAssertEqual(r.table[.kbm, .pause], ["k:19"])
        XCTAssertEqual(ControlModel.parse(r.raw).kbm[.pause], ["k:19"])
    }

    func testAnActionWithNoDefaultCanBeSetAndEmptied() {
        var r = mac()
        r.beginAdd(.toggleAutoScrub, .kbm)
        XCTAssertEqual(r.choose("k:13"), .stored)
        XCTAssertEqual(r.remove(.toggleAutoScrub, .kbm, token: "k:13"), .stored)
        XCTAssertEqual(r.table[.kbm, .toggleAutoScrub], [])
        XCTAssertNil(ControlModel.parse(r.raw).kbm[.toggleAutoScrub], "back to the default: no override is kept")
    }

    func testAFullRowOffersNoAdd() {
        var r = mac()
        for token in ["k:9", "k:10", "k:11"] {
            r.beginAdd(.floss, .kbm)
            XCTAssertEqual(r.choose(token), .stored)
        }
        XCTAssertEqual(r.table[.kbm, .floss].count, ControlBindings.maxSlots)
        XCTAssertFalse(r.canAdd(.floss, .kbm))
        r.beginAdd(.floss, .kbm)
        XCTAssertNil(r.panel)
    }

    // MARK: Resets (§5.5)

    func testResetThisRowResetsOneAction() {
        var r = mac()
        r.beginChange(.floss, .kbm, oldToken: "k:8")
        _ = r.choose("k:15")
        r.beginChange(.scan, .kbm, oldToken: "k:21")
        _ = r.choose("k:23")
        r.openChip(.floss, .kbm, token: "k:15")
        XCTAssertEqual(r.resetRow(.floss, .kbm), .stored)
        XCTAssertNil(r.panel)
        XCTAssertEqual(r.table[.kbm, .floss], ["k:8"])
        XCTAssertEqual(r.table[.kbm, .scan], ["k:23"])
    }

    func testResettingOneInputKeepsTheOther() {
        var r = mac()
        r.beginChange(.floss, .kbm, oldToken: "k:8")
        _ = r.choose("k:15")
        r.beginAdd(.scan, .pad)
        _ = r.choose("p:6")
        r.askReset(.input(.kbm))
        XCTAssertEqual(r.panel, .confirmReset(.input(.kbm)))
        XCTAssertEqual(r.confirmReset(), .stored)
        XCTAssertEqual(r.announcement, .inputReset(.kbm))
        XCTAssertFalse(r.isCustom(.kbm))
        XCTAssertEqual(r.table[.pad, .scan], ["p:1", "p:6"])
    }

    func testResetAllResetsEveryControlOptionAndKeepsTheRest() {
        let raw = #"{"v":1,"kbm":{"floss":["k:15"]},"pad":{"scan":["p:6"]},"scrubMode":"auto","flossMode":"repeat","padGlyphs":"xbox","layoutNoticeSeen":2,"future":7}"#
        var r = mac(raw)
        r.askReset(.all)
        XCTAssertEqual(r.confirmReset(), .stored)
        XCTAssertEqual(r.announcement, .allReset)
        let m = ControlModel.parse(r.raw, version: r.version) // DESIGN-212 F4: read with the screen's (legacy) version
        XCTAssertTrue(m.kbm.isEmpty && m.pad.isEmpty)
        XCTAssertEqual(m.scrubMode, .hold)
        XCTAssertEqual(m.flossMode, ControlModel().flossMode)
        XCTAssertEqual(m.padGlyphs, .auto)
        XCTAssertTrue(r.raw!.contains(#""layoutNoticeSeen":2"#), "an old layoutNoticeSeen is kept as an unknown field")
        XCTAssertTrue(r.raw!.contains("\"future\""), "unknown fields are kept")
    }

    /// DESIGN-212 A41 threading: the screen's model is parsed with its own version, and Reset all puts
    /// the default for that version back (no `scrubModeChosen`, no controller mode).
    func testTheModelAndResetFollowTheScreensVersion() {
        let unchosen = #"{"v":1,"scrubMode":"hold"}"#
        XCTAssertEqual(ControlsRemap(raw: unchosen, platform: .mac, version: .legacy).model.scrubMode, .hold)
        XCTAssertEqual(ControlsRemap(raw: unchosen, platform: .mac, version: .v2).model.scrubMode, .auto)
        var v2 = ControlsRemap(raw: unchosen, platform: .mac, version: .v2)
        XCTAssertEqual(v2.setScrubMode(.auto), .none, "auto is already in force under v2")
        XCTAssertEqual(v2.setScrubMode(.hold), .stored)
        XCTAssertEqual(v2.model.scrubMode, .hold)
        XCTAssertTrue(v2.model.scrubModeChosen)
        XCTAssertEqual(v2.setScrubMode(.auto, cls: .pad), .stored)
        XCTAssertEqual(v2.model.padScrubMode, .auto)
        XCTAssertEqual(v2.model.scrubMode, .hold, "the controller's row leaves the keyboard alone")
        v2.askReset(.all)
        XCTAssertEqual(v2.confirmReset(), .stored)
        XCTAssertEqual(v2.model.scrubMode, .auto)
        XCTAssertEqual(v2.model.padScrubMode, .hold)
        XCTAssertFalse(v2.raw!.contains("scrubModeChosen"))
        XCTAssertFalse(v2.raw!.contains("padScrubMode"))
    }

    func testConfirmResetWithoutTheQuestionDoesNothing() {
        var r = mac()
        XCTAssertEqual(r.confirmReset(), .none)
        XCTAssertNil(r.raw)
    }

    // MARK: K10: Button names

    func testButtonNamesChoicesAndBrands() {
        var r = mac()
        XCTAssertEqual(r.setPadGlyphs(.playstation), .stored)
        XCTAssertEqual(r.model.padGlyphs, .playstation)
        XCTAssertEqual(r.setPadGlyphs(.playstation), .none)
        XCTAssertEqual(ControlsScreenCopy.glyphChoices, [.auto, .xbox, .playstation, .nintendo, .generic])
        XCTAssertEqual(ControlsScreenCopy.glyphChoiceName(.xbox).text, "Xbox")
        XCTAssertTrue(ControlsScreenCopy.glyphChoiceName(.nintendo).brand)
        XCTAssertEqual(ControlsScreenCopy.glyphChoiceName(.generic).text, "Generic")
        XCTAssertFalse(ControlsScreenCopy.glyphChoiceName(.auto).brand)
    }

    // MARK: The default table in force

    func testTheDefaultsComeFromTheDefaultsVersion() throws {
        XCTAssertEqual(ControlsRemap(raw: nil, platform: .mac).version, ControlModel.defaultsVersion)
        XCTAssertEqual(ControlsRemap(raw: nil, platform: .mac).version, .v2, "DESIGN-212 F4: 2.12 flips the screen's defaults")
        XCTAssertEqual(ControlsRemap(raw: nil, platform: .mac, version: .v2).defaults, ControlBindings.defaults(.lsemi, .mac))
        XCTAssertEqual(ControlsRemap(raw: #"{"v":1,"preset":"jkl"}"#, platform: .mac, version: .v2).defaults, ControlBindings.defaults(.jkl, .mac))
        let src = try screenSource()
        XCTAssertTrue(src.contains("version: ControlModel.defaultsVersion"), "the screen reads the defaults version")
        XCTAssertFalse(src.contains("version: .legacy"), "the screen never hard-codes the legacy table")
        XCTAssertFalse(src.contains("ControlBindings.effectiveTable("), "the table comes from the remap model")
    }

    // MARK: K8: Move's direction rows, and the focus order with rows

    private func macScreen(_ cls: BindingClass, remap r: ControlsRemap) -> ControlsScreenIDs.Screen {
        let input: ControlsGuide.Input = cls == .kbm ? .kbm : .pad
        let env = ControlsGuide.Env(platform: .mac)
        var s = ControlsScreenIDs.Screen(block: ControlsGuide.howButtonsWork(env, input: input, scrubMode: .hold),
                                         inputCount: ControlsGuide.inputs(env).count, input: input,
                                         options: ControlsGuide.options(input, platform: .mac, duoFoldSeen: true))
        s.remapRows = ControlsGuide.rows(input, ControlsGuide.Options(platform: .mac, table: r.table)).flatMap(\.rows)
        s.remapClass = cls
        s.moveOpen = r.movesOpen.contains(cls)
        s.buttonNames = cls == .pad
        s.panel = r.panel
        if let target = r.target, case .list = r.panel { s.listTokens = r.listTokens(target) }
        return s
    }

    func testMoveOpensAsFourDirectionRows() {
        var r = mac()
        let closed = ControlsScreenIDs.ordered(macScreen(.kbm, remap: r))
        XCTAssertTrue(closed.contains("controls.kbm.move"))
        XCTAssertFalse(closed.contains("controls.kbm.moveUp"))
        r.movesOpen.insert(.kbm)
        let open = ControlsScreenIDs.ordered(macScreen(.kbm, remap: r))
        let at = try! XCTUnwrap(open.firstIndex(of: "controls.kbm.move"))
        XCTAssertEqual(Array(open[at...].prefix(5)),
                       ["controls.kbm.move", "controls.kbm.moveUp", "controls.kbm.moveDown", "controls.kbm.moveLeft", "controls.kbm.moveRight"])
    }

    func testTheFocusOrderWithRemapRows() {
        let kbm = ControlsScreenIDs.ordered(macScreen(.kbm, remap: mac()))
        XCTAssertEqual(Array(kbm.prefix(5)), ["controls.how.scrub", "controls.how.floss", "controls.how.surge", "controls.switcher", "controls.tutorial"])
        XCTAssertEqual(Array(kbm.suffix(3)), ["controls.option.leftShift", "controls.reset.input", "controls.reset.all"])
        for action: ControlAction in [.scrub, .floss, .surge, .scan, .pause] { XCTAssertTrue(kbm.contains("controls.kbm.\(action.rawValue)"), action.rawValue) }
        let pad = ControlsScreenIDs.ordered(macScreen(.pad, remap: mac()))
        XCTAssertEqual(Array(pad.suffix(3)), ["controls.option.buttonNames", "controls.reset.input", "controls.reset.all"])
        XCTAssertTrue(pad.contains("controls.pad.floss"))
        XCTAssertEqual(Set(kbm).count, kbm.count)
        XCTAssertEqual(Set(pad).count, pad.count)
    }

    func testAnOpenDialogOffersOnlyItsOwnIds() {
        var r = mac()
        r.openChip(.floss, .kbm, token: "k:8")
        XCTAssertEqual(ControlsScreenIDs.ordered(macScreen(.kbm, remap: r)),
                       ["controls.chip.change", "controls.chip.remove", "controls.chip.resetRow", "controls.chip.cancel"])
        r.beginChange(.floss, .kbm, oldToken: "k:8")
        _ = r.choose("k:20") // Surge's only key: Replace is withheld
        XCTAssertEqual(ControlsScreenIDs.ordered(macScreen(.kbm, remap: r)), ["controls.conflict.swap", "controls.conflict.cancel"])
        r.cancel()
        r.askReset(.all)
        XCTAssertEqual(ControlsScreenIDs.ordered(macScreen(.kbm, remap: r)), ["controls.confirm.reset", "controls.confirm.cancel"])
    }

    // MARK: X14 on the pure core: a controller changes a key without a system dialog

    func testAControllerCanChangeAKeyThroughEveryDialog() throws {
        var r = mac()
        var nav = MenuNavigator()
        let all: (String, MenuCommand) -> Bool = { _, c in c == .activate }
        nav.enter(ids: ControlsScreenIDs.ordered(macScreen(.kbm, remap: r)), sample: .neutral)

        func go(to id: String) throws {
            for _ in 0..<60 where nav.cursor.current != id { _ = nav.perform(.down, supports: all) }
            XCTAssertEqual(nav.cursor.current, id)
        }
        func activate() -> String? {
            if case let .control(id, .activate) = nav.perform(.activate, supports: all) { return id }
            return nil
        }
        // As the screen does: a dialog's first button takes the cursor, and closing it returns the
        // cursor to the row that opened it (`panelReturn`).
        var panelReturn: String?
        func screenChanged() {
            let ids = ControlsScreenIDs.ordered(macScreen(.kbm, remap: r))
            if r.panel != nil, panelReturn == nil { panelReturn = nav.cursor.current }
            nav.cursor.setIds(ids, prefer: r.panel == nil ? panelReturn : ids.first)
            if r.panel == nil { panelReturn = nil }
        }

        try go(to: ControlsScreenIDs.row(.kbm, .floss))
        XCTAssertEqual(activate(), "controls.kbm.floss")
        r.openChip(.floss, .kbm, token: "k:8")
        screenChanged()
        XCTAssertEqual(nav.cursor.current, ControlsScreenIDs.chipChange, "the cursor lands on the dialog's first button")
        XCTAssertEqual(activate(), ControlsScreenIDs.chipChange)
        r.beginChange(.floss, .kbm, oldToken: "k:8")
        screenChanged()
        XCTAssertEqual(nav.cursor.current, ControlsScreenIDs.captureList)
        XCTAssertEqual(activate(), ControlsScreenIDs.captureList)
        r.chooseFromList()
        screenChanged()
        try go(to: ControlsScreenIDs.listItem("k:15"))
        XCTAssertEqual(activate(), "controls.list.k:15")
        XCTAssertEqual(r.choose("k:15"), .stored)
        screenChanged()
        XCTAssertEqual(r.table[.kbm, .floss], ["k:15"])
        XCTAssertEqual(nav.cursor.current, ControlsScreenIDs.row(.kbm, .floss), "the cursor is back on the row it left")
        XCTAssertEqual(nav.perform(.back, supports: all), .screen(.back))
    }

    // MARK: A31: copy

    func testTheRemapCopy() {
        let refuse = { (reason: ControlBindings.RefusalReason, cls: BindingClass) in
            ControlsScreenCopy.refusalText(.init(reason: reason, token: "x", action: .mute, cls: cls), chip: "Space", action: "Mute")
        }
        XCTAssertEqual(refuse(.globalReserved, .kbm), "Space can't be used for Mute or Full screen.")
        XCTAssertEqual(refuse(.tab, .kbm), "Space can't be used.")
        XCTAssertEqual(refuse(.needsOne, .pad), "Mute needs at least one button.")
        XCTAssertEqual(ControlsScreenCopy.removeText("E", from: "Floss"), "Remove E from Floss")
        XCTAssertEqual(ControlsScreenCopy.slotText("Surge", slot: 1, spoken: "Semicolon"), "Surge, slot 1, Semicolon")
        XCTAssertEqual(ControlsScreenCopy.capturePrompt("Floss"), "Press a key, mouse button or controller button for Floss…")
        XCTAssertEqual(ControlsScreenCopy.conflictText("F", other: "Full screen"), "F is already Full screen.")
        XCTAssertEqual(ControlsScreenCopy.useText("Left Shift"), "Use Left Shift")
        XCTAssertEqual(ControlsScreenCopy.resetInputConfirm("Keyboard & Mouse"), "Reset all Keyboard & Mouse controls to the default?")
        XCTAssertEqual(ControlsScreenCopy.announcementText(.allReset, family: .generic), "All controls are back to the default.")
    }

    func testEveryRemapStringIsInTheCatalogAndNoLongerPending() throws {
        let root = ControlMergeTests.root
        let en = Set(try JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("src/i18n/strings.en.json"))) as! [String])
        let pending = try String(contentsOf: root.appendingPathComponent("src/config/controlsCopyPending.ts"), encoding: .utf8)
        for s in [
            ControlsScreenCopy.rowHint, ControlsScreenCopy.add, ControlsScreenCopy.change, ControlsScreenCopy.swap, ControlsScreenCopy.replace,
            ControlsScreenCopy.custom, ControlsScreenCopy.chooseFromList, ControlsScreenCopy.resetRow, ControlsScreenCopy.resetAll,
            ControlsScreenCopy.resetAllConfirm, ControlsScreenCopy.resetAllDone, ControlsScreenCopy.buttonNames,
            "Remove {0} from {1}", "{0}, slot {1}, {2}", "Press a key, mouse button or controller button for {0}…", "Choose for {0}",
            "Use {0}", "{0} is already {1}.", "{0} is now {1}.", "Reset {0}", "Reset all {0} controls to the default?",
            "{0} controls are back to the default.", "{0} needs at least one key.", "{0} needs at least one button.",
            "{0} can't be used for Mute or Full screen.", "{0} can't be used.", "Generic",
        ] {
            XCTAssertTrue(en.contains(s), "\(s) is in strings.en.json")
            XCTAssertFalse(pending.contains("'\(s)'") || pending.contains("\"\(s)\""), "\(s) is no longer pending")
        }
        for brand in ["Xbox", "PlayStation", "Nintendo"] {
            XCTAssertFalse(en.contains(brand), "\(brand) is a brand and is never translated")
        }
    }

    // MARK: The screen's shape (read as source)

    func testTheScreenRegistersEveryRowAndDialogControl() throws {
        let src = try screenSource()
        for needle in [
            ".padCursor(id: ControlsScreenIDs.move(cls)", ".padCursor(id: id, signature:", "ControlsScreenIDs.row(cls,",
            ".padCursor(id: ControlsScreenIDs.buttonNames", ".padCursor(id: ControlsScreenIDs.resetInput", ".padCursor(id: ControlsScreenIDs.resetAll",
            ".padCursor(id: ControlsScreenIDs.listItem(token)",
            "ControlsScreenIDs.chipChange", "ControlsScreenIDs.chipRemove", "ControlsScreenIDs.chipResetRow", "ControlsScreenIDs.chipCancel",
            "ControlsScreenIDs.captureList", "ControlsScreenIDs.captureCancel", "ControlsScreenIDs.listCancel",
            "ControlsScreenIDs.warningUse", "ControlsScreenIDs.warningCancel", "ControlsScreenIDs.confirmReset", "ControlsScreenIDs.confirmCancel",
            "ControlsScreenIDs.conflict(",
        ] {
            XCTAssertTrue(src.contains(needle), needle)
        }
    }

    func testCaptureListensOnlyInsideTheApp() throws {
        let src = try screenSource()
        XCTAssertTrue(src.contains("NSEvent.addLocalMonitorForEvents("))
        XCTAssertFalse(src.contains("addGlobalMonitorForEvents"), "capture never listens outside the app")
        XCTAssertTrue(src.contains("NSEvent.removeMonitor("))
        XCTAssertFalse(src.contains("SEAM 2.4"), "controller capture is wired through the pad owner (PadCaptureTests)")
        XCTAssertTrue(src.contains("ControlsRemap.changedNotification"))
    }

    func testEachRowIsOneAccessibleElementWithItsChipsAsActions() throws {
        let src = try screenSource()
        for needle in [".accessibilityElement(children: .ignore)", ".accessibilityHint(", "ControlsScreenCopy.rowHint",
                       ".accessibilityActions {", "ControlsScreenCopy.slotText(", "AccessibilityNotification.Announcement("] {
            XCTAssertTrue(src.contains(needle), needle)
        }
    }
}
