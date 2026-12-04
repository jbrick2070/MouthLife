import Foundation
import XCTest
@testable import MouthLifeCore

/// C-9 (A15): the Mac's 3D view follows the picture quality for its anti-aliasing, as the iPhone's
/// always has, and SwiftUI's updates write a view property only when it really changes (setting the
/// anti-aliasing rebuilds the view's render targets).
final class SceneAntialiasingTests: XCTestCase {
    func testQualityPicksTheAntialiasing() {
        XCTAssertEqual(SceneAntialiasing.antialiasing(for: .low), .multisampling2X)
        XCTAssertEqual(SceneAntialiasing.antialiasing(for: .medium), .multisampling4X)
        XCTAssertEqual(SceneAntialiasing.antialiasing(for: .ultra), .multisampling4X)
    }

    private static let viewport: String = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/MouthLife3DViewport.swift")
        return try! String(contentsOf: url, encoding: .utf8)
    }()

    /// The body of `func <name>(` up to the first line that closes it at the function's own indent.
    private func body(of name: String) -> String {
        let source = Self.viewport
        guard let start = source.range(of: "public func \(name)(") else {
            XCTFail("no func \(name) in MouthLife3DViewport.swift")
            return ""
        }
        guard let end = source.range(of: "\n    }\n", range: start.upperBound..<source.endIndex) else {
            XCTFail("func \(name) never closes")
            return ""
        }
        return String(source[start.lowerBound..<end.lowerBound])
    }

    func testMacViewIsMadeWithTheQualitysAntialiasing() {
        let make = body(of: "makeNSView")
        XCTAssertFalse(make.contains(".multisampling4X"), "makeNSView must not fix 4x MSAA whatever the quality")
        XCTAssertTrue(make.contains("SceneAntialiasing.antialiasing(for: quality)"), make)
    }

    func testMacViewUpdateWritesOnlyWhatChanged() {
        let update = body(of: "updateNSView")
        XCTAssertTrue(update.contains("SceneAntialiasing.antialiasing(for: quality)"), "updateNSView must apply the quality")
        let lines = update.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }
        let writes = lines.filter { $0.range(of: #"nsView\.\w+ = "#, options: .regularExpression) != nil }
        XCTAssertFalse(writes.isEmpty)
        XCTAssertTrue(writes.contains { $0.contains("nsView.antialiasingMode = ") }, "updateNSView must write the anti-aliasing")
        for write in writes {
            let property = write.range(of: #"nsView\.(\w+) = "#, options: .regularExpression).map { String(write[$0]) }!
                .replacingOccurrences(of: " = ", with: "")
            // `if nsView.x != new { nsView.x = new }`, or `==` against a negated Bool as the iPhone writes it
            let guarded = write.hasPrefix("if \(property) != ") || write.hasPrefix("if \(property) == ")
            XCTAssertTrue(guarded, "unguarded write in updateNSView: \(write)")
        }
    }

    /// The iPhone's view keeps its guarded writes and now reads the same shared choice.
    func testIOSViewUsesTheSharedChoice() {
        let update = body(of: "updateUIView")
        XCTAssertTrue(update.contains("SceneAntialiasing.antialiasing(for: quality)"), update)
        XCTAssertTrue(update.contains("if uiView.antialiasingMode != antialiasing"), update)
    }
}
