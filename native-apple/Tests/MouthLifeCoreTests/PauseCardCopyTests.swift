import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b (d): the pause card's hints and its compact Controls block (DESIGN §2.13 "Compact Controls
/// block on the pause card and sheet", "Legends and prompts"). DESIGN-212 §6 (lane F4): the keys line and
/// the Mac pointer hint are templates, translated whole and then filled from the live table, so they name
/// the 2.12 keys; the Controls block carries the legend, the FKA line and "All controls".
final class PauseCardCopyTests: XCTestCase {
    private static let keysTemplate = "Press {0} to Floss, {1} for Surge, {2} to Scan, or {3} to pause or resume."
    private static let pointerTemplate = "Click a tooth and drag to steer and scrub. {0} to Floss, or drag the Floss ring to aim."

    private func table(_ raw: String? = nil) -> BindingTable {
        StageControls.table(stored: raw, platform: .mac)
    }

    private func ctx(_ raw: String? = nil, scheme: ControlLegend.Scheme = .wasd, labeler: ControlLabeler = ControlLabeler()) -> StageLegend.Context {
        StageLegend.Context(table: table(raw), scheme: scheme, labeler: labeler,
                            defaults: StageControls.defaultsTable(model: ControlModel.parse(raw), platform: .mac))
    }

    // MARK: The keys line (DESIGN-212 §6)

    func testTheKeysLineNamesTheWasdLegendSlotsAndPausesFirstKey() {
        // DESIGN-212 F4: under v2 the line names L ; ' (the wasd slots) and Esc (Pause's first key), no longer E Q R.
        XCTAssertEqual(PauseCardCopy.keysLine(ctx()), "Press L to Floss, ; for Surge, ' to Scan, or Esc to pause or resume.")
        XCTAssertEqual(PauseCardCopy.keysLine(ctx(scheme: .arrows)), "Press L to Floss, ; for Surge, ' to Scan, or Esc to pause or resume.",
                       "the wasd slots whatever the legend scheme")
    }

