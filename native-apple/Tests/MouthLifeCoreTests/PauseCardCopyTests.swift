import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b (d): the pause card's hints and its compact Controls block (DESIGN §2.13 "Compact Controls
/// block on the pause card and sheet", "Legends and prompts"). The two fixed Mac hints have no templated
/// English yet, so each shows only while the live table and labels make it true; the Controls block
/// carries the legend, the FKA line and "All controls".
final class PauseCardCopyTests: XCTestCase {
    private func table(_ raw: String? = nil) -> BindingTable {
        StageControls.table(stored: raw, platform: .mac)
    }

    func testTheKeysLineShowsWhileEQREscapeDoWhatItSays() {
        let line = PauseCardCopy.keysLine(table: table(), labeler: ControlLabeler())
        XCTAssertEqual(line, "Press E to Floss, Q for Surge, R to Scan, or Escape to pause or resume.")
    }

    func testTheKeysLineIsLeftOutWhenALabelDiffers() {
        // AZERTY: the key in Q's place prints A.
        XCTAssertNil(PauseCardCopy.keysLine(table: table(), labeler: ControlLabeler(learned: ["k:20": "A"])))
    }

    func testTheKeysLineIsLeftOutWhenTheTableNoLongerHasThoseKeys() {
        XCTAssertNil(PauseCardCopy.keysLine(table: table(#"{"v":1,"kbm":{"floss":["k:13"]}}"#), labeler: ControlLabeler()),
                     "E no longer Flosses")
        XCTAssertNil(PauseCardCopy.keysLine(table: table(#"{"v":1,"kbm":{"pause":["k:19"]}}"#), labeler: ControlLabeler()),
                     "Escape no longer pauses")
    }

    func testThePointerHintNamesRightClickOnlyWhileItFlosses() {
        XCTAssertEqual(PauseCardCopy.macPointerLines(rightClickFlosses: true),
                       ["Click a tooth and drag to steer and scrub. Right-click to Floss, or drag the Floss ring to aim."])
        XCTAssertEqual(PauseCardCopy.macPointerLines(rightClickFlosses: false),
                       ["Drag: steer and scrub", "Double-click: Floss"], "the Controls screen's own fixed rows")
    }

    func testEveryLanguageHasTheTextTheCardShows() {
        let english = [PauseCardCopy.allControls, PauseCardCopy.keysLineEnglish, PauseCardCopy.macPointerHint,
                       "Drag: steer and scrub", "Double-click: Floss", "Controls"]
        for code in ["de", "es", "fr", "ja", "ko", "pt", "zh"] {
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
            "PauseCardCopy.keysLine(table: macLegend.table, labeler: macLegend.labeler)",
            "PauseCardCopy.macPointerLines(rightClickFlosses: macLegend.rightClickFlosses)",
            "L10n.t(PauseCardCopy.allControls)",
            ".padCursor(id: PauseCardIDs.controls",
            "Label(L10n.t(\"Controls\")",
        ] {
            XCTAssertTrue(hud.contains(needle), needle)
        }
        XCTAssertFalse(hud.contains("\"Press E to Floss"), "the fixed keys line is no longer shown unconditionally")
        XCTAssertFalse(hud.contains("Right-click to Floss, or drag"), "the Mac pointer hint comes from PauseCardCopy")
        let pending = try source("src/config/controlsCopyPending.ts")
        XCTAssertFalse(pending.contains("'controls.compact.more'"), "All controls has its caller")
    }
}
