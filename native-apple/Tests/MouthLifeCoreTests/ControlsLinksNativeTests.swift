import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.2g-d, native: the Hub "Controls" shortcut, the tutorial's "See all controls" and closing
/// line, and "Play the tutorial again" on the matching scheme (X13 links, read as source here).
final class ControlsLinksNativeTests: XCTestCase {
    private func source(_ rel: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(rel), encoding: .utf8)
    }

    func testEachSectionOpensTheTutorialOnItsScheme() {
        XCTAssertEqual(ControlsScreenCopy.tutorialScheme(.touch, platform: .iphone), .touch)
        XCTAssertEqual(ControlsScreenCopy.tutorialScheme(.touch, platform: .ipad), .touch)
        XCTAssertEqual(ControlsScreenCopy.tutorialScheme(.kbm, platform: .mac), .mouse, "the Mac's own guide is the pointer one")
        XCTAssertEqual(ControlsScreenCopy.tutorialScheme(.kbm, platform: .ipad), .keys)
        XCTAssertEqual(ControlsScreenCopy.tutorialScheme(.pad, platform: .mac), .pad)
    }

    func testTheScreenOpensTheTutorialOnItsSectionAndComesBack() throws {
        let src = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        XCTAssertTrue(src.contains("scheme: ControlsScreenCopy.tutorialScheme(input, platform: platform)"))
        XCTAssertTrue(src.contains("onSeeAllControls: { tutorialOpen = false }"))
    }

    func testTheTutorialLinksToTheControlsScreen() throws {
        let src = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        XCTAssertTrue(src.contains("public let onSeeAllControls: (() -> Void)?"))
        XCTAssertTrue(src.contains("TutorialGuide.Copy.seeAllControls"))
        XCTAssertTrue(src.contains("TutorialGuide.Copy.changeControlsAnyTime"))
        XCTAssertTrue(src.contains("page.id == .buttons || page.id == .ready"), "the buttons card and the closing card")
        XCTAssertEqual(TutorialGuide.Copy.seeAllControls, "See all controls")
        XCTAssertEqual(TutorialGuide.Copy.changeControlsAnyTime, "Change controls any time from Pause.")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("onSeeAllControls: coordinator.tutorialStartsDive ? nil : { coordinator.openControlsFromTutorial() }"), "not in the first Dive's guide")
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertTrue(coordinator.contains("public func openControlsFromTutorial()"))
    }

    func testTheHubHasAControlsShortcutBesideHowToPlay() throws {
        let hub = try source("native-apple/MouthLifeApp/UI/CompanionHubView.swift")
        XCTAssertTrue(hub.contains("case atlas, upgrades, almanac, sync, intro, howToPlay, controls, charity, settings"))
        XCTAssertTrue(hub.contains("case .controls: return \"Controls\""))
        XCTAssertTrue(hub.contains("case .controls: return .controls"), "a sheet from Home (J5)")
        XCTAssertTrue(hub.contains("    case controls\n"), "HubSheetKind.controls")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        let sheet = try XCTUnwrap(root.range(of: "case .controls:"))
        XCTAssertTrue(root[sheet.upperBound...].prefix(400).contains("ControlsScreen("), "the Hub sheet is the Controls screen")
        XCTAssertTrue(root[sheet.upperBound...].prefix(400).contains("placement: .sheet"))
    }

    /// "Play the tutorial again" draws the tall tutorial card in the Hub sheet: it opens at full
    /// height only, so the card cannot clip in a half-height sheet.
    func testTheHubControlsSheetOpensAtFullHeight() throws {
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains(".presentationDetents(Self.sheetDetents(sheet))"))
        XCTAssertTrue(root.contains("sheet == .controls ? [.large] : [.medium, .large]"))
        XCTAssertFalse(root.contains("sheetContent(sheet)\n                .presentationDetents([.medium, .large])"))
    }

    func testEveryLanguageTranslatesTheLinks() {
        for code in ["de", "es", "fr", "ja", "ko", "pt", "zh"] {
            let json = L10nCatalogs.json(for: code) ?? ""
            let catalog = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: String] ?? [:]
            for english in ["See all controls", "Change controls any time from Pause."] {
                XCTAssertNotNil(catalog[english], "\(code): \(english)")
                XCTAssertNotEqual(catalog[english], english, "\(code): \(english)")
            }
        }
    }
}