    func testTheKeysLineFollowsThePresetTheLayoutAndARemap() {
        XCTAssertEqual(PauseCardCopy.keysLine(ctx(#"{"v":1,"preset":"jkl"}"#)), "Press J to Floss, K for Surge, L to Scan, or Esc to pause or resume.")
        XCTAssertEqual(PauseCardCopy.keysLine(ctx(labeler: ControlLabeler(learned: ["k:51": "M", "k:52": "Ù"]))),
                       "Press L to Floss, M for Surge, Ù to Scan, or Esc to pause or resume.", "AZERTY")
        XCTAssertEqual(PauseCardCopy.keysLine(ctx(#"{"v":1,"kbm":{"floss":["k:9"],"pause":["k:19","k:41"]}}"#)),
                       "Press F to Floss, ; for Surge, ' to Scan, or P to pause or resume.")
    }

    func testTheKeysLineNeverNamesRightClick() {
        // Floss on right-click only: no keyboard slot, so the line is left out (the legend still names it).
        XCTAssertNil(PauseCardCopy.keysLine(ctx(#"{"v":1,"kbm":{"floss":["m:2"]}}"#)))
        XCTAssertEqual(PauseCardCopy.keysLine(ctx(#"{"v":1,"kbm":{"floss":["m:2","k:15"]}}"#)),
                       "Press L to Floss, ; for Surge, ' to Scan, or Esc to pause or resume.")
    }

    func testTheKeysLineShowsOnlyWhileAllFourHaveAKeyboardSlot() {
        for action in [ControlAction.floss, .surge, .scan, .pause] {
            var t = table()
            t[.kbm, action] = []
            XCTAssertNil(PauseCardCopy.keysLine(StageLegend.Context(table: t, scheme: .wasd)), "\(action)")
        }
    }

    func testTheKeysLineIsTranslatedWholeThenFilled() {
        let labeler = ControlLabeler(translate: { $0 == Self.keysTemplate ? "{3}|{2}|{1}|{0}" : "~" + $0 })
        XCTAssertEqual(PauseCardCopy.keysLine(ctx(labeler: labeler)), "~Esc|'|;|L", "Esc is a translated key name")
    }

    // MARK: The Mac pointer hint (DESIGN-212 §6)

    func testThePointerHintNamesFlossesFirstMouseButton() {
        XCTAssertEqual(PauseCardCopy.macPointerLines(ctx()),
                       ["Click a tooth and drag to steer and scrub. Right-click to Floss, or drag the Floss ring to aim."])
        XCTAssertEqual(PauseCardCopy.macPointerLines(ctx(#"{"v":1,"kbm":{"floss":["k:15","m:3"]}}"#)),
                       ["Click a tooth and drag to steer and scrub. Mouse 4 to Floss, or drag the Floss ring to aim."])
    }

    func testThePointerHintFallsBackToTheFixedRowsWithNoMouseFloss() {
        XCTAssertEqual(PauseCardCopy.macPointerLines(ctx(#"{"v":1,"kbm":{"floss":["k:15"]}}"#)),
                       ["Drag: steer and scrub", "Double-click: Floss"], "the Controls screen's own fixed rows")
    }

    func testThePointerHintIsTranslatedWholeThenFilled() {
        let labeler = ControlLabeler(translate: { $0 == Self.pointerTemplate ? "«{0}»" : "~" + $0 })
        XCTAssertEqual(PauseCardCopy.macPointerLines(ctx(labeler: labeler)), ["«~Right-click»"])
        XCTAssertEqual(PauseCardCopy.macPointerLines(ctx(#"{"v":1,"kbm":{"floss":["k:15"]}}"#, labeler: labeler)),
                       ["~Drag: steer and scrub", "~Double-click: Floss"])
    }

    func testEveryLanguageHasTheTextTheCardShows() {
        let english = [PauseCardCopy.allControls, Self.keysTemplate, Self.pointerTemplate,
                       "Drag: steer and scrub", "Double-click: Floss", "Controls"]
        XCTAssertEqual(PauseCardCopy.keysLineTemplate, Self.keysTemplate)
        XCTAssertEqual(PauseCardCopy.macPointerHint, Self.pointerTemplate)
        for code in ["de", "es", "fr", "ja", "ko", "pt", "zh", "zh-Hant", "zh-HK"] {
            let json = L10nCatalogs.json(for: code) ?? ""
            let catalog = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: String] ?? [:]
            for text in english { XCTAssertNotNil(catalog[text], "\(code): \(text)") }
        }
    }

    // MARK: The app's wiring (source text, as the other native wiring tests read it)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testThePauseCardUsesTheLiveHintsAndCarriesTheControlsBlock() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        for needle in [
            "PauseCardCopy.keysLine(macLegend)",
            "PauseCardCopy.macPointerLines(macLegend)",
            "L10n.t(PauseCardCopy.allControls)",
            ".padCursor(id: PauseCardIDs.controls",
            "Label(L10n.t(\"Controls\")",
        ] {
            XCTAssertTrue(hud.contains(needle), needle)
        }
        XCTAssertFalse(hud.contains("\"Press E to Floss"), "the fixed keys line is no longer shown unconditionally")
        XCTAssertFalse(hud.contains("Right-click to Floss, or drag"), "the Mac pointer hint comes from PauseCardCopy")
        let copy = try source("native-apple/Sources/MouthLifeCore/Config/PauseCardCopy.swift")
        XCTAssertFalse(copy.contains("Press E to Floss"), "DESIGN-212 §6: the keys line is templated")
        XCTAssertFalse(copy.contains("Right-click to Floss"), "DESIGN-212 §6: the pointer hint is templated")
        let pending = try source("src/config/controlsCopyPending.ts")
        XCTAssertFalse(pending.contains("'controls.compact.more'"), "All controls has its caller")
        XCTAssertFalse(pending.contains("'pause.keysLine'"), "DESIGN-212 F4: the keys line has its caller")
        XCTAssertFalse(pending.contains("'pause.pointerHint'"), "DESIGN-212 F4: the pointer hint has its caller")
    }
}
