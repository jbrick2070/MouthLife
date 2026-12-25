// Draws MouthLife's icon (a lit tooth, its ring and a starry sky) for every edition.
// The icon files are generated: change this file and run it, from the repository root:
//
//   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
//     xcrun swiftc -O scripts/app-icon.swift -o /tmp/mouthlife-icon && /tmp/mouthlife-icon

import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let cs = CGColorSpace(name: CGColorSpace.sRGB)!
func rgb(_ h: Int, _ a: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: cs, components: [CGFloat((h >> 16) & 255) / 255, CGFloat((h >> 8) & 255) / 255, CGFloat(h & 255) / 255, a])!
}
func grad(_ c: [CGColor], _ l: [CGFloat]) -> CGGradient { CGGradient(colorsSpace: cs, colors: c as CFArray, locations: l)! }
func P(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
let both: CGGradientDrawingOptions = [.drawsBeforeStartLocation, .drawsAfterEndLocation]

func context(_ w: Int, _ h: Int, alpha: Bool) -> CGContext {
    let info = alpha ? CGImageAlphaInfo.premultipliedLast : CGImageAlphaInfo.noneSkipLast
    let g = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: info.rawValue)!
    g.interpolationQuality = .high
    return g
}

// MARK: - The artwork, drawn on a 1024 canvas with y down

/// The molar's outline.
func tooth() -> CGPath {
    let p = CGMutablePath()
    p.move(to: P(512, 300))
    func c(_ a: CGFloat, _ b: CGFloat, _ d: CGFloat, _ e: CGFloat, _ x: CGFloat, _ y: CGFloat) {
        p.addCurve(to: P(x, y), control1: P(a, b), control2: P(d, e))
    }
    c(472, 258, 428, 220, 362, 220)
    c(262, 220, 212, 308, 218, 418)
    c(224, 522, 278, 566, 292, 652)
    c(306, 742, 320, 822, 380, 822)
    c(440, 822, 430, 724, 460, 668)
    c(474, 640, 492, 628, 512, 628)
    c(532, 628, 550, 640, 564, 668)
    c(594, 724, 584, 822, 644, 822)
    c(704, 822, 718, 742, 732, 652)
    c(746, 566, 800, 522, 806, 418)
    c(812, 308, 762, 220, 662, 220)
    c(596, 220, 552, 258, 512, 300)
    p.closeSubpath()
    return p
}

func fill(_ g: CGContext, _ path: CGPath, _ gr: CGGradient, _ a: CGPoint, _ b: CGPoint) {
    g.saveGState(); g.addPath(path); g.clip(); g.drawLinearGradient(gr, start: a, end: b, options: both); g.restoreGState()
}
/// Shadow offsets are in device space (y up), so a negative height falls downward.
func shadowed(_ g: CGContext, _ path: CGPath, _ dy: CGFloat, _ blur: CGFloat, _ color: CGColor, _ base: CGColor) {
    g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: dy), blur: blur, color: color)
    g.addPath(path); g.setFillColor(base); g.fillPath(); g.restoreGState()
}

// MARK: The tooth, lit as a solid: its outline is inflated into a pillow, then shaded pixel by pixel

