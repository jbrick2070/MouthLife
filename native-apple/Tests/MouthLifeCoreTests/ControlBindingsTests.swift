import Foundation
import GameController
import XCTest
@testable import MouthLifeCore
#if os(macOS)
import Carbon.HIToolbox
#endif

/// The physical key table shared with the web (tests/controlBindings.test.ts reads the same fixture,
/// tests/fixtures/controlBindings.json) and the Mac's keyboard defaults read by physical key, so a
/// Russian, Korean, Japanese or French input source plays the same keys as U.S. (C-8), and a Space
/// that arrives as a no-break space still scrubs.
final class ControlBindingsTests: XCTestCase {
    static let fixture: [String: Any] = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("tests/fixtures/controlBindings.json")
        let data = try! Data(contentsOf: url)
        let root = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
        return root["bindings"] as! [String: Any]
    }()

    struct Row: Equatable { let name: String; let hid: Int; let code: String; let kVK: Int }

    var fixtureRows: [Row] {
        (Self.fixture["keys"] as! [[String: Any]]).map {
            Row(name: $0["name"] as! String, hid: ($0["hid"] as! NSNumber).intValue,
                code: $0["code"] as! String, kVK: ($0["kVK"] as! NSNumber).intValue)
        }
    }

    // MARK: A1, the rows

    func testTableMatchesTheSharedFixture() {
        let table = ControlBindings.keyRows.map { Row(name: $0.name, hid: $0.hid.rawValue, code: $0.code, kVK: Int($0.macKeyCode)) }
        XCTAssertEqual(table, fixtureRows)
    }

    func testEveryRowRoundTripsBetweenCodeHIDAndKeyCode() {
        for row in fixtureRows {
            let hid = HID(rawValue: row.hid)
            XCTAssertEqual(HID(macKeyCode: UInt16(row.kVK)), hid, row.name)
            XCTAssertEqual(HID(code: row.code), hid, row.name)
            XCTAssertEqual(hid.macKeyCode, UInt16(row.kVK), row.name)
            XCTAssertEqual(hid.code, row.code, row.name)
            XCTAssertEqual(hid.token, "k:\(row.hid)", row.name)
        }
        XCTAssertEqual(Set(fixtureRows.map(\.hid)).count, fixtureRows.count, "a HID usage appears twice")
        XCTAssertEqual(Set(fixtureRows.map(\.code)).count, fixtureRows.count, "a code appears twice")
        XCTAssertEqual(Set(fixtureRows.map(\.kVK)).count, fixtureRows.count, "a key code appears twice")
    }

    func testUnknownKeysHaveNoUsage() {
        XCTAssertNil(HID(macKeyCode: 0x60))   // F5: not in the table yet
        XCTAssertNil(HID(macKeyCode: 0xFFFF))
        XCTAssertNil(HID(code: "KeyB"))
        XCTAssertNil(HID(code: ""))
        XCTAssertNil(HID(rawValue: 5).macKeyCode)
        XCTAssertNil(HID(rawValue: 5).code)
    }

    func testGameControllerKeyCodesAreHIDUsages() {
        XCTAssertEqual(GCKeyCode.spacebar.rawValue, 44)
        XCTAssertEqual(GCKeyCode.keyL.rawValue, 15)
        XCTAssertEqual(GCKeyCode.leftShift.rawValue, 225)
    }

    #if os(macOS)
    /// Every key code in the table is the one Carbon names for that key.
    func testKeyCodesAreCarbonsVirtualKeys() {
        let carbon: [String: Int] = [
            "A": kVK_ANSI_A, "C": kVK_ANSI_C, "D": kVK_ANSI_D, "E": kVK_ANSI_E, "F": kVK_ANSI_F,
            "J": kVK_ANSI_J, "K": kVK_ANSI_K, "L": kVK_ANSI_L, "M": kVK_ANSI_M, "P": kVK_ANSI_P,
            "Q": kVK_ANSI_Q, "R": kVK_ANSI_R, "S": kVK_ANSI_S, "W": kVK_ANSI_W, "X": kVK_ANSI_X,
            "Z": kVK_ANSI_Z, "Enter": kVK_Return, "Esc": kVK_Escape, "Tab": kVK_Tab, "Space": kVK_Space,
            ";": kVK_ANSI_Semicolon, "'": kVK_ANSI_Quote, "`": kVK_ANSI_Grave, "CapsLock": kVK_CapsLock,
            "Right": kVK_RightArrow, "Left": kVK_LeftArrow, "Down": kVK_DownArrow, "Up": kVK_UpArrow,
            "ISO§": kVK_ISO_Section,
            "LCtrl": kVK_Control, "LShift": kVK_Shift, "LAlt": kVK_Option, "LMeta": kVK_Command,
            "RCtrl": kVK_RightControl, "RShift": kVK_RightShift, "RAlt": kVK_RightOption, "RMeta": kVK_RightCommand
        ]
        XCTAssertEqual(Set(carbon.keys), Set(fixtureRows.map(\.name)))
        for row in fixtureRows { XCTAssertEqual(row.kVK, carbon[row.name], row.name) }
    }

    // MARK: A25, the Mac reads the key, not the character

    func testMacKeysAreReadByPhysicalCode() {
        // kVK_ANSI_L types "д" (Russian) or "ㅣ" (Korean 2-Set): still k:15. Space typed as a
        // no-break space (U+00A0) or with no characters: still k:44. The character never enters.
        XCTAssertEqual(HID(macKeyCode: UInt16(kVK_ANSI_L))?.token, "k:15")
        XCTAssertEqual(HID(macKeyCode: UInt16(kVK_Space))?.token, "k:44")
        XCTAssertEqual(HID(macKeyCode: UInt16(kVK_Shift))?.token, "k:225")
        XCTAssertEqual(HID(macKeyCode: UInt16(kVK_RightShift))?.token, "k:229")
        // Ship 1 defaults: kVK_ANSI_E Flosses under the Russian layout ("у") as under U.S.
        XCTAssertEqual(HID(macKeyCode: UInt16(kVK_ANSI_E)).flatMap(ControlBindings.legacyMacAction(hid:)), .floss)
        XCTAssertEqual(HID(macKeyCode: UInt16(kVK_Space)).flatMap(ControlBindings.legacyMacAction(hid:)), .scrub)
        XCTAssertNil(HID(macKeyCode: UInt16(kVK_ANSI_L)).flatMap(ControlBindings.legacyMacAction(hid:)))
    }
    #endif

    // MARK: Ship 1's Mac defaults (today's keys, by physical code)

    func testLegacyMacDefaults() {
        for vector in Self.fixture["legacyMac"] as! [[String: Any]] {
            let hid = HID(rawValue: (vector["hid"] as! NSNumber).intValue)
            let action = vector["action"] as! String
            XCTAssertEqual(ControlBindings.legacyMacAction(hid: hid)?.rawValue, action, hid.token)
            XCTAssertEqual(ControlAction(rawValue: action), ControlBindings.legacyMacAction(hid: hid))
        }
        for raw in Self.fixture["legacyMacUnbound"] as! [NSNumber] {
            XCTAssertNil(ControlBindings.legacyMacAction(hid: HID(rawValue: raw.intValue)), "k:\(raw)")
        }
        let listed = (Self.fixture["legacyMac"] as! [[String: Any]]).count + (Self.fixture["legacyMacUnbound"] as! [Any]).count
        XCTAssertEqual(listed, fixtureRows.count, "every row is either a default or unbound")
    }

    // MARK: the app reads keys through the table (source text)

    private static let viewport: String = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/MouthLife3DViewport.swift")
        return try! String(contentsOf: url, encoding: .utf8)
    }()

    private func macSection() -> String {
        let source = Self.viewport
        guard let start = source.range(of: "#elseif canImport(AppKit)") else { XCTFail("no AppKit section"); return "" }
        return String(source[start.lowerBound...])
    }

    private func body(of signature: String, in source: String) -> String {
        guard let start = source.range(of: signature),
              let end = source.range(of: "\n    }\n", range: start.upperBound..<source.endIndex) else {
            XCTFail("no \(signature)")
            return ""
        }
        return String(source[start.lowerBound..<end.lowerBound])
    }

    func testMacKeyboardReadsThePhysicalKey() {
        let mac = macSection()
        XCTAssertNil(mac.range(of: #"\bMacArcadeKey\b"#, options: .regularExpression), "the character-based key map is gone")
        XCTAssertFalse(mac.contains("charactersIgnoringModifiers"), "no key is read by its character")
        let keyDown = body(of: "public override func keyDown(with event: NSEvent)", in: mac)
        XCTAssertTrue(keyDown.contains("HID(macKeyCode: event.keyCode)"), keyDown)
        // Today's defaults, plus Left Shift when the player added it (slice 1.5).
        XCTAssertTrue(keyDown.contains("ControlBindings.macAction(hid: hid, scrubWithLeftShift:"), keyDown)
        XCTAssertFalse(keyDown.contains(".characters"), keyDown)
    }

    func testShiftNoLongerBlocksMacKeys() {
        let mac = macSection()
        XCTAssertTrue(mac.contains("shortcutModifiers: NSEvent.ModifierFlags = [.command, .control, .option]"),
                      "Cmd, Ctrl and Option still block")
        XCTAssertFalse(mac.contains("shortcutModifiers.union(.shift)"), "Shift never blocks a key")
        let keyDown = body(of: "public override func keyDown(with event: NSEvent)", in: mac)
        // Shift still turns Tab into reverse Tab.
        XCTAssertTrue(keyDown.contains("window.selectPreviousKeyView(self)"), keyDown)
    }
}
