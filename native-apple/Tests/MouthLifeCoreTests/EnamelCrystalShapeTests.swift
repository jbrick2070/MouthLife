import XCTest
import simd
@testable import MouthLifeCore

final class EnamelCrystalShapeTests: XCTestCase {
    /// The opening's camera frames a box 5.4 units square round the crystal.
    func testTheCrystalFitsTheOpeningsCameraBox() {
        let (mesh, seats) = EnamelCrystalShape.crystal()
        XCTAssertEqual(seats.count, 6)
        XCTAssertEqual(mesh.normals.count, mesh.positions.count)
        XCTAssertEqual(mesh.colors.count, mesh.vertexCount * 4)
        for axis in 0..<2 {
            let values = stride(from: axis, to: mesh.positions.count, by: 3).map { mesh.positions[$0] }
            XCTAssertGreaterThan(values.min()!, -2.75)
            XCTAssertLessThan(values.max()!, 2.75)
        }
    }

    /// Wider rings are cut by the sides of an upright phone, which shows about 8.2 units across.
    func testTheAtomsStayInsideAnUprightPhone() {
        XCTAssertEqual(EnamelCrystalShape.atoms.count, 24)
        XCTAssertEqual(EnamelCrystalShape.atoms.filter { $0.element == .fluoride }.count, 6)
        for radii in [EnamelCrystalShape.ringRadii, EnamelCrystalShape.fluorideRingRadii] {
            for (ring, radius) in radii.enumerated() {
                for step in 0..<64 {
                    let p = EnamelCrystalShape.orbitPoint(ring: ring, angle: Double(step) / 64 * 2 * .pi, radius: radius)
                    XCTAssertLessThan(abs(p.x) + EnamelCrystalShape.atomRadius, 4.1)
                    XCTAssertEqual(simd_length(p), radius, accuracy: 1e-9)
                }
            }
        }
    }

    /// The highlight is added over the colour, so it stays well under white.
    func testTheGemsHighlightStaysDim() {
        let pixels = EnamelCrystalShape.matcapPixels()
        let brightest = stride(from: 3, to: pixels.count, by: 4).map { pixels[$0] }.max()!
        XCTAssertLessThanOrEqual(Double(brightest), EnamelCrystalShape.highlight * 255 + 1)
        XCTAssertGreaterThan(brightest, 40)
        XCTAssertEqual(EnamelCrystalShape.cutDiamond(radius: 1).vertexCount, 144)
    }
}
