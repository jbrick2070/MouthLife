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

    func testSprint17SceneAndUiContracts() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let spriteSrc = try String(contentsOf: root.appendingPathComponent("MouthLifeApp/Render/SpriteModels.swift"), encoding: .utf8)
        let meshSrc = try String(contentsOf: root.appendingPathComponent("MouthLifeApp/Render/ProceduralMeshBuilder.swift"), encoding: .utf8)
        let sceneSrc = try String(contentsOf: root.appendingPathComponent("MouthLifeApp/Render/MouthLifeSceneController.swift"), encoding: .utf8)
        let rootViewSrc = try String(contentsOf: root.appendingPathComponent("MouthLifeApp/UI/RootContentView.swift"), encoding: .utf8)
        let brushViewSrc = try String(contentsOf: root.appendingPathComponent("MouthLifeApp/UI/BrushAlongView.swift"), encoding: .utf8)

        // dressGerm returns Bool and buildMutansNode returns early on clone success before fallback geometry.
        XCTAssertTrue(spriteSrc.contains("static func dressGerm(_ root: SCNNode, rootLift: Float, compact: SCNGeometry?) -> Bool"))
        guard let mutansStart = meshSrc.range(of: "public static func buildMutansNode("),
              let mutansEnd = meshSrc.range(of: "public static func buildAcidPoolNode(", range: mutansStart.upperBound..<meshSrc.endIndex) else {
            return XCTFail("Missing buildMutansNode")
        }
        let mutansBody = String(meshSrc[mutansStart.lowerBound..<mutansEnd.lowerBound])
        guard let dressIdx = mutansBody.range(of: "if SpriteModels.dressGerm(root, rootLift: 0.34, compact: compact)")?.lowerBound,
              let fallbackIdx = mutansBody.range(of: "let headSphere = SCNSphere")?.lowerBound else {
            return XCTFail("buildMutansNode must call dressGerm before creating fallback geometry")
        }
        XCTAssertLessThan(dressIdx, fallbackIdx)

        // Acid pool footprint cache clears on mountStage & expiry, and gates groundUnder on footprint change.
        XCTAssertTrue(sceneSrc.contains("acidPoolFootprints.removeAll()"))
        XCTAssertTrue(sceneSrc.contains("acidPoolFootprints.removeValue(forKey: id)"))
        XCTAssertTrue(sceneSrc.contains("if needsPlace {"))
        XCTAssertTrue(sceneSrc.contains("groundUnder(cartridge: cart, x: p.pos.x, z: p.pos.z, radius: p.radius) + 0.06"))

        // BrushAlongView overlay uses identity removal so no timer lingers over Home.
        XCTAssertTrue(rootViewSrc.contains(".transition(.asymmetric(insertion: .opacity, removal: .identity))"))

        // Narrow station pill uses ViewThatFits with scaled-text step, Large Content Viewer, and full localized accessibilityLabel.
        XCTAssertTrue(brushViewSrc.contains("ViewThatFits(in: .horizontal)"))
        XCTAssertTrue(brushViewSrc.contains(".minimumScaleFactor(0.7)"))
        XCTAssertTrue(brushViewSrc.contains(".accessibilityShowsLargeContentViewer"))
        XCTAssertTrue(brushViewSrc.contains(".accessibilityLabel(L10n.t(stationLabel))"))
    }
}