func toothMask(_ n: Int) -> [Float] {
    var buf = [UInt8](repeating: 0, count: n * n)
    buf.withUnsafeMutableBytes { raw in
        let g = CGContext(data: raw.baseAddress, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n,
                          space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
        g.translateBy(x: 0, y: CGFloat(n)); g.scaleBy(x: CGFloat(n) / 1024, y: -CGFloat(n) / 1024)
        g.addPath(tooth()); g.setFillColor(gray: 1, alpha: 1); g.fillPath()
    }
    return buf.map { Float($0) / 255 }
}

/// Solves ∇²u = −1 inside the outline, coarse to fine. 2·√u is then a rounded height over it.
func inflate() -> [Float] {
    var u: [Float] = []
    var prev = 0
    for (n, rounds) in [(256, 1500), (512, 1200), (1024, 900)] {
        let m = toothMask(n)
        var v = [Float](repeating: 0, count: n * n)
        if prev > 0 {
            for y in 0..<n { for x in 0..<n where m[y * n + x] > 0.5 { v[y * n + x] = u[(y / 2) * prev + x / 2] * 4 } }
        }
        for _ in 0..<rounds {
            for y in 1..<(n - 1) { for x in 1..<(n - 1) {
                let i = y * n + x
                if m[i] > 0.5 { v[i] += 1.92 * ((v[i - 1] + v[i + 1] + v[i - n] + v[i + n] + 1) / 4 - v[i]) }
            } }
        }
        u = v
        prev = n
    }
    return u.map { 2 * sqrt(max(0, $0)) }
}

/// The inflated height, with the two cusps raised and the roots parted.
func toothHeights() -> [Float] {
    var h = inflate()
    let n = 1024
    func bump(_ x: Float, _ y: Float, _ cx: Float, _ cy: Float, _ rx: Float, _ ry: Float) -> Float {
        exp(-(pow((x - cx) / rx, 2) + pow((y - cy) / ry, 2)))
    }
    for y in 0..<n { for x in 0..<n {
        let i = y * n + x, fx = Float(x), fy = Float(y)
        if h[i] <= 0 { continue }
        let w = min(1, h[i] / 60)
        let cusps = 34 * bump(fx, fy, 385, 372, 105, 112) + 28 * bump(fx, fy, 648, 362, 90, 96)
        let hollows = 7 * bump(fx, fy, 512, 405, 48, 95) - 12 * bump(fx, fy, 512, 585, 80, 55)
        h[i] = h[i] * 0.62 + w * (cusps + hollows)
    } }
    for _ in 0..<2 {   // soften the staircase so the light stays smooth
        var across = h
        for y in 2..<(n - 2) { for x in 2..<(n - 2) { var t: Float = 0; for k in -2...2 { t += h[y * n + x + k] }; across[y * n + x] = t / 5 } }
        var down = across
        for y in 2..<(n - 2) { for x in 2..<(n - 2) { var t: Float = 0; for k in -2...2 { t += across[(y + k) * n + x] }; down[y * n + x] = t / 5 } }
        h = down
    }
    return h
}

typealias Vec = SIMD3<Float>
func norm(_ v: Vec) -> Vec { v / sqrt((v * v).sum()) }
func col(_ h: Int) -> Vec { Vec(Float((h >> 16) & 255), Float((h >> 8) & 255), Float(h & 255)) / 255 }

/// Light from the upper left, a cool bounce from the ring to the lower right, and a wet shine.
func shadedTooth() -> CGImage {
    let n = 1024, mask = toothMask(n), heights = toothHeights()
    var px = [UInt8](repeating: 0, count: n * n * 4)
    let ramp: [(Float, Int)] = [(0, 0x16336E), (0.28, 0x4A73B8), (0.52, 0x9DBBE8), (0.72, 0xDAE8FC), (0.88, 0xF5F9FF), (1, 0xFCFEFF)]
    let key = norm(Vec(-0.52, -0.62, 0.58))
    let shine = norm(key + Vec(0, 0, 1))
    let secondShine = norm(norm(Vec(0.55, -0.60, 0.50)) + Vec(0, 0, 1))
    let bounce = norm(Vec(0.72, 0.62, 0.22))
    for y in 1..<(n - 1) { for x in 1..<(n - 1) {
        let i = y * n + x
        let a = mask[i]
        if a <= 0 { continue }
        let face = norm(Vec(-(heights[i + 1] - heights[i - 1]) / 2, -(heights[i + n] - heights[i - n]) / 2, 1))
        let d = max(0, ((face * key).sum() + 0.28) / 1.28)
        var k = 0
        while k < ramp.count - 2 && d > ramp[k + 1].0 { k += 1 }
        let t = min(1, max(0, (d - ramp[k].0) / (ramp[k + 1].0 - ramp[k].0)))
        var c = col(ramp[k].1) * (1 - t) + col(ramp[k + 1].1) * t
        let rim = powf(max(0, (face * bounce).sum()), 2.4) * 0.85
        c = c + (col(0x73E6FF) - c) * min(1, rim)
        let gloss = max(0, (face * shine).sum())
        let spec = 0.85 * powf(gloss, 70) + 0.225 * powf(gloss, 14) + 0.45 * powf(max(0, (face * secondShine).sum()), 120)
        c = c + (Vec(1, 1, 1) - c) * min(1, spec)
        let edge = powf(1 - face.z, 5) * 0.55
        c = c + (col(0xCFEFFF) - c) * min(1, edge)
        let o = i * 4
        px[o] = UInt8(min(1, max(0, c.x)) * a * 255)
        px[o + 1] = UInt8(min(1, max(0, c.y)) * a * 255)
        px[o + 2] = UInt8(min(1, max(0, c.z)) * a * 255)
        px[o + 3] = UInt8(a * 255)
    } }
    let data = CGDataProvider(data: Data(px) as CFData)!
    return CGImage(width: n, height: n, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: n * 4, space: cs,
                   bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: data,
                   decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
}

// MARK: The ring and the stars

/// The ring as a glossy tube. `front` draws only the near half, over the tooth.
func ringTube(_ g: CGContext, front: Bool) {
    let turn: CGFloat = -0.30
    func ellipse(_ lift: CGFloat) -> CGPath {
        let p = CGMutablePath()
        for i in 0..<320 {
            let a = 2 * CGFloat.pi * CGFloat(i) / 320
            let x = 404 * cos(a), y = 128 * sin(a)
            let q = P(512 + x * cos(turn) - y * sin(turn), 548 + x * sin(turn) + y * cos(turn) + lift)
            if i == 0 { p.move(to: q) } else { p.addLine(to: q) }
        }
        p.closeSubpath()
        return p
    }
    let band = ellipse(0).copy(strokingWithWidth: 36, lineCap: .round, lineJoin: .round, miterLimit: 4)
    g.saveGState()
    if front {
        var along = CGAffineTransform(translationX: 512, y: 548).rotated(by: turn)
        g.addPath(CGPath(rect: CGRect(x: -600, y: 0, width: 1200, height: 600), transform: &along)); g.clip()
    }
    fill(g, band, grad([rgb(0x7FF6FF), rgb(0x1FB4FF), rgb(0x2152E0)], [0, 0.5, 1]), P(110, 450), P(910, 680))
    g.addPath(band); g.clip()
    for (lift, width, color) in [(CGFloat(12), CGFloat(12), rgb(0x04215E, 0.6)), (CGFloat(-7), CGFloat(6), rgb(0xFFFFFF, 0.8))] {
        g.saveGState(); g.setShadow(offset: .zero, blur: width * 1.4, color: color)
        g.addPath(ellipse(lift)); g.setStrokeColor(color); g.setLineWidth(width); g.strokePath(); g.restoreGState()
    }
    g.restoreGState()
}

func starPoints(_ c: CGPoint, _ r: CGFloat, _ turn: CGFloat) -> [CGPoint] {
    (0..<10).map { i in
        let a = -CGFloat.pi / 2 + turn + CGFloat(i) * .pi / 5, d = i % 2 == 0 ? r : r * 0.43
        return P(c.x + d * cos(a), c.y + d * sin(a))
    }
}

/// A cut gold star: each ridge splits a lit face from a shaded one.
func cutStar(_ g: CGContext, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, _ turn: CGFloat) {
    let c = P(cx, cy), pts = starPoints(c, r, turn)
    let outline = CGMutablePath(); outline.addLines(between: pts); outline.closeSubpath()
    shadowed(g, outline, 0, r * 0.55, rgb(0xFFC933, 0.9), rgb(0xFFC21F))
    shadowed(g, outline, -r * 0.12, r * 0.2, rgb(0x00102F, 0.5), rgb(0xFFC21F))
    for i in 0..<10 {
        let a = pts[i], b = pts[(i + 1) % 10]
        let mid = atan2((a.y + b.y) / 2 - cy, (a.x + b.x) / 2 - cx)
        let lean = atan2(b.y - a.y, b.x - a.x) - .pi / 2
        let lit = max(0, min(1, 0.5 + 0.55 * cos(lean + 2.2) + 0.12 * cos(mid + 2.2)))
        func mix(_ dark: Int, _ light: Int) -> CGColor {
            func ch(_ k: Int) -> CGFloat { (CGFloat((dark >> k) & 255) * (1 - lit) + CGFloat((light >> k) & 255) * lit) / 255 }
            return CGColor(colorSpace: cs, components: [ch(16), ch(8), ch(0), 1])!
        }
        let facet = CGMutablePath(); facet.move(to: c); facet.addLine(to: a); facet.addLine(to: b); facet.closeSubpath()
        fill(g, facet, grad([mix(0xF08A00, 0xFFF4B0), mix(0xD96F00, 0xFFD433)], [0, 1]), c, P((a.x + b.x) / 2, (a.y + b.y) / 2))
        g.addPath(facet); g.setStrokeColor(mix(0xE27C00, 0xFFEE9A)); g.setLineWidth(1.2); g.strokePath()
    }
    g.addPath(outline); g.setStrokeColor(rgb(0xFFF6C4, 0.9)); g.setLineWidth(max(1.5, r * 0.025)); g.setLineJoin(.miter); g.strokePath()
}

// MARK: - The three layers

func backdrop(_ g: CGContext) {
    g.drawLinearGradient(grad([rgb(0x0C2650), rgb(0x061434), rgb(0x00040C)], [0, 0.5, 1]), start: P(512, 0), end: P(512, 1024), options: both)
    let lift = rgb(0x2A78C8, 0.46)
    g.drawRadialGradient(grad([lift, lift.copy(alpha: 0)!], [0, 1]), startCenter: P(512, 250), startRadius: 0, endCenter: P(512, 250), endRadius: 700, options: [])
}

func sky(_ g: CGContext, without left: Set<Int> = []) {
    let dots: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [
        (150, 205, 6, 0.9), (255, 105, 4, 0.7), (96, 420, 3.5, 0.6), (470, 90, 3, 0.6), (610, 150, 5, 0.8), (940, 560, 4, 0.7),
        (880, 760, 6, 0.85), (140, 840, 4, 0.6), (512, 925, 3.5, 0.5), (960, 330, 3, 0.55), (205, 300, 2.5, 0.5), (770, 890, 2.5, 0.45)]
    for (x, y, r, a) in dots {
        shadowed(g, CGPath(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r), transform: nil), 0, r * 3, rgb(0x9FE8FF, a), rgb(0xFFFFFF, a))
    }
    let stars: [(CGFloat, CGFloat, CGFloat, Int)] = [(190, 150, 24, 0xFFF2B8), (862, 850, 18, 0xCFF3FF), (112, 770, 14, 0xFFFFFF)]
    for (i, (x, y, r, color)) in stars.enumerated() where !left.contains(i) {
        let s = CGMutablePath(); s.addLines(between: starPoints(P(x, y), r, 0.1)); s.closeSubpath()
        shadowed(g, s, 0, r * 0.9, rgb(color), rgb(color))
    }
}

func subject(_ g: CGContext) {
    ringTube(g, front: false)
    shadowed(g, tooth(), -46, 84, rgb(0x000000, 0.75), rgb(0x2A4A86))
    shadowed(g, tooth(), -10, 20, rgb(0x000000, 0.4), rgb(0x2A4A86))
    g.saveGState(); g.translateBy(x: 0, y: 1024); g.scaleBy(x: 1, y: -1)
    g.draw(shadedTooth(), in: CGRect(x: 0, y: 0, width: 1024, height: 1024)); g.restoreGState()
    // the crisp highlight on the enamel
    g.saveGState(); g.addPath(tooth()); g.clip()
    g.translateBy(x: 318, y: 318); g.rotate(by: 0.62); g.scaleBy(x: 24.0 / 62.0, y: 1)
    g.drawRadialGradient(grad([rgb(0xFFFFFF), rgb(0xFFFFFF, 0.95), rgb(0xFFFFFF, 0)], [0, 0.55, 1]), startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 62, options: [])
    g.restoreGState()
    g.saveGState(); g.addPath(tooth()); g.clip()
    shadowed(g, ringNearShadow(), -24, 34, rgb(0x04163F, 0.65), rgb(0x1FB4FF))
    g.restoreGState()
    ringTube(g, front: true)
    cutStar(g, 794, 240, 122, 0.20)
}

/// The near half of the ring, as the shape that shades the tooth.
func ringNearShadow() -> CGPath {
    let p = CGMutablePath()
    let turn: CGFloat = -0.30
    for i in 0...160 {
        let a = CGFloat.pi * CGFloat(i) / 160
        let x = 404 * cos(a), y = 128 * sin(a)
        let q = P(512 + x * cos(turn) - y * sin(turn), 548 + x * sin(turn) + y * cos(turn))
        if i == 0 { p.move(to: q) } else { p.addLine(to: q) }
    }
    return p.copy(strokingWithWidth: 36, lineCap: .round, lineJoin: .round, miterLimit: 4)
}

func layer(alpha: Bool, _ draw: (CGContext) -> Void) -> CGImage {
    let g = context(1024, 1024, alpha: alpha)
    g.translateBy(x: 0, y: 1024); g.scaleBy(x: 1, y: -1)
    draw(g)
    return g.makeImage()!
}

// MARK: - Every edition's files (composed with y up, so pictures stay the right way round)

let backdropLayer = layer(alpha: false, backdrop)
let skyLayer = layer(alpha: true) { sky($0) }
let subjectLayer = layer(alpha: true, subject)
let full = CGRect(x: 0, y: 0, width: 1024, height: 1024)

func centred(_ side: CGFloat, in w: CGFloat = 1024, _ h: CGFloat = 1024) -> CGRect {
    CGRect(x: (w - side) / 2, y: (h - side) / 2, width: side, height: side)
}

/// The whole picture to the edges; `scale` pulls the tooth and stars in, for round masks.
func art(_ scale: CGFloat = 1) -> CGImage {
    let g = context(1024, 1024, alpha: false)
    g.draw(backdropLayer, in: full)
    g.draw(skyLayer, in: centred(1024 * scale))
    g.draw(subjectLayer, in: centred(1024 * scale))
    return g.makeImage()!
}

/// The picture cut to a shape with clear surroundings (Mac, and Android's older launchers).
func cut(_ picture: CGImage, to shape: CGPath, in rect: CGRect, shadow: Bool) -> CGImage {
    let g = context(1024, 1024, alpha: true)
    if shadow {
        g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -12), blur: 24, color: rgb(0x000000, 0.35))
        g.addPath(shape); g.setFillColor(rgb(0x061434)); g.fillPath(); g.restoreGState()
    }
    g.addPath(shape); g.clip()
    g.draw(picture, in: rect)
    return g.makeImage()!
}

