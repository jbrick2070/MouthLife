import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b (b): controller capture on the Controls screen (DESIGN §2.13 "Capture (F14)", A22; pre-code
/// Mac 2.9 R1). Capture reads the view play will read once the override exists, ignores every button
/// held when it starts until that button is released (so the A that opened it is never captured), and
/// the menu's B cancels. View and Menu are valid targets. The app's adapter only reads the controller.
final class PadCaptureTests: XCTestCase {
    private func values(_ pressed: [Int: Double] = [:]) -> [Double] {
        (0..<16).map { pressed[$0] ?? 0 }
    }

    private func reader(capture: [Int: Double] = [:], menu: [Int: Double]? = nil) -> PadCaptureReader {
        var r = PadCaptureReader()
        r.begin(capture: values(capture), menu: values(menu ?? capture))
        return r
    }

    private func read(_ r: inout PadCaptureReader, _ capture: [Int: Double], menu: [Int: Double]? = nil) -> PadCaptureReader.Result {
        r.read(capture: values(capture), menu: values(menu ?? capture))
    }

    // MARK: The source

    func testCaptureReadsTheViewPlayWillReadOnceTheOverrideExists() {
        XCTAssertEqual(PadInputSource.captureSource(unmappedAvailable: true), .unmapped,
                       "the capture creates a controller override, so play will read the unmapped view")
        XCTAssertEqual(PadInputSource.captureSource(unmappedAvailable: false), .mapped, "no unmapped view: play stays mapped")
        XCTAssertEqual(PadInputSource.captureSource(unmappedAvailable: true),
                       PadInputSource.choose(padOverrides: true, unmappedAvailable: true))
    }

    // MARK: The press that opened it

    func testTheAThatOpenedCaptureIsNotCaptured() {
        var r = reader(capture: [0: 1])
        XCTAssertEqual(read(&r, [0: 1]), .none, "still held from the press that opened capture")
        XCTAssertEqual(read(&r, [:]), .none, "released")
        XCTAssertEqual(read(&r, [0: 1]), .choose("p:0"), "a fresh press of A is captured")
    }

    func testAButtonHeldAtTheStartWaitsForItsReleaseWhileOthersCapture() {
        var r = reader(capture: [0: 1])
        XCTAssertEqual(read(&r, [0: 1, 5: 1]), .choose("p:5"), "RB can be captured for Scan while A is still held")
    }

    func testViewAndMenuAreValidTargets() {
        var view = reader()
        XCTAssertEqual(read(&view, [8: 1]), .choose("p:8"))
        var menu = reader()
        XCTAssertEqual(read(&menu, [9: 1]), .choose("p:9"))
    }

    func testTheDPadAndTheStickPressesCapture() {
        var r = reader()
        XCTAssertEqual(read(&r, [14: 1]), .choose("p:14"))
        var l3 = reader()
        XCTAssertEqual(read(&l3, [10: 1]), .choose("p:10"))
    }

    func testTriggersCaptureThroughTheirHysteresis() {
        var r = reader()
        XCTAssertEqual(read(&r, [7: 0.3]), .none, "below the engage point")
        XCTAssertEqual(read(&r, [7: 0.4]), .choose("p:7"))
    }

    func testTwoPressesInOneReadCaptureTheFirstPosition() {
        var r = reader()
        XCTAssertEqual(read(&r, [3: 1, 2: 1]), .choose("p:2"))
    }

    func testOneResultPerCapture() {
        var r = reader()
        XCTAssertEqual(read(&r, [2: 1]), .choose("p:2"))
        XCTAssertEqual(read(&r, [2: 1, 3: 1]), .none, "the screen closes or reopens capture; nothing more until then")
        XCTAssertEqual(read(&r, [:]), .none)
    }

    // MARK: B cancels

    func testBCancels() {
        var r = reader()
        XCTAssertEqual(read(&r, [1: 1]), .cancel)
        XCTAssertEqual(read(&r, [:]), .none, "its release does nothing more")
    }

    func testABHeldAtTheStartCancelsOnlyOnAFreshPress() {
        var r = reader(capture: [1: 1])
        XCTAssertEqual(read(&r, [1: 1]), .none)
        XCTAssertEqual(read(&r, [:]), .none)
        XCTAssertEqual(read(&r, [1: 1]), .cancel)
    }

    func testTheMenusBCancelsEvenWhenTheUnmappedViewNamesItAnotherButton() {
        // A system remap A↔B: the menu (mapped) sees B where the unmapped view sees A. The player goes
        // back with the button the menus use, so that press cancels and is not captured as A.
        var r = reader()
        XCTAssertEqual(read(&r, [0: 1], menu: [1: 1]), .cancel)
    }

    func testANotConnectedReadingChangesNothing() {
        var r = reader()
        XCTAssertEqual(read(&r, [:]), .none)
    }

    // MARK: The app's wiring (source text, as the other native wiring tests read it)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testThePadOwnerCapturesForTheControlsScreen() throws {
        let pad = try source("native-apple/MouthLifeApp/Render/MacStageGamepad.swift")
        for needle in [
            "PadCaptureReader",                         // the pure reader
            "PadInputSource.captureSource(",            // the view play will read once the override exists
            "cursor.padCapture",                        // the screen's request
            "request.choose(",                          // the result goes to the screen's edit
            "request.cancel()",                         // B cancels
        ] {
            XCTAssertTrue(pad.contains(needle), needle)
        }
    }

    func testTheScreenAsksForControllerCaptureAndShowsTheSourceNote() throws {
        let screen = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        for needle in [
            "struct PadCaptureRequest",
            "var padCapture: PadCaptureRequest?",
            "cursor.padCapture = ",
            "target.cls == .pad",
            "PadSourceNoteProvider.note",
        ] {
            XCTAssertTrue(screen.contains(needle), needle)
        }
        XCTAssertFalse(screen.contains("SEAM 2.4"), "controller capture is wired")
    }
}
