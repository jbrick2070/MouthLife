import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 3.3, the iPad and iPhone keyboard (DESIGN §2.11 "iPad and iPhone keyboard", §5.6, §5.7, F20,
/// F21; pre-code nav §5). The pure part: `UIKey.keyCode` to the physical `k:<hid>` token, which presses
/// the playfield takes and which go on up to UIKit, the size-change let-go gate, the labels learned
/// from `UIKey.charactersIgnoringModifiers`, when iOS shows key legends, and the connection toast (K5,
/// twin of the web's `connectionToast`). The app's wiring is read from source, as the other native
/// wiring tests do. X6 to X8 and I1 to I3 are simulator and device checks.
final class IOSKeyboardTests: XCTestCase {
    private static var iosKeys: [String: Any] {
        (ControlModelTests.json["bindings"] as! [String: Any])["iosKeys"] as! [String: Any]
    }

    // MARK: Physical tokens (acceptance 3.3 item 1)

    func testUIKeyCodesAreTheHIDUsageAndMapToTheirTokens() {
        XCTAssertEqual(HID(uiKeyCode: 26)?.token, "k:26", "W")
        XCTAssertEqual(HID(uiKeyCode: 44)?.token, "k:44", "Space")
        XCTAssertEqual(HID(uiKeyCode: 51)?.token, "k:51", ";")
        XCTAssertEqual(HID(uiKeyCode: 225)?.token, "k:225", "Left Shift")
        XCTAssertNil(HID(uiKeyCode: 0), "no key")
        XCTAssertNil(HID(uiKeyCode: 50), "HID 50 (Non-US #) is not in the shared table")
        XCTAssertNil(HID(uiKeyCode: 400))
        for row in ControlBindings.keyRows {
            XCTAssertEqual(HID(uiKeyCode: row.hid.rawValue), row.hid, row.name)
        }
    }

    /// The shared `bindings.iosKeys` vectors: the same physical key gives the same token under every
    /// layout, whatever character it types (the web twin checks the same rows against `code`).
    func testTheSamePhysicalKeysGiveTheSameTokensUnderEveryLayout() {
        let presses = Self.iosKeys["presses"] as! [[String: Any]]
        XCTAssertGreaterThanOrEqual(presses.count, 32)
        var layouts = Set<String>()
        for v in presses {
            let keyCode = v["keyCode"] as! Int
            let name = "\(v["layout"]!) \(v["characters"]!)"
            layouts.insert(v["layout"] as! String)
            XCTAssertEqual(HID(uiKeyCode: keyCode)?.token, v["token"] as? String, name)
            XCTAssertEqual(HID(uiKeyCode: keyCode)?.code, v["code"] as? String, name)
            let decision = IOSKeyboard.press(keyCode: keyCode, modifierFlags: 0) { _ in true }
            XCTAssertEqual(decision, .take(v["token"] as! String), name)
        }
        XCTAssertTrue(layouts.isSuperset(of: ["US", "French", "Russian", "Japanese Kana"]))
    }

    // MARK: Which presses the playfield takes (acceptance 3.3 item 2)

    func testCmdCtrlAndOptionKeepTheirShortcutsAndShiftNeverBlocks() {
        let bound: (String) -> Bool = { ["k:15", "k:44", "k:41", "k:26"].contains($0) }
        XCTAssertEqual(IOSKeyboard.press(keyCode: 15, modifierFlags: 0, bound: bound), .take("k:15"))
        XCTAssertEqual(IOSKeyboard.press(keyCode: 15, modifierFlags: IOSKeyboard.shiftMask, bound: bound), .take("k:15"), "Shift+L still Flosses")
        XCTAssertEqual(IOSKeyboard.press(keyCode: 15, modifierFlags: IOSKeyboard.alphaShiftMask, bound: bound), .take("k:15"), "Caps Lock on")
        XCTAssertEqual(IOSKeyboard.press(keyCode: 15, modifierFlags: IOSKeyboard.numericPadMask, bound: bound), .take("k:15"))
        for mask in [IOSKeyboard.commandMask, IOSKeyboard.controlMask, IOSKeyboard.alternateMask] {
            XCTAssertEqual(IOSKeyboard.press(keyCode: 15, modifierFlags: mask, bound: bound), .pass, "a shortcut goes on up")
        }
        // Cmd-. (cancel) and Cmd-Tab always reach the system.
        XCTAssertEqual(IOSKeyboard.press(keyCode: 55, modifierFlags: IOSKeyboard.commandMask, bound: { _ in true }), .pass)
        XCTAssertEqual(IOSKeyboard.press(keyCode: 43, modifierFlags: 0, bound: { _ in true }), .pass, "Tab is never the game's")
        XCTAssertEqual(IOSKeyboard.press(keyCode: 9, modifierFlags: 0, bound: bound), .pass, "an unbound key goes on up")
        XCTAssertEqual(IOSKeyboard.press(keyCode: 0, modifierFlags: 0, bound: { _ in true }), .pass, "no key")
    }

    func testTodaysIOSKeysAreTheMacLegacyTable() {
        let ios = StageControls(stored: nil, platform: .ios)
        let mac = StageControls(stored: nil, platform: .mac)
        XCTAssertEqual(ios.table, mac.table, "legacy defaults until 2.12 (no flip in 3.3)")
        for (token, action) in [("k:26", ControlAction.moveUp), ("k:44", .scrub), ("k:8", .floss), ("k:20", .surge), ("k:21", .scan), ("k:41", .pause)] {
            XCTAssertEqual(ios.action(token), action, token)
        }
        XCTAssertNil(ios.action("k:43"), "Tab")
        XCTAssertNil(ios.action("k:224"), "Ctrl")
    }

    // MARK: Let-go (§5.6; acceptance 3.3 items 3, 5, 7)

    func testTheSizeGateLetsGoOnlyOnARealChange() {
        var gate = SizeChangeGate()
        XCTAssertFalse(gate.observe(width: 820, height: 1180), "the first layout is no change")
        XCTAssertFalse(gate.observe(width: 820, height: 1180), "a layout pass with the same size does not let go")
        XCTAssertFalse(gate.observe(width: 820.2, height: 1179.8), "sub-point rounding is the same size")
        XCTAssertTrue(gate.observe(width: 1180, height: 820), "rotation")
        XCTAssertFalse(gate.observe(width: 1180, height: 820))
        XCTAssertTrue(gate.observe(width: 694, height: 820), "Stage Manager resize, split view")
        XCTAssertTrue(gate.observe(width: 820, height: 1180), "and back")
        XCTAssertFalse(gate.observe(width: 0, height: 0), "a view out of its window has no size")
        XCTAssertFalse(gate.observe(width: 820, height: 1180), "back in the window at the same size")
    }

    func testAKeyHeldThroughALetGoNeedsAFreshPress() {
        var controls = StageControls(stored: nil, platform: .ios)
        _ = controls.press("k:44", lane: .uipress, fresh: true)
        _ = controls.press("k:26", lane: .uipress, fresh: true)
        var mailbox = ControlMailbox()
        controls.publish(into: &mailbox)
        XCTAssertTrue(mailbox.scrubHeld)
        // Rotation (F20), pressesCancelled or resign: the key lane and the pad go.
        controls.letGo(lane: .uipress)
        controls.letGo(lane: .pad)
        controls.publish(into: &mailbox)
        XCTAssertFalse(mailbox.scrubHeld, "neutral until a fresh press")
        XCTAssertEqual(mailbox.moveX, 0)
        XCTAssertEqual(mailbox.moveZ, 0)
        // The release of the key held across the let-go does nothing; a fresh press counts again.
        controls.release("k:44", lane: .uipress)
        _ = controls.press("k:44", lane: .uipress, fresh: true)
        controls.publish(into: &mailbox)
        XCTAssertTrue(mailbox.scrubHeld)
    }

    func testAKeyPressCountsAsKeysInUseAndNotAsThePad() {
        var controls = StageControls(stored: nil, platform: .ios)
        _ = controls.press("k:26", lane: .uipress, fresh: true)
        XCTAssertTrue(controls.keysInUse)
        XCTAssertFalse(controls.lastGameplayFromPad)
    }

    // MARK: Labels and legends (acceptance 3.3 item 8)

    func testLabelsAreLearnedOnlyWithNoModifiers() {
        XCTAssertEqual(IOSKeyboard.learnedLabel(characters: "ù", modifierFlags: 0), "Ù", "French ' position")
        XCTAssertEqual(IOSKeyboard.learnedLabel(characters: "m", modifierFlags: 0), "M", "French ; position")
        XCTAssertEqual(IOSKeyboard.learnedLabel(characters: "ж", modifierFlags: 0), "Ж", "Russian ; position")
        XCTAssertEqual(IOSKeyboard.learnedLabel(characters: "ß", modifierFlags: 0), "ß")
        XCTAssertNil(IOSKeyboard.learnedLabel(characters: ":", modifierFlags: IOSKeyboard.shiftMask))
        XCTAssertNil(IOSKeyboard.learnedLabel(characters: "@", modifierFlags: IOSKeyboard.alternateMask))
        XCTAssertNil(IOSKeyboard.learnedLabel(characters: "q", modifierFlags: IOSKeyboard.commandMask))
        XCTAssertNil(IOSKeyboard.learnedLabel(characters: " ", modifierFlags: 0), "Space keeps its name")
        XCTAssertNil(IOSKeyboard.learnedLabel(characters: "", modifierFlags: 0))
    }

    func testKeyLegendsShowOnlyWithAKeyboardAttachedOrThePadLastUsed() {
        XCTAssertFalse(IOSKeyboard.showsLegends(keyboardAttached: false, padLastUsed: false), "touch only: the touch hints")
        XCTAssertTrue(IOSKeyboard.showsLegends(keyboardAttached: true, padLastUsed: false))
        XCTAssertTrue(IOSKeyboard.showsLegends(keyboardAttached: false, padLastUsed: true))
    }

    // MARK: The connection toast (K5; twin of src/ui/controlsScreen.ts connectionToast)

    func testTheConnectionToastShowsOnceAndNeverOverControlsAFinaleOrCapture() {
        // DESIGN-212 F4: the controller toast takes the controls button's label (A44 below); nil keeps the Pause line.
        var c = ConnectionToast.Context(touchFirst: true)
        XCTAssertEqual(ConnectionToast.text(.keys, c, viewLabel: "View"), "Keyboard connected. Controls are in Pause.")
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: nil), "Controller connected. Controls are in Pause.")
        c.touchFirst = false
        XCTAssertNil(ConnectionToast.text(.keys, c, viewLabel: nil), "the keyboard toast is for touch-first devices only")
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: nil), "Controller connected. Controls are in Pause.")
        for block in [\ConnectionToast.Context.shown, \.controlsOpen, \.finale, \.capture] {
            var d = ConnectionToast.Context(touchFirst: true)
            d[keyPath: block] = true
            XCTAssertNil(ConnectionToast.text(.keys, d, viewLabel: "View"))
            XCTAssertNil(ConnectionToast.text(.pad, d, viewLabel: "View"))
        }
    }

    func testTheToastTextIsTheWebsTranslatedEnglish() throws {
        let web = try source("src/ui/controlsScreen.ts")
        XCTAssertTrue(web.contains("'Keyboard connected. Controls are in Pause.'"))
        XCTAssertTrue(web.contains("'Controller connected. Controls are in Pause.'"))
        XCTAssertTrue(web.contains("'Controller connected. Press {0} to see the controls.'"))
    }

    // MARK: DESIGN-212 A44: the controller toast names the live controls button

    func testA44TheControllerToastNamesTheControlsButton() {
        let c = ConnectionToast.Context(touchFirst: true)
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: "View"), "Controller connected. Press View to see the controls.")
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: "Create"), "Controller connected. Press Create to see the controls.")
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: nil), "Controller connected. Controls are in Pause.",
                       "no controls button in the table: the Pause line")
    }

    func testA44TheTemplateIsTranslatedWholeThenFilled() {
        let c = ConnectionToast.Context(touchFirst: true)
        let t: (String) -> String = { $0 == "Controller connected. Press {0} to see the controls." ? "«{0}»" : "~" + $0 }
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: "View", translate: t), "«View»")
        XCTAssertEqual(ConnectionToast.text(.pad, c, viewLabel: nil, translate: t), "~Controller connected. Controls are in Pause.")
        XCTAssertEqual(ConnectionToast.text(.keys, c, viewLabel: "View", translate: t), "~Keyboard connected. Controls are in Pause.")
    }

    func testA44TheLabelIsTheFirstPadSlotOfTheControlsActionInTheLiveTable() {
        let table = StageControls.table(stored: nil, platform: .ios)
        for (family, label) in [(PadFamily.xbox, "View"), (.playstation, "Create"), (.nintendo, "\u{2212}"), (.generic, "left menu button")] {
            let ctx = StageLegend.Context(table: table, scheme: .wasd, labeler: ControlLabeler(family: family))
            XCTAssertEqual(ConnectionToast.viewLabel(ctx), label, "\(family)")
        }
        let remapped = StageControls.table(stored: #"{"v":1,"pad":{"controlsOverlay":["p:1"]}}"#, platform: .ios)
        XCTAssertEqual(ConnectionToast.viewLabel(StageLegend.Context(table: remapped, scheme: .pad, labeler: ControlLabeler(family: .xbox))), "B")
        var none = table
        none[.pad, .controlsOverlay] = []
        XCTAssertNil(ConnectionToast.viewLabel(StageLegend.Context(table: none, scheme: .pad, labeler: ControlLabeler(family: .xbox))))
    }

    func testA44TheAppFillsTheLabelAndThePendingEntryHasItsCaller() throws {
        let app = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertTrue(app.contains("ConnectionToast.viewLabel(ControlLegendProvider.context(scheme: .pad))"))
        XCTAssertTrue(app.contains("ConnectionToast.text(kind, context, viewLabel: viewLabel, translate: { L10n.t($0) })"))
        XCTAssertTrue(app.contains("showArcadeToast(text, translated: true, intro: true)"))
        let overlay = try source("src/ui/ControlsOverlay.ts")
        XCTAssertTrue(overlay.contains("controlsOverlay"), "the web computes its label inside takeConnectionToast")
        let pending = try source("src/config/controlsCopyPending.ts")
        XCTAssertFalse(pending.contains("'controls.toast.padView'"))
    }

    /// The controller plays Toronto only: on any other stage the toast named a button that does nothing, and
    /// used up the one toast of the session.
    func testTheControllerToastShowsOnlyOnAStageTheControllerPlays() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertTrue(hud.contains("if gamepadPauseStage != nil { onInputConnected(.pad, controlsOpen) }"))
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("let gamepadPauseStage = mountedGamepadStage"))
        XCTAssertTrue(root.contains("guard coordinator.mode == .arcade, coordinator.activeCartridge.id == \"world_1\" else { return nil }"))
    }

    // MARK: The app's wiring (source text)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    /// The UIKit branch of the viewport, up to the AppKit one.
    private func uikitViewport() throws -> String {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let start = try XCTUnwrap(view.range(of: "#if canImport(UIKit)"))
        let end = try XCTUnwrap(view.range(of: "#elseif canImport(AppKit)"))
        return String(view[start.upperBound..<end.lowerBound])
    }

    func testThePlayfieldTakesPressesOnLaneUIPressAsFirstResponder() throws {
        let view = try uikitViewport()
        for needle in [
            "override var canBecomeFirstResponder: Bool",
            "override func pressesBegan(",
            "override func pressesEnded(",
            "override func pressesCancelled(",
            "IOSKeyboard.press(keyCode:",
            "lane: .uipress",
            "super.pressesBegan(",              // unhandled presses go on up (system shortcuts, Cmd-.)
            "becomeFirstResponder()",
        ] {
            XCTAssertTrue(view.contains(needle), needle)
        }
    }

    /// F21 (X6): while the playfield owns the keyboard it is the system's focused item and keeps the
    /// focus, so Space never presses a HUD button iPadOS had focused; once it gives the keyboard up the
    /// focus is free again. The simulator check (X6) and what Tab does (precode §5 item 6) are QA's.
    func testThePlayfieldHoldsTheSystemFocusWhileItOwnsTheKeyboard() throws {
        let view = try uikitViewport()
        for needle in [
            "override var canBecomeFocused: Bool { canOwnKeyboard }",
            "override func shouldUpdateFocus(in context: UIFocusUpdateContext) -> Bool",
            "if ownsKeyboard, context.previouslyFocusedItem === self, context.nextFocusedItem !== self { return false }",
            "UIFocusSystem.focusSystem(for: self)?.requestFocusUpdate(to: self)",
            "if isFocused { setNeedsFocusUpdate() }",
        ] {
            XCTAssertTrue(view.contains(needle), needle)
        }
        // Bound keys stop at the playfield; only the presses it did not take go on up.
        let began = try XCTUnwrap(view.range(of: "override func pressesBegan("))
        let body = String(view[began.lowerBound...].prefix(1800))
        XCTAssertTrue(body.contains("if !passed.isEmpty { super.pressesBegan(passed, with: event) }"))
        XCTAssertFalse(body.contains("super.pressesBegan(presses"), "a taken press never reaches the focus system")
    }

    func testARealSizeChangeLetsGoOfKeysAndPadButNotTheFinger() throws {
        let view = try uikitViewport()
        XCTAssertTrue(view.contains("SizeChangeGate()"))
        XCTAssertTrue(view.contains("sizeGate.observe("))
        let layout = try XCTUnwrap(view.range(of: "override func layoutSubviews()"))
        let body = String(view[layout.lowerBound...].prefix(900))
        XCTAssertTrue(body.contains("letGoKeysAndPad()"), "F20: the key and pad lanes only")
        XCTAssertFalse(body.contains("letGo()\n"), "the owning finger keeps steering")
        let letGo = try XCTUnwrap(view.range(of: "func letGoKeysAndPad()"))
        let letGoBody = String(view[letGo.lowerBound...].prefix(700))
        XCTAssertTrue(letGoBody.contains("letGoControls(lane: .uipress)"))
        XCTAssertTrue(letGoBody.contains("letGoControls(lane: .pad)"))
        XCTAssertFalse(letGoBody.contains("handlePointerUp"), "the finger is not let go")
    }

    func testResignLetsGoOfKeysAndPad() throws {
        let view = try uikitViewport()
        let resign = try XCTUnwrap(view.range(of: "@objc private func appWillResignActive()"))
        let body = String(view[resign.lowerBound...].prefix(500))
        XCTAssertTrue(body.contains("letGoKeysAndPad()"), "I1: lock, Control Center and the app switcher let go of keys")
        XCTAssertTrue(body.contains("gamepad?.suspend()"), "and of the controller")
    }

    func testTheStageControlsRuntimeRunsOnIOS() throws {
        let scene = try source("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift")
        XCTAssertTrue(scene.contains("StageControls(stored: ControlSettingsStore().raw(), platform: .ios)"))
        let merge = try XCTUnwrap(scene.range(of: "let merged = ControlMerge.merge("))
        let before = scene[scene.startIndex..<merge.lowerBound]
        // Not inside an open `#if os(macOS)` (a closed block earlier in the file does not count).
        if let lastIf = before.range(of: "#if", options: .backwards) {
            let closed = before.range(of: "#endif", options: .backwards).map { $0.lowerBound > lastIf.lowerBound } ?? false
            XCTAssertFalse(!closed && before[lastIf.lowerBound...].hasPrefix("#if os(macOS)"), "the merge runs on every OS")
        }
    }

    func testTheControlsScreenOffersKeyboardAndControllerOnIOS() throws {
        let screen = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        // F5.1: the screen and the How to Play guide build their environment with one core builder.
        XCTAssertTrue(screen.contains("ControlsGuide.nativeEnv("))
        let guide = try source("native-apple/Sources/MouthLifeCore/Controls/ControlsGuide.swift")
        XCTAssertTrue(guide.contains("env.iosKeyboard = true"), "3.3")
        XCTAssertTrue(guide.contains("env.iosController = true"), "3.4")
        XCTAssertTrue(screen.contains("GCKeyboard.coalesced"), "No keyboard detected until one is attached")
        XCTAssertTrue(screen.contains(".GCKeyboardDidConnect"), "attaching one switches the screen")
        XCTAssertFalse(screen.contains("guard platform == .mac else { return nil }"), "iOS sections are remappable")
    }
}
