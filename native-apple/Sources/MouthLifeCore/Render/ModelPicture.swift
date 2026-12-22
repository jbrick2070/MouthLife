#if canImport(ImageIO)
import CoreGraphics
import Foundation
import ImageIO

/// The one picture a city's models share (a WebP beside its `.mlk`).
///
/// Its alpha is not see-through: it is the window light (above one half, a window or a sign that can
/// shine). So the colours must reach the renderer exactly as stored, never multiplied by the alpha.
/// Web twin: `loadRideKit` in src/quest/finale/rideKit.ts (`premultiplyAlpha: 'none'`).
public struct ModelPicture: Equatable, Sendable {
    public let width: Int
    public let height: Int
    /// Red, green, blue, alpha per pixel, top row first; sRGB colours, not multiplied by alpha.
    public let rgba: [UInt8]
}

public enum ModelPictureError: Error, Equatable {
    case unreadable
    /// The system decoded the file into a layout this reader does not take apart (named for the log).
    case unsupportedLayout(String)
}

public enum ModelPictureFile {
    public static func load(_ url: URL) throws -> ModelPicture {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCache: false] as CFDictionary)
        else { throw ModelPictureError.unreadable }
        return try straightRGBA(image)
    }

    /// Reads the decoder's own bytes. Drawing the image into a bitmap context would be simpler, but a
    /// context multiplies the colours by the alpha, which would black out every wall that is not a window.
    static func straightRGBA(_ image: CGImage) throws -> ModelPicture {
        let w = image.width, h = image.height
        let layout = "\(image.bitsPerComponent)/\(image.bitsPerPixel) alpha \(image.alphaInfo.rawValue) order \(image.byteOrderInfo.rawValue)"
        guard image.bitsPerComponent == 8, image.bitsPerPixel == 32 || image.bitsPerPixel == 24,
              image.byteOrderInfo == .orderDefault || image.byteOrderInfo == .order32Big,
              let cfData = image.dataProvider?.data
        else { throw ModelPictureError.unsupportedLayout(layout) }

        let bytesPerPixel = image.bitsPerPixel / 8
        // Which byte of a pixel holds red, and which holds alpha (nil: the picture has none).
        let red: Int, alpha: Int?
        switch image.alphaInfo {
        case .last: (red, alpha) = (0, 3)
        case .first: (red, alpha) = (1, 0)
        case .noneSkipLast: (red, alpha) = (0, nil)
        case .noneSkipFirst: (red, alpha) = (1, nil)
        case .none where bytesPerPixel == 3: (red, alpha) = (0, nil)
        default: throw ModelPictureError.unsupportedLayout(layout)
        }

        let source = cfData as Data
        let rowBytes = image.bytesPerRow
        guard source.count >= rowBytes * (h - 1) + w * bytesPerPixel else { throw ModelPictureError.unreadable }
        // The usual layout (red first, alpha last, no padding at the end of a row) is already what the
        // renderer wants: one copy, in place of sixteen million checked byte reads for a city's picture.
        if bytesPerPixel == 4, red == 0, alpha == 3, rowBytes == w * 4 {
            return ModelPicture(width: w, height: h, rgba: [UInt8](source.prefix(w * h * 4)))
        }
        var out = [UInt8](repeating: 255, count: w * h * 4)
        // Typed, so every Swift version picks the same overload (GitHub's older Xcode found two).
        source.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
            for y in 0..<h {
                var from = y * rowBytes
                var to = y * w * 4
                for _ in 0..<w {
                    out[to] = raw[from + red]
                    out[to + 1] = raw[from + red + 1]
                    out[to + 2] = raw[from + red + 2]
                    if let alpha { out[to + 3] = raw[from + alpha] }
                    from += bytesPerPixel
                    to += 4
                }
            }
        }
        return ModelPicture(width: w, height: h, rgba: out)
    }
}
#endif