/// Halves until close, then one last step: a single long reduction would shimmer.
func resized(_ image: CGImage, _ n: Int, alpha: Bool) -> CGImage {
    var current = image
    while current.width / 2 >= n {
        let half = context(current.width / 2, current.height / 2, alpha: alpha)
        half.draw(current, in: CGRect(x: 0, y: 0, width: half.width, height: half.height))
        current = half.makeImage()!
    }
    let g = context(n, n, alpha: alpha)
    g.draw(current, in: CGRect(x: 0, y: 0, width: n, height: n))
    return g.makeImage()!
}

func png(_ image: CGImage) -> Data {
    let data = NSMutableData()
    let d = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(d, image, nil)
    precondition(CGImageDestinationFinalize(d))
    return data as Data
}

func write(_ data: Data, _ path: String) {
    try! data.write(to: URL(fileURLWithPath: path))
    print(path)
}

precondition(FileManager.default.fileExists(atPath: "native-apple/MouthLifeApp"), "run from the repository root")

// iPhone and iPad (opaque, the system rounds it), and the watch (a circle, so a little further in)
let phone = art()
write(png(phone), "native-apple/MouthLifeApp/Assets.xcassets/AppIcon.appiconset/AppIcon.png")
write(png(art(0.92)), "native-apple/MouthLifeWatch/Assets.xcassets/AppIcon.appiconset/AppIcon.png")

