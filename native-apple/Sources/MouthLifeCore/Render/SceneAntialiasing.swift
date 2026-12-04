/// How much the 3D view smooths edges at each picture quality, shared by the iPhone's and the
/// Mac's views (`MouthLife3DViewport`, which maps it to `SCNAntialiasingMode`; Core stays free of
/// SceneKit). Low halves the samples: the Mac kept 4x on Low until C-9.
public enum SceneAntialiasing: Sendable, Equatable {
    case multisampling2X
    case multisampling4X

    public static func antialiasing(for quality: QualityTier) -> SceneAntialiasing {
        switch quality {
        case .ultra, .medium: .multisampling4X
        case .low: .multisampling2X
        }
    }
}
