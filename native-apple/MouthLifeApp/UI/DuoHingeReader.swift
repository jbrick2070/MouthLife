import MouthLifeCore
import SwiftUI

#if os(iOS)
/// The hinge as the app keeps it: `DeviceHinge` turned into `DuoHingeMouth`'s plain values.
struct DuoHingeReading: Equatable {
    var status: DuoHingeMouth.Status?
    var angleDegrees: Double
}

/// Reads the iPhone Duo's hinge (iOS 27.1). Nothing on any other device, or with an older Xcode
/// (GitHub's Mac runner), so the rest of the app still builds and runs there.
struct DuoHingeReader: ViewModifier {
    @Binding var reading: DuoHingeReading?

    func body(content: Content) -> some View {
        #if compiler(>=6.4)
        if #available(iOS 27.1, *) {
            content.onHingeChange { _, context in
                reading = context.hinge.map { hinge in
                    let status: DuoHingeMouth.Status?
                    if hinge.status == .partiallyOpen {
                        status = .partiallyOpen
                    } else if hinge.status == .fullyOpen {
                        status = .fullyOpen
                    } else if hinge.status == .closed {
                        status = .closed
                    } else {
                        status = nil
                    }
                    return DuoHingeReading(status: status, angleDegrees: hinge.angle.degrees)
                }
            }
        } else {
            content
        }
        #else
        content
        #endif
    }
}
#endif