// Mac: the rounded square on Apple's grid, with its own shadow
let macRect = centred(824)
let mac = cut(phone, to: CGPath(roundedRect: macRect, cornerWidth: 185, cornerHeight: 185, transform: nil), in: macRect, shadow: true)
for n in [16, 32, 64, 128, 256, 512, 1024] {
    write(png(resized(mac, n, alpha: true)), "native-apple/MouthLifeApp/Assets.xcassets/AppIcon.appiconset/AppIcon-mac-\(n).png")
}

// Web: the two manifest sizes also serve as "maskable", so everything sits inside the safe circle
let safe = art(0.80)
for n in [192, 512] { write(png(resized(safe, n, alpha: false)), "public/icon-\(n).png") }
write(png(resized(phone, 180, alpha: false)), "public/apple-touch-icon.png")
let favicon = png(resized(phone, 192, alpha: false)).base64EncodedString()
write(Data("""
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <clipPath id="c"><rect width="256" height="256" rx="56"/></clipPath>
  <image width="256" height="256" clip-path="url(#c)" href="data:image/png;base64,\(favicon)"/>
</svg>

""".utf8), "public/icon.svg")

// The picture shown when the web game's link is shared
let card = context(1200, 630, alpha: false)
card.draw(backdropLayer, in: centred(1200, in: 1200, 630))
card.draw(skyLayer, in: centred(700, in: 1200, 630).offsetBy(dx: -430, dy: 0))
// (without the two stars that would show through the tooth's right root and behind the gold star)
card.draw(layer(alpha: true) { sky($0, without: [0, 2]) }, in: centred(700, in: 1200, 630).offsetBy(dx: 430, dy: 0))
card.draw(skyLayer, in: centred(700, in: 1200, 630))
card.draw(subjectLayer, in: centred(700, in: 1200, 630))
write(png(card.makeImage()!), "public/og-card.png")

