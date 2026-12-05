import Foundation
import XCTest
@testable import MouthLifeCore

/// A12 (slice 1.3): the controls settings are this device's, like the other comfort settings. They
/// never go into the save or an ML2 Sync Code, and Erase Save keeps them (Q4: the owner's
/// yes, 4 December 2026). Web twin: tests/controlSettingsIsolation.test.ts. The Swift encoder's key order is not
/// byte-stable, so saves are compared decoded.
final class ControlSettingsIsolationTests: XCTestCase {
    private func suite() -> UserDefaults {
        let name = "mouthlife.tests.isolation.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: name)!
        addTeardownBlock { defaults.removePersistentDomain(forName: name) }
        return defaults
    }

    private func exportCode(_ defaults: UserDefaults) -> String {
        let system = SaveSystem(storage: UserDefaultsSaveStorage(defaults: defaults), nowEpochMs: 1_700_000_000_000)
        var save = system.load(nowEpochMs: 1_700_000_000_000)
        save.playerProfile.displayName = "Sam"
        save.fluorideIons = 120
        _ = system.save(save, nowEpochMs: 1_700_000_000_001)
        return system.exportSyncCode()
    }

    func testTheSyncCodeDecodesToTheSameSaveWithAndWithoutTheControlsKey() throws {
        let plain = suite()
        let withKey = suite()
        withKey.set(ControlSettings.withScrubWhileMoving(nil, true), forKey: ControlSettings.storageKey)
        let a = try SaveSystem.decodeSaveFromSyncCode(exportCode(plain), nowEpochMs: 1_700_000_000_002)
        let b = try SaveSystem.decodeSaveFromSyncCode(exportCode(withKey), nowEpochMs: 1_700_000_000_002)
        XCTAssertEqual(a, b)
    }

    func testNeitherTheCodeNorTheStoredSaveMentionsTheControls() throws {
        let defaults = suite()
        defaults.set(ControlSettings.withScrubWhileMoving(nil, true), forKey: ControlSettings.storageKey)
        let code = exportCode(defaults)
        let decoded = try SaveSystem.decodeSaveFromSyncCode(code, nowEpochMs: 1_700_000_000_002)
        let decodedText = String(decoding: try JSONEncoder().encode(decoded), as: UTF8.self)
        let storedText = defaults.string(forKey: SaveSystem.storageKey) ?? ""
        XCTAssertFalse(storedText.isEmpty)
        for text in [decodedText, storedText] {
            XCTAssertNil(text.range(of: "controls", options: .caseInsensitive))
            XCTAssertFalse(text.contains("scrubMode"))
            XCTAssertFalse(text.contains("scrubWhileMoving"))
        }
    }

    /// DESIGN-212 §2.3: a chosen Hold (`scrubModeChosen`) and the controller's mode stay on the device too.
    func testAChosenHoldStaysOutOfTheCodeAndTheSave() throws {
        let plain = suite()
        let withKey = suite()
        withKey.set(#"{"v":1,"scrubMode":"hold","scrubModeChosen":true}"#, forKey: ControlSettings.storageKey)
        let codeWith = exportCode(withKey)
        let a = try SaveSystem.decodeSaveFromSyncCode(exportCode(plain), nowEpochMs: 1_700_000_000_002)
        let b = try SaveSystem.decodeSaveFromSyncCode(codeWith, nowEpochMs: 1_700_000_000_002)
        XCTAssertEqual(a, b)
        let decodedText = String(decoding: try JSONEncoder().encode(b), as: UTF8.self)
        let storedText = withKey.string(forKey: SaveSystem.storageKey) ?? ""
        XCTAssertFalse(storedText.isEmpty)
        for text in [decodedText, storedText] {
            XCTAssertFalse(text.contains("scrubModeChosen"))
            XCTAssertFalse(text.contains("padScrubMode"))
        }
    }

    func testTheSaveCodeNeverReadsTheKey() throws {
        let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/Sources/MouthLifeCore/Persistence/SaveSystem.swift"), encoding: .utf8)
        XCTAssertFalse(src.contains("mouthlife.controls"))
        XCTAssertFalse(src.contains("ControlSettings"))
    }

    /// Erase Save (AppCoordinator.eraseSave) removes only the keys it lists; the controls key is
    /// not among them, and the comment saying what is kept names the controls settings.
    func testEraseSaveKeepsTheControlsSettings() throws {
        let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/AppCoordinator.swift"), encoding: .utf8)
        let start = try XCTUnwrap(src.range(of: "private static let erasedDefaultsKeys: [String] = ["))
        let end = try XCTUnwrap(src.range(of: "]", range: start.upperBound..<src.endIndex))
        let list = String(src[start.upperBound..<end.lowerBound])
        XCTAssertFalse(list.contains("controls"), list)
        XCTAssertFalse(list.contains("ControlSettings"), list)
        let doc = try XCTUnwrap(src.range(of: "public func eraseSave() {"))
        let from = src.index(doc.lowerBound, offsetBy: -900, limitedBy: src.startIndex) ?? src.startIndex
        let comment = String(src[from..<doc.lowerBound])
        XCTAssertTrue(comment.contains("the controls settings"), comment)
        XCTAssertFalse(src.contains("removeObject(forKey: ControlSettings.storageKey)"))
    }
}
