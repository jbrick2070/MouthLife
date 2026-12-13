import Foundation

#if os(iOS) && canImport(CoreMotion)
import CoreMotion
import UIKit
#endif

public struct RawMotionSample: Sendable {
    public var available: Bool
    public var screenGravityX: Float
    public var screenGravityY: Float
    public var rotationRateMag: Float
    public var screenUserAccelX: Float
    public var screenUserAccelY: Float

    public static let unavailable = RawMotionSample(
        available: false,
        screenGravityX: 0,
        screenGravityY: -0.7,
        rotationRateMag: 0,
        screenUserAccelX: 0,
        screenUserAccelY: 0
    )
}

/// Only the main actor starts or stops the optional device motion service. SceneKit can
/// poll for a sample even while the user is still on the intro or permission is unavailable.
public final class MotionTiltMonitor: @unchecked Sendable {
    public static let shared = MotionTiltMonitor()

    #if os(iOS) && canImport(CoreMotion)
    private let lock = NSLock()
    private var runningManager: CMMotionManager?
    private var cachedOrientationRaw: Int = UIInterfaceOrientation.portrait.rawValue
    private var orientationObserver: NSObjectProtocol?
    #endif

    public init() {
        #if os(iOS) && canImport(CoreMotion)
        orientationObserver = NotificationCenter.default.addObserver(
            forName: UIDevice.orientationDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.screenGeometryChanged() }
        }
        #endif
    }

    deinit {
        #if os(iOS) && canImport(CoreMotion)
        if let orientationObserver { NotificationCenter.default.removeObserver(orientationObserver) }
        #endif
    }

    @MainActor public func setActive(_ active: Bool) {
        #if os(iOS) && canImport(CoreMotion)
        // Never ask Core Motion about authorization or hardware on the startup path.
        guard active, Self.motionAccessAvailable else {
            let previous = lock.withLock {
                defer { runningManager = nil }
                return runningManager
            }
            previous?.stopDeviceMotionUpdates()
            return
        }
        screenGeometryChanged()
        guard lock.withLock({ runningManager == nil }) else { return }
        let manager = CMMotionManager()
        guard manager.isDeviceMotionAvailable else { return }
        manager.deviceMotionUpdateInterval = 1.0 / 120.0
        manager.startDeviceMotionUpdates(using: .xArbitraryZVertical)
        lock.withLock { runningManager = manager }
        #endif
    }

    #if os(iOS) && canImport(CoreMotion)
    private static var motionAccessAvailable: Bool {
        // A missing purpose string can cause iOS to terminate the process during sensor access.
        guard let reason = Bundle.main.object(forInfoDictionaryKey: "NSMotionUsageDescription") as? String,
              !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        #if compiler(>=6.4.2)
        if #available(iOS 27.2, *) {
            switch CMMotionManager.authorizationStatus {
            case .authorized, .notDetermined: return true
            case .denied, .restricted: return false
            @unknown default: return false
            }
        }
        #endif
        return true
    }
    #endif

    public func latestSample() -> RawMotionSample {
        #if os(iOS) && canImport(CoreMotion)
        let (manager, orientRaw) = lock.withLock { (runningManager, cachedOrientationRaw) }
        guard let dm = manager?.deviceMotion else { return .unavailable }

        let gx = Float(dm.gravity.x)
        let gy = Float(dm.gravity.y)
        let ax = Float(dm.userAcceleration.x)
        let ay = Float(dm.userAcceleration.y)
        let rx = Float(dm.rotationRate.x)
        let ry = Float(dm.rotationRate.y)
        let rz = Float(dm.rotationRate.z)
        let rotMag = sqrt(rx * rx + ry * ry + rz * rz)

        let sgx: Float
        let sgy: Float
        let sax: Float
        let say: Float

        switch UIInterfaceOrientation(rawValue: orientRaw) ?? .portrait {
        case .landscapeRight:
            sgx = -gy
            sgy = gx
            sax = -ay
            say = ax
        case .landscapeLeft:
            sgx = gy
            sgy = -gx
            sax = ay
            say = -ax
        case .portraitUpsideDown:
            sgx = -gx
            sgy = -gy
            sax = -ax
            say = -ay
        default:
            sgx = gx
            sgy = gy
            sax = ax
            say = ay
        }

        return RawMotionSample(
            available: true,
            screenGravityX: sgx,
            screenGravityY: sgy,
            rotationRateMag: rotMag,
            screenUserAccelX: sax,
            screenUserAccelY: say
        )
        #else
        return .unavailable
        #endif
    }

    /// A folded display can change orientation without a UIDevice notification.
    @MainActor public func screenGeometryChanged() {
        #if os(iOS) && canImport(CoreMotion)
        let windows = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .filter { $0.session.role == .windowApplication }
        let scene = windows.first { $0.activationState == .foregroundActive } ?? windows.first
        if let orient = scene?.interfaceOrientation {
            lock.withLock { cachedOrientationRaw = orient.rawValue }
        }
        #endif
    }
}