// Google Play's listing
write(png(resized(art(0.94), 512, alpha: false)), "store/google-play/icon-512.png")

// Android: adaptive layers (108 dp, of which a launcher shows about 72), then the older square and round
let foreground = context(1024, 1024, alpha: true)
foreground.draw(subjectLayer, in: centred(1024 * 0.62))
let behind = context(1024, 1024, alpha: false)
behind.draw(backdropLayer, in: full)
behind.draw(skyLayer, in: centred(1024 * 0.667))
let squareRect = centred(940)
let square = cut(phone, to: CGPath(roundedRect: squareRect, cornerWidth: 170, cornerHeight: 170, transform: nil), in: squareRect, shadow: false)
let round = cut(art(0.86), to: CGPath(ellipseIn: squareRect, transform: nil), in: squareRect, shadow: false)
for (density, factor) in [("mdpi", 1.0), ("hdpi", 1.5), ("xhdpi", 2.0), ("xxhdpi", 3.0), ("xxxhdpi", 4.0)] {
    let folder = "android/app/src/main/res/mipmap-\(density)"
    write(png(resized(foreground.makeImage()!, Int(108 * factor), alpha: true)), "\(folder)/ic_launcher_foreground.png")
    write(png(resized(behind.makeImage()!, Int(108 * factor), alpha: false)), "\(folder)/ic_launcher_backdrop.png")
    write(png(resized(square, Int(48 * factor), alpha: true)), "\(folder)/ic_launcher.png")
    write(png(resized(round, Int(48 * factor), alpha: true)), "\(folder)/ic_launcher_round.png")
}
