import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.2g-c: the native Controls screen on iPhone, iPad and Mac (DESIGN §2.13, K1c, K2).
///
/// The words come from `ControlsScreenCopy` (Core, so they are tested here); the screen itself is
/// SwiftUI in the app target, so its structure is read as source, as ControlsPauseCardTests does.
/// X13 (XCUITest), I4 and M11 (hands-on) cannot run headless in this worktree and stay for the owner.
final class ControlsScreenNativeTests: XCTestCase {
    private func source(_ rel: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(rel), encoding: .utf8)
    }

    private func rows(_ input: ControlsGuide.Input, _ platform: ControlsGuide.Platform, duo: Bool = false, steer: Bool = false) -> [ControlsGuide.Row] {
        var o = ControlsGuide.Options(platform: platform, table: ControlBindings.defaults(.legacy, platform == .web ? .web : platform == .mac ? .mac : .ios))
        o.duoFoldSeen = duo
        o.steer = steer
        return ControlsGuide.rows(input, o).flatMap(\.rows)
    }

    private func touchText(_ platform: ControlsGuide.Platform, duo: Bool = false, steer: Bool = false) -> [(String, [String])] {
        rows(.touch, platform, duo: duo, steer: steer).compactMap { row in
            guard case let .touch(id, steer) = row else { return nil }
            return (ControlsScreenCopy.touchName(id), ControlsScreenCopy.touchLines(id, platform: platform, steer: steer))
        }
    }

    // MARK: Copy

    func testIPhoneTouchRowsNameTheHudsControlsAndTheWayWithoutAGesture() {
        let text = touchText(.iphone)
        XCTAssertEqual(text.map(\.0), ["Steer and scrub", "Floss", "Zip", "Surge", "Scan", "Pause"])
        XCTAssertEqual(text[0].1, [
            "Touch and hold the city. The brush heads for your finger and scrubs while your finger is down.",
            "Or use the thumbstick: drag to move. Holding it scrubs, even when you rest.",
            "One finger steers at a time.",
        ])
        XCTAssertEqual(text[1].1, ["Tap FLOSS for a Floss that aims itself, or drag from FLOSS to aim, then let go. Double-tap the city for a quick Floss."])
        XCTAssertEqual(text[2].1, ["When \"Tap to Zip!\" shows near a narrow gap, tap it to floss through. Until then it reads \"Closer to Zip\"."])
        XCTAssertEqual(text[3].1, ["Tap SURGE when it is full. It shows how full it is."])
        XCTAssertEqual(text[4].1, ["Tap SCAN. It counts down while it recharges."])
        XCTAssertEqual(text[5].1, ["Tap the pause button at the top. The house button pauses first, then offers the way out."])
    }

    func testTheDuoRowShowsOnlyAfterAFoldWasSeen() {
        XCTAssertFalse(touchText(.iphone).map(\.0).contains("iPhone Duo"))
        let duo = touchText(.iphone, duo: true)
        XCTAssertEqual(duo.last?.0, "iPhone Duo")
        XCTAssertEqual(duo.last?.1, ["With iPhone Duo open flat, the stick and buttons sit at the outer edges. Left-Handed swaps the pages."])
        XCTAssertFalse(touchText(.ipad, duo: true).map(\.0).contains("iPhone Duo"), "the Duo is an iPhone")
    }

    func testTheWebKeepsItsOwnTouchWords() {
        let web = touchText(.web, steer: true)
        XCTAssertEqual(web[0].1, ["Use the pad: drag to move. Holding it scrubs, even when you rest.", "Drag on the tooth to steer and scrub. Turn this off with Steer."])
        XCTAssertEqual(touchText(.web, steer: false)[0].1, ["Use the pad: drag to move. Holding it scrubs, even when you rest."])
        XCTAssertEqual(web[1].1, ["Tap the Floss ring, or drag from it to aim. Double-tap the tooth for a quick Floss."])
    }

    func testThePictureCalloutsAreNumberedInTheDesignsOrder() {
        XCTAssertEqual(ControlsScreenCopy.callouts(.iphone), ["Thumbstick", "Floss ring", "Surge", "Scan", "Pause", "Double-tap the city", "Tap to Zip"])
        XCTAssertEqual(ControlsScreenCopy.callouts(.web)[5], "Double-tap the tooth")
    }

    func testChipsCarryTheirSpokenNames() {
        XCTAssertEqual(ControlsScreenCopy.chip("k:80", family: .xbox), .init(label: "←", spoken: "Left Arrow"))
        XCTAssertEqual(ControlsScreenCopy.chip("k:8", family: .xbox), .init(label: "E", spoken: "E"))
        XCTAssertEqual(ControlsScreenCopy.chip("k:225", family: .xbox), .init(label: "Left Shift", spoken: "Left Shift"))
        XCTAssertEqual(ControlsScreenCopy.chip("p:0", family: .playstation), .init(label: "✕", spoken: "Cross"))
        XCTAssertEqual(ControlsScreenCopy.chip("p:4", family: .xbox), .init(label: "LB", spoken: "Left bumper"))
    }

    func testAListOfNamesReadsAsOneSentence() {
        XCTAssertEqual(ControlsScreenCopy.spokenList([]), "Not set")
        XCTAssertEqual(ControlsScreenCopy.spokenList(["Space"]), "Space")
        XCTAssertEqual(ControlsScreenCopy.spokenList(["Space", "Left Shift"]), "Space or Left Shift")
        XCTAssertEqual(ControlsScreenCopy.spokenList(["E", "F", "G"]), "E, F or G")
        // The whole template goes through the translator before it is filled (A38).
        let de = ControlsScreenCopy.spokenList(["Space", "Left Shift"]) { $0 == "{0} or {1}" ? "{0} oder {1}" : $0 }
        XCTAssertEqual(de, "Space oder Left Shift")
    }

    func testTheMoveRowReadsWASDOrTheArrowKeys() throws {
        guard case let .move(tokens, stick) = try XCTUnwrap(rows(.kbm, .mac).first) else { return XCTFail("Move comes first") }
        XCTAssertNil(stick)
        let groups = ControlsScreenCopy.moveGroups(tokens)
        XCTAssertEqual(groups.map { $0.map { ControlsScreenCopy.chip($0, family: .xbox).label } }, [["W", "A", "S", "D"], ["↑", "←", "↓", "→"]])
        XCTAssertEqual(ControlsScreenCopy.moveSpoken(tokens, family: .xbox), "W A S D or Up Arrow Left Arrow Down Arrow Right Arrow")
        XCTAssertEqual(ControlsScreenCopy.padMoveText(.left), "Left stick or D-pad")
        XCTAssertEqual(ControlsScreenCopy.padMoveText(.right), "Right stick or D-pad")
    }

    func testTheMacKeyboardRowsComeFromTheLiveTable() {
        var table = ControlBindings.defaults(.legacy, .mac)
        table.kbm[.scrub] = ["k:44", "k:225"]
        var o = ControlsGuide.Options(platform: .mac, table: table)
        o.scrubMode = .auto
        let all = ControlsGuide.rows(.kbm, o).flatMap(\.rows)
        let scrub = all.compactMap { row -> [String]? in
            if case let .action(.scrub, tokens, auto) = row { XCTAssertTrue(auto); return tokens }
            return nil
        }.first
        XCTAssertEqual(scrub.map { ControlsScreenCopy.spokenList($0.map { ControlsScreenCopy.chip($0, family: .xbox).spoken }) }, "Space or Left Shift")
        XCTAssertEqual(ControlsScreenCopy.scrubsWhileYouMove, "Scrubs while you move")
    }

    func testEveryRowHasAName() {
        for action in ControlAction.allCases { XCTAssertFalse(ControlsScreenCopy.actionName(action).isEmpty, action.rawValue) }
        XCTAssertEqual(ControlsScreenCopy.actionName(.controlsOverlay), "Controls")
        XCTAssertEqual(ControlsScreenCopy.actionName(.toggleAutoScrub), "Auto-scrub on/off")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.mouseDrag), "Drag: steer and scrub")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickAim), "Right stick: aim")
        XCTAssertEqual(ControlsScreenCopy.inputName(.kbm), "Keyboard & Mouse")
    }

    func testStatusLinesAndTheFooter() {
        XCTAssertEqual(ControlsScreenCopy.statusText(.noController, padName: nil), "No controller connected")
        XCTAssertEqual(ControlsScreenCopy.statusText(.noKeyboard, padName: nil), "No keyboard detected")
        XCTAssertEqual(ControlsScreenCopy.statusText(.padName, padName: "Xbox Wireless Controller"), "Xbox Wireless Controller connected")
        XCTAssertEqual(ControlsScreenCopy.footerText(.pad, family: .xbox), "A Change · B Back · LB/RB Switch input")
        XCTAssertEqual(ControlsScreenCopy.footerText(.pad, family: .playstation), "✕ Change · ○ Back · L1/R1 Switch input")
        XCTAssertEqual(ControlsScreenCopy.footerText(.kbm, family: .xbox), "Tab Move · Enter Change · Esc Close")
        XCTAssertNil(ControlsScreenCopy.footerText(.touch, family: .xbox), "touch has no footer")
        XCTAssertEqual(ControlsScreenCopy.context("Controls", "Keyboard & Mouse"), "Controls, Keyboard & Mouse")
    }

    // MARK: The app's sources

    func testTheTutorialPartsAreOpenedUpForTheScreen() throws {
        let src = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        for name in ["TutorialKeycaps", "TutorialButtonPicture", "TutorialDemoStage"] {
            XCTAssertTrue(src.contains("\nstruct \(name): View"), "\(name) is internal (K2/J2)")
            XCTAssertFalse(src.contains("private struct \(name)"), name)
        }
    }

    /// A37, native: every control the Touch section names exists in the HUD, and the pause button reads "Pause".
    func testTheTouchGuideMatchesTheHud() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        for label in ["Brush Thumbstick", "Floss & Floss Zip", "Surge", "SCAN"] {
            let plain = hud.contains(".accessibilityLabel(L10n.t(\"\(label)\"))")
            let verbatim = hud.contains(".accessibilityLabel(Text(verbatim: L10n.t(\"\(label)\")))")
            XCTAssertTrue(plain || verbatim, label)
        }
        XCTAssertTrue(hud.contains("\"🧵 Tap to Zip!\""))
        let pause = try XCTUnwrap(hud.range(of: "private var pauseButton: some View {"))
        let end = try XCTUnwrap(hud.range(of: "\n    }\n", range: pause.upperBound..<hud.endIndex))
        XCTAssertTrue(hud[pause.upperBound..<end.lowerBound].contains(".accessibilityLabel(L10n.t(\"Pause\"))"), "the pause button reads Pause")
    }

    func testControllerGuideExplainsThePlayableStage() throws {
        let screen = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains(#"coordinator.mode == .arcade, coordinator.activeCartridge.id == "world_1""#))
        let pad = try XCTUnwrap(screen.range(of: "if input == .pad {"))
        let end = try XCTUnwrap(screen[pad.upperBound...].firstIndex(of: "}"))
        XCTAssertTrue(screen[pad.upperBound..<end].contains(#"Text(t("Controller play is available only in Toronto in Arcade mode."))"#))
    }

    func testTheScreenIsBuiltFromTheGuideModelAndStandardControls() throws {
        let src = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        for needle in [
            "ControlsGuide.inputs(", "ControlsGuide.opensOn(", "ControlsGuide.howButtonsWork(", "ControlsGuide.rows(", "ControlsGuide.options(",
            ".pickerStyle(.segmented)", "Toggle(", "TutorialButtonPicture(", "TutorialKeycaps(", "TutorialPicture(name: \"dive-1\")",
            ".accessibilityAddTraits(.isHeader)", ".accessibilityElement(children: .ignore)",
            // translated through the screen's `t`, which is L10n.t
            "private func t(_ english: String) -> String { L10n.t(english) }",
            "t(\"Play the tutorial again\")", "t(\"Menu buttons do not change.\")", "t(\"How buttons work\")",
            "t(\"Automatic scrubs whenever you move.\")", "t(\"Touch scrubs while you hold.\")",
        ] {
            XCTAssertTrue(src.contains(needle), needle)
        }
        XCTAssertFalse(src.contains("ArcadeHudView("), "no HUD clone (K2)")
    }

    func testTheTouchPictureIsDecorative() throws {
        let src = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        let picture = try XCTUnwrap(src.range(of: "private var touchPicture: some View {"))
        let end = try XCTUnwrap(src.range(of: "\n    }\n", range: picture.upperBound..<src.endIndex))
        let body = src[picture.upperBound..<end.lowerBound]
        XCTAssertTrue(body.contains(".allowsHitTesting(false)"))
        XCTAssertTrue(body.contains(".accessibilityHidden(true)"))
        XCTAssertFalse(body.contains("TimelineView"), "nothing in it moves")
    }

    func testSettingsPushesTheScreenAndKeepsTheAutoScrubToggle() throws {
        let src = try source("native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift")
        let comfort = try XCTUnwrap(src.range(of: "// Comfort card."))
        let brushing = try XCTUnwrap(src.range(of: "// Brushing card"))
        let card = src[comfort.upperBound..<brushing.lowerBound]
        XCTAssertTrue(card.contains("NavigationLink"), "pushed inside the Settings NavigationStack (J5)")
        XCTAssertTrue(card.contains("controlsScreen"))
        XCTAssertTrue(card.contains("Toggle(L10n.t(\"Scrub automatically while moving\"), isOn: scrubAutoBinding)"), "the 1.3 toggle stays")
        XCTAssertTrue(src.contains("ControlsScreen(placement: .pushed, scrubAuto: scrubAutoBinding"), "the screen and the toggle share one value")
        XCTAssertTrue(src.contains("onChangeScrubWhileMoving(on)"), "either one tells the coordinator")
    }

    func testThePauseCardOpensTheScreenAsASheetOnEveryOS() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertTrue(hud.contains(".sheet(isPresented: $controlsOpen"))
        XCTAssertTrue(hud.contains("ControlsScreen("))
        XCTAssertTrue(hud.contains("placement: .sheet"))
        let button = try XCTUnwrap(hud.range(of: "Label(L10n.t(\"Controls\")"))
        let mac = hud.range(of: "#if os(macOS)", options: .backwards, range: hud.startIndex..<button.lowerBound)
        let endif = mac.flatMap { hud.range(of: "#endif", range: $0.upperBound..<button.lowerBound) }
        XCTAssertTrue(mac == nil || endif != nil, "the pause card's Controls button is on iOS too")
    }

    func testTheNewXcodeFileIsInTheAppTarget() throws {
        let project = try source("native-apple/MouthLife.xcodeproj/project.pbxproj")
        XCTAssertTrue(project.contains("/* ControlsScreen.swift in Sources */ = {isa = PBXBuildFile;"))
        XCTAssertTrue(project.contains("path = MouthLifeApp/UI/Sheets/ControlsScreen.swift;"))
    }

    func testEveryLanguageTranslatesTheNativeStrings() {
        let native = [
            "Touch and hold the city. The brush heads for your finger and scrubs while your finger is down.",
            "Or use the thumbstick: drag to move. Holding it scrubs, even when you rest.",
            "One finger steers at a time.",
            "Tap FLOSS for a Floss that aims itself, or drag from FLOSS to aim, then let go. Double-tap the city for a quick Floss.",
            "With iPhone Duo open flat, the stick and buttons sit at the outer edges. Left-Handed swaps the pages.",
            "Double-tap the city",
        ]
        for code in ["de", "es", "fr", "ja", "ko", "pt", "zh"] {
            let json = L10nCatalogs.json(for: code) ?? ""
            let catalog = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: String] ?? [:]
            for english in native {
                let tr = catalog[english]
                XCTAssertNotNil(tr, "\(code): \(english)")
                XCTAssertNotEqual(tr, english, "\(code): \(english)")
            }
        }
    }
}
