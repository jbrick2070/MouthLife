import Foundation
import XCTest
@testable import MouthLifeCore

/// A4 (Ship 1 subset): mouthlife.controls.v1, read with repair and written by read-modify-write that
/// keeps every field it does not own. Its twin is tests/controlSettings.test.ts; both read
/// tests/fixtures/controlBindings.json, settings. Native Ship 1 stores it on the Mac only.
final class ControlSettingsTests: XCTestCase {
    static let settings: [String: Any] = {
        let url = ControlMergeTests.root.appendingPathComponent("tests/fixtures/controlBindings.json")
        let json = try! JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
        return json["settings"] as? [String: Any] ?? [:]
    }()

    private func object(_ text: String) -> NSDictionary? {
        (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? NSDictionary
    }

    func testLivesUnderTheFrozenKey() {
        XCTAssertEqual(ControlSettings.storageKey, "mouthlife.controls.v1")
    }

    func testParseVectors() {
        let vectors = Self.settings["parse"] as? [[String: Any]] ?? []
        XCTAssertGreaterThanOrEqual(vectors.count, 10)
        for v in vectors {
            let name = v["name"] as! String
            let parsed = ControlSettings.parse(v["raw"] as? String)
            XCTAssertEqual(parsed.scrubMode.rawValue, v["scrubMode"] as? String, name)
            XCTAssertEqual(parsed.scrubWhileMoving, v["scrubWhileMoving"] as? Bool, name)
        }
    }

    func testReadModifyWriteVectors() {
        let vectors = Self.settings["setScrubWhileMoving"] as? [[String: Any]] ?? []
        XCTAssertGreaterThanOrEqual(vectors.count, 8)
        for v in vectors {
            let name = v["name"] as! String
            let on = v["scrubWhileMoving"] as! Bool
            let out = ControlSettings.withScrubWhileMoving(v["raw"] as? String, on)
            XCTAssertEqual(object(out), v["stored"] as? NSDictionary, name)
            XCTAssertEqual(ControlSettings.parse(out).scrubWhileMoving, on, name)
        }
    }

    func testNeverWritesLayoutNoticeSeenAndWritesInAStableOrder() {
        let out = ControlSettings.withScrubWhileMoving(#"{"v":1,"scrubMode":"hold","future":{"x":1}}"#, true)
        XCTAssertFalse(out.contains("layoutNoticeSeen"))
        XCTAssertEqual(ControlSettings.withScrubWhileMoving(out, true), out)
    }

    // MARK: Also scrub with Left Shift (slice 1.5)

    func testLeftShiftParseVectors() {
        let vectors = Self.settings["parseLeftShift"] as? [[String: Any]] ?? []
        XCTAssertGreaterThanOrEqual(vectors.count, 10)
        for v in vectors {
            let name = v["name"] as! String
            XCTAssertEqual(ControlSettings.parse(v["raw"] as? String).scrubWithLeftShift, v["scrubWithLeftShift"] as? Bool, name)
        }
    }

    func testLeftShiftReadModifyWriteVectors() {
        let vectors = Self.settings["setScrubWithLeftShift"] as? [[String: Any]] ?? []
        XCTAssertGreaterThanOrEqual(vectors.count, 10)
        for v in vectors {
            let name = v["name"] as! String
            let on = v["scrubWithLeftShift"] as! Bool
            let out = ControlSettings.withScrubWithLeftShift(v["raw"] as? String, on)
            XCTAssertEqual(object(out), v["stored"] as? NSDictionary, name)
            XCTAssertEqual(ControlSettings.parse(out).scrubWithLeftShift, on, name)
        }
    }

    func testA4RmwEndToEndWithLeftShift() {
        var raw = ControlSettings.withScrubWhileMoving(#"{"v":1,"scrubMode":"hold","future":{"x":1},"kbm":{"floss":["k:15"]}}"#, true)
        raw = ControlSettings.withScrubWithLeftShift(raw, true)
        XCTAssertEqual(object(raw), ["v": 1, "scrubMode": "auto", "future": ["x": 1], "kbm": ["floss": ["k:15"], "scrub": ["k:44", "k:225"]]] as NSDictionary)
        raw = ControlSettings.withScrubWithLeftShift(raw, false)
        XCTAssertEqual(object(raw), ["v": 1, "scrubMode": "auto", "future": ["x": 1], "kbm": ["floss": ["k:15"]]] as NSDictionary)
        XCTAssertFalse(raw.contains("layoutNoticeSeen"))
        XCTAssertEqual(ControlSettings.withScrubWithLeftShift(raw, false), raw)
    }

    func testTheTwoSettingsChangeIndependently() {
        let both = ControlSettings.withScrubWhileMoving(ControlSettings.withScrubWithLeftShift(nil, true), true)
        XCTAssertEqual(ControlSettings.parse(both), ControlSettings(scrubMode: .auto, scrubWithLeftShift: true))
        XCTAssertEqual(ControlSettings.parse(ControlSettings.withScrubWhileMoving(both, false)), ControlSettings(scrubMode: .hold, scrubWithLeftShift: true))
        XCTAssertEqual(ControlSettings.parse(ControlSettings.withScrubWithLeftShift(both, false)), ControlSettings(scrubMode: .auto, scrubWithLeftShift: false))
    }

    #if os(macOS)
    func testAddingLeftShiftIsWrittenByReadModifyWrite() {
        let defaults = suite()
        defaults.set(#"{"v":1,"scrubMode":"auto","future":{"x":1}}"#, forKey: ControlSettings.storageKey)
        let store = ControlSettingsStore(defaults: defaults)
        XCTAssertFalse(store.read().scrubWithLeftShift)
        XCTAssertTrue(store.setScrubWithLeftShift(true).scrubWithLeftShift)
        XCTAssertEqual(object(defaults.string(forKey: ControlSettings.storageKey)!),
                       ["v": 1, "scrubMode": "auto", "future": ["x": 1], "kbm": ["scrub": ["k:44", "k:225"]]] as NSDictionary)
        XCTAssertFalse(store.setScrubWithLeftShift(false).scrubWithLeftShift)
        XCTAssertEqual(object(defaults.string(forKey: ControlSettings.storageKey)!), ["v": 1, "scrubMode": "auto", "future": ["x": 1]] as NSDictionary)
        XCTAssertTrue(store.read().scrubWhileMoving)
    }
    #endif

    #if os(macOS)
    private func suite() -> UserDefaults {
        let name = "mouthlife.tests.controls.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: name)!
        addTeardownBlock { defaults.removePersistentDomain(forName: name) }
        return defaults
    }

    func testMissingKeyReadsAsHoldAndWritesNothing() {
        let defaults = suite()
        let store = ControlSettingsStore(defaults: defaults)
        XCTAssertFalse(store.read().scrubWhileMoving)
        XCTAssertFalse(store.read().scrubWhileMoving)
        XCTAssertNil(defaults.object(forKey: ControlSettings.storageKey))
    }

    func testCorruptValueIsLeftAloneUntilAChange() {
        let defaults = suite()
        defaults.set("{{", forKey: ControlSettings.storageKey)
        let store = ControlSettingsStore(defaults: defaults)
        XCTAssertEqual(store.read().scrubMode, .hold)
        XCTAssertEqual(defaults.string(forKey: ControlSettings.storageKey), "{{")
        store.setScrubWhileMoving(true)
        XCTAssertEqual(object(defaults.string(forKey: ControlSettings.storageKey)!), ["v": 1, "scrubMode": "auto"] as NSDictionary)
    }

    func testAChangeIsWrittenByReadModifyWrite() {
        let defaults = suite()
        defaults.set(#"{"v":1,"scrubMode":"hold","future":{"x":1},"kbm":{"floss":["k:15"]}}"#, forKey: ControlSettings.storageKey)
        let store = ControlSettingsStore(defaults: defaults)
        XCTAssertTrue(store.setScrubWhileMoving(true).scrubWhileMoving)
        XCTAssertTrue(store.read().scrubWhileMoving)
        let stored = object(defaults.string(forKey: ControlSettings.storageKey)!)
        XCTAssertEqual(stored, ["v": 1, "scrubMode": "auto", "future": ["x": 1], "kbm": ["floss": ["k:15"]]] as NSDictionary)
        XCTAssertFalse(store.setScrubWhileMoving(false).scrubWhileMoving)
        XCTAssertEqual(object(defaults.string(forKey: ControlSettings.storageKey)!)?["scrubMode"] as? String, "hold")
    }
    #endif
}
