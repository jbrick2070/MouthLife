import Foundation
import XCTest
import MouthLifeCore

final class LaunchMotionTests: XCTestCase {
    func testIntroNeverUsesSensorsIncludingOnReturningLaunch() {
        for active in [false, true] {
            for reduced in [false, true] {
                XCTAssertFalse(AppMode.cosmicIntro.usesDeviceTilt(sceneActive: active, reducedMotion: reduced))
            }
        }
    }

    func testOnlyForegroundHomeAndBrushUseTiltWithMotionEnabled() {
        for mode in AppMode.allCases {
            XCTAssertEqual(mode.usesDeviceTilt(sceneActive: true, reducedMotion: false), mode == .hub || mode == .brushAlong)
            XCTAssertFalse(mode.usesDeviceTilt(sceneActive: false, reducedMotion: false))
            XCTAssertFalse(mode.usesDeviceTilt(sceneActive: true, reducedMotion: true))
        }
    }

    func testPhoneBundleDeclaresMotionPurpose() throws {
        let url = ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Info.plist")
        let plist = try XCTUnwrap(PropertyListSerialization.propertyList(from: Data(contentsOf: url), format: nil) as? [String: Any])
        let description = try XCTUnwrap(plist["NSMotionUsageDescription"] as? String)
        XCTAssertFalse(description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }
}
