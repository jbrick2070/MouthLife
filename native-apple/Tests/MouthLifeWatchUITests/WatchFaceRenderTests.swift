import MouthLifeCore
@testable import MouthLifeWatchUI
import SwiftUI
import XCTest

/// Renders the Apple Watch faces on a Mac (there is no watch simulator on the build machine), so
/// each face can be looked at. Pictures go to $WATCH_RENDER_DIR when it is set; otherwise the
/// faces are only drawn, which still catches layouts that fail to build or lay out.
@MainActor
final class WatchFaceRenderTests: XCTestCase {
    /// 40 mm, 41 mm and 49 mm watches, in points.
    static let sizes: [(String, CGSize)] = [
        ("40mm", CGSize(width: 162, height: 197)), ("41mm", CGSize(width: 176, height: 215)), ("49mm", CGSize(width: 205, height: 251)),
    ]

    /// The ritual `t` seconds in; floss and rinse are started as soon as their Start card is up,
    /// unless `tapStart` is false (then it stops on the first card).
    func ritual(at t: Double, includeRinse: Bool = false, nextTaps: Int = 0, tapStart: Bool = true) -> WatchRitual {
        var r = WatchRitual(sessionId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!, startedAt: Date(timeIntervalSince1970: 0), includeRinse: includeRinse)
        for _ in 0..<nextTaps { _ = r.next(now: Date(timeIntervalSince1970: 0)) }
        var left = t
        while left > 0 {
            if r.awaitingStart {
                guard tapStart else { break }
                _ = r.start()
            }
            let step = min(0.25, left)
            _ = r.advance(by: step, now: Date(timeIntervalSince1970: 0))
            left -= step
        }
        return r
    }

    func render<V: View>(_ name: String, size: CGSize, _ view: V) throws {
        let framed = view
            .frame(width: size.width, height: size.height)
            .background(WatchLook.background)
            .environment(\.colorScheme, .dark)
        let renderer = ImageRenderer(content: framed)
        renderer.scale = 2
        guard let image = renderer.cgImage else {
            XCTFail("could not render \(name)")
            return
        }
        XCTAssertEqual(image.width, Int(size.width * 2))
        guard let dir = ProcessInfo.processInfo.environment["WATCH_RENDER_DIR"] else { return }
        let url = URL(fileURLWithPath: dir).appendingPathComponent("\(name).png")
        guard let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { return }
        CGImageDestinationAddImage(dest, image, nil)
        CGImageDestinationFinalize(dest)
    }

    func testEveryFaceRendersAtBothSizes() throws {
        for (label, size) in Self.sizes {
            try render("ready-\(label)", size: size, WatchReadyFace(state: WatchFaceState(), onStart: {}, onResume: {}))
            try render("ready-rinse-resume-\(label)", size: size, WatchReadyFace(state: WatchFaceState(includeRinse: true, canResume: true), onStart: {}, onResume: {}))
            // close on the quarter with the brush on each surface (no 3-2-1 before a surface change),
            // then pulled back for the next quarter with the 3-2-1 and a "here next" outline
            for (t, tag) in [(4.0, "outside"), (8.5, "outside-molar"), (16.0, "chewing"), (27.5, "countdown"), (44.0, "q2-chewing"), (54.0, "q2-inside")] {
                try render("brush-\(tag)-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: t)), onMore: {}))
            }
            try render("brush-dimmed-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 64), dimmed: true), onMore: {}))
            try render("brush-chewing-dimmed-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 104), dimmed: true), onMore: {}))
            try render("brush-outside-q3-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 61.5)), onMore: {}))
            try render("floss-dimmed-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 128), dimmed: true), onMore: {}))
            try render("controls-brushing-\(label)", size: size, WatchControlsFace(state: WatchFaceState(ritual: ritual(at: 40)), armed: nil, onPause: {}, onNext: {}, onSkip: {}, onEnd: {}, onClose: {}, scrollable: false))
            try render("floss-top-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 128)), onMore: {}))
            try render("floss-bottom-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 150)), onMore: {}))
            try render("rinse-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 175, includeRinse: true)), onMore: {}))
            try render("rinse-between-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 190, includeRinse: true)), onMore: {}))
            try render("rinse-dimmed-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 190, includeRinse: true), dimmed: true), onMore: {}))
            // each stage names itself as it starts
            try render("brush-start-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 0.5)), onMore: {}))
            try render("floss-start-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 121)), onMore: {}))
            try render("floss-start-dimmed-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 121), dimmed: true), onMore: {}))
            try render("rinse-start-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 166, includeRinse: true)), onMore: {}))
            // the Start cards before floss and rinse, bright and dimmed, and their "…" controls
            let flossCard = ritual(at: 125, tapStart: false)
            XCTAssertTrue(flossCard.awaitingStart)
            try render("floss-card-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: flossCard), onMore: {}))
            try render("floss-card-dimmed-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: flossCard, dimmed: true), onMore: {}))
            try render("controls-card-\(label)", size: size, WatchControlsFace(state: WatchFaceState(ritual: flossCard), armed: nil, onPause: {}, onNext: {}, onSkip: {}, onEnd: {}, onClose: {}, scrollable: false))
            var rinseCard = ritual(at: 120, includeRinse: true, tapStart: false)
            _ = rinseCard.skip(now: Date(timeIntervalSince1970: 0))
            XCTAssertTrue(rinseCard.awaitingStart)
            try render("rinse-card-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: rinseCard), onMore: {}))
            var paused = ritual(at: 40)
            _ = paused.setPaused(true)
            try render("brush-paused-\(label)", size: size, WatchActiveFace(state: WatchFaceState(ritual: paused), onMore: {}))
            try render("controls-\(label)", size: size, WatchControlsFace(state: WatchFaceState(ritual: ritual(at: 128)), armed: "next", onPause: {}, onNext: {}, onSkip: {}, onEnd: {}, onClose: {}, scrollable: false))
            var done = ritual(at: 0)
            _ = done.end(now: Date(timeIntervalSince1970: 0))
            try render("done-goodtry-\(label)", size: size, WatchDoneFace(state: WatchFaceState(ritual: done, syncPending: true), onClose: {}))
            let full = ritual(at: 170)
            try render("done-full-\(label)", size: size, WatchDoneFace(state: WatchFaceState(ritual: full, ack: WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true)), onClose: {}))
        }
        // every language at the smallest size (the longest words: German, French, Japanese)
        for lang in CoachLanguage.allCases {
            let size = Self.sizes[0].1
            try render("rinse-between-\(lang.rawValue)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 190, includeRinse: true), language: lang), onMore: {}))
            var paused = ritual(at: 40)
            _ = paused.setPaused(true)
            try render("paused-\(lang.rawValue)", size: size, WatchActiveFace(state: WatchFaceState(ritual: paused, language: lang), onMore: {}))
            try render("brush-\(lang.rawValue)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 24), language: lang), onMore: {}))
            try render("floss-\(lang.rawValue)", size: size, WatchActiveFace(state: WatchFaceState(ritual: ritual(at: 128), language: lang), onMore: {}))
            var early = ritual(at: 0)
            _ = early.end(now: Date(timeIntervalSince1970: 0))
            try render("done-\(lang.rawValue)", size: size, WatchDoneFace(state: WatchFaceState(ritual: early, language: lang, syncPending: true), onClose: {}))
        }
    }

    /// The brush reaches every tooth, the back molar included, in every 10 s surface of the brush.
    func testTheBrushSweepsEveryToothInEverySurface() {
        for surface in 0..<12 {
            var seen = Set<Int>()
            for tenth in 0..<100 {
                let r = ritual(at: Double(surface) * 10 + Double(tenth) / 10 + 0.05)
                seen.insert(MouthPacer.tooth(atSurfaceSecond: r.phase.phaseElapsedSec))
            }
            XCTAssertEqual(seen, Set(0...6), "surface \(surface)")
        }
    }

    /// Floss goes gap by gap from the back right to the back left, as on the phone.
    func testFlossGapsRunFromBackRightToBackLeft() {
        XCTAssertEqual(MouthMap.contactIndex(gap: 5, right: true), 0)
        XCTAssertEqual(MouthMap.contactIndex(gap: 0, right: true), 5)
        XCTAssertEqual(MouthMap.contactIndex(gap: -1, right: true), 6)
        XCTAssertEqual(MouthMap.contactIndex(gap: 0, right: false), 7)
        XCTAssertEqual(MouthMap.contactIndex(gap: 5, right: false), 12)
    }

    /// A quarter already brushed is plain ivory: warm, light, and under the lit gold.
    func testBrushedQuartersTurnIvory() throws {
        let size = CGSize(width: 440, height: 352)
        let mouth = MouthMap(mode: .brushing(quadrant: .lowerRight, surface: .outerCheek, doneMask: 0b0111, next: nil))
            .frame(width: size.width, height: size.height)
            .background(WatchLook.background)
        let renderer = ImageRenderer(content: mouth)
        renderer.scale = 1
        let image = try XCTUnwrap(renderer.cgImage)
        var bytes = [UInt8](repeating: 0, count: image.width * image.height * 4)
        let context = try XCTUnwrap(CGContext(data: &bytes, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4,
                                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        let u = min(size.width, size.height * 1.15)
        for q in [BrushQuadrant.upperRight, .upperLeft, .lowerLeft] {
            for tooth in MouthMap.teeth(q, in: size, unit: u) {
                let p = tooth.at(0, tooth.depth * 0.7)
                let i = (Int(p.y) * image.width + Int(p.x)) * 4
                let (r, g, b) = (Int(bytes[i]), Int(bytes[i + 1]), Int(bytes[i + 2]))
                XCTAssertTrue(r > 195 && r < 235 && g > 175 && b > 150 && r > b, "\(q) tooth \(tooth.index): \(r) \(g) \(b)")
            }
        }
    }

    /// The camera passes the mouth's frame only as far as the outside brush reaches (only plain
    /// background lies out there); pulled back it shows the whole frame, a little drawn in.
    func testTheCameraPassesTheMouthOnlyByTheBrushsReach() {
        for (_, face) in Self.sizes {
            let size = CGSize(width: face.width, height: face.height * 0.54)
            for q in BrushQuadrant.allCases {
                XCTAssertEqual(MouthMap.camera(.whole, zoom: 0, size: size), .identity)
                let far = MouthMap.camera(.quarter(q), zoom: 0, size: size)
                XCTAssertGreaterThan(far.a, 0.88, "\(q) \(size): the mouth stays big")
                // (pulled back, the view's edge may lie a little outside the frame)
                let away = CGRect(origin: .zero, size: size).applying(far.inverted())
                XCTAssertTrue(away.insetBy(dx: -0.5, dy: -0.5).contains(CGRect(origin: .zero, size: size)), "\(q): the whole mouth")
                let room = CGRect(origin: .zero, size: size).union(MouthMap.brushReach(q, in: size)).union(away).insetBy(dx: -0.5, dy: -0.5)
                for zoom in [0.25, 0.5, 1.0] {
                    let t = MouthMap.camera(.quarter(q), zoom: zoom, size: size)
                    // the view's corners, taken back into the mouth's own drawing
                    let back = t.inverted()
                    for corner in [CGPoint.zero, CGPoint(x: size.width, y: size.height)] {
                        let p = corner.applying(back)
                        XCTAssertTrue(room.contains(p), "\(q) \(zoom) \(p)")
                    }
                }
            }
        }
    }

    /// Every part of the brush, with its rim, is inside `frame` once `transform` has placed it.
    private func assertWholeBrush(_ q: BrushQuadrant, _ surface: BrushSurface, size: CGSize, _ transform: CGAffineTransform, brush: Double = 1, file: StaticString = #filePath, line: UInt = #line) {
        let u = min(size.width, size.height * 1.15)
        let teeth = MouthMap.teeth(q, in: size, unit: u)
        var worst = 0.0
        for step in 0...60 {
            let b = BrushShape(teeth: teeth, surface: surface, position: Double(step) / 10, unit: u, size: brush)
            var ink = b.corners.map { ($0, b.rim / 2) }
            ink += b.bristles.flatMap { [$0.from, $0.to] }.map { ($0, (b.bristleW + b.rim) / 2) }
            ink.append((b.handleEnd, (b.gripW + b.rim) / 2))
            for (point, radius) in ink {
                let p = point.applying(transform), r = radius * transform.a
                worst = max(worst, r - p.x, p.x + r - size.width, r - p.y, p.y + r - size.height)
            }
        }
        XCTAssertLessThan(worst, 0.5, "\(q) \(surface) \(size): \(worst) pt of brush is cut off", file: file, line: line)
    }

    /// Close up, the whole toothbrush is in view on every watch, on every surface.
    func testTheWholeBrushIsInViewCloseUp() {
        for (_, face) in Self.sizes {
            let size = CGSize(width: face.width, height: face.height * 0.54)
            for q in BrushQuadrant.allCases {
                for surface in [BrushSurface.outerCheek, .chewingGrooves, .innerTongue] {
                    assertWholeBrush(q, surface, size: size, MouthMap.camera(.quarter(q), zoom: 1, size: size))
                }
            }
        }
    }

    /// The wide screens' overview draws the mouth in far enough to keep the whole brush on the card.
    func testTheOverviewKeepsTheWholeBrush() {
        for size in [CGSize(width: 440, height: 352), CGSize(width: 400, height: 640), CGSize(width: 600, height: 300)] {
            let fit = MouthMap.overviewFit(size)
            XCTAssertGreaterThan(fit.a, 0.8, "the mouth stays big")
            for q in BrushQuadrant.allCases { assertWholeBrush(q, .outerCheek, size: size, fit) }
        }
    }

    /// Paused, and around each new quarter, the camera is pulled back and the outside brush is still
    /// there, smaller, and whole at every tooth.
    func testTheOutsideBrushStaysPulledBack() throws {
        let close = MouthMap.Focus.quarter(.upperRight)
        XCTAssertEqual(MouthPacer.brushSize(.outerCheek, focus: close, zoom: 1), 1)
        XCTAssertEqual(MouthPacer.brushSize(.innerTongue, focus: close, zoom: 0), 1)
        XCTAssertEqual(MouthPacer.brushSize(.outerCheek, focus: .whole, zoom: 0), 1)
        for (label, face) in Self.sizes {
            let size = CGSize(width: face.width, height: face.height * 0.54)
            // the whole brush, pulled back and on the way in
            for q in BrushQuadrant.allCases {
                for zoom in [0, 0.25, 0.5, 0.75] {
                    assertWholeBrush(q, .outerCheek, size: size, MouthMap.camera(.quarter(q), zoom: zoom, size: size),
                                     brush: MouthPacer.brushSize(.outerCheek, focus: .quarter(q), zoom: zoom))
                }
                assertWholeBrush(q, .chewingGrooves, size: size, MouthMap.camera(.quarter(q), zoom: 0, size: size))
            }
            for position in [0.0, 1.0, 5.0] {
                let brush = MouthPacer(quadrant: .upperRight, surface: .outerCheek, position: position, focus: close, zoom: 0)
                    .frame(width: size.width, height: size.height)
                let renderer = ImageRenderer(content: brush)
                renderer.scale = 1
                let image = try XCTUnwrap(renderer.cgImage)
                var bytes = [UInt8](repeating: 0, count: image.width * image.height * 4)
                let context = try XCTUnwrap(CGContext(data: &bytes, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4,
                                                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
                context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
                let drawn = stride(from: 3, to: bytes.count, by: 4).filter { bytes[$0] > 200 }.count
                XCTAssertGreaterThan(drawn, 40, "\(label) tooth \(position)")
            }
        }
    }

    /// Through the whole brush and on into floss and the rinse, a quarter of a second at a time:
    /// pulled back, no point of the mouth moves from one frame to the next (not at a new quarter,
    /// not when brushing gives way to floss), and the brush is whole in every quarter.
    func testThePulledBackMouthNeverHops() {
        // the smallest and the largest watch, and the content area watchOS leaves a 41 mm face
        for face in [Self.sizes[0].1, Self.sizes[2].1, CGSize(width: 172, height: 143)] {
            let size = CGSize(width: face.width, height: face.height * 0.54)
            var r = ritual(at: 0, includeRinse: true)
            var before: CGAffineTransform?
            var stages: [WatchRitualStage] = []
            var brushed = Set<BrushQuadrant>()
            for _ in 0..<2000 where r.stage != .done {
                let view = WatchActiveFace(state: WatchFaceState(ritual: r), onMore: {})
                let focus = view.cameraFocus(r, r.phase)
                let now = MouthMap.camera(focus, zoom: 0, size: size)
                if let before {
                    // (a camera only scales and shifts, so no point moves further than a corner)
                    for corner in [CGPoint.zero, CGPoint(x: size.width, y: size.height)] {
                        let a = corner.applying(before), b = corner.applying(now)
                        XCTAssertLessThan(hypot(b.x - a.x, b.y - a.y), 0.5, "\(size): a hop at \(r.stage) \(r.stageElapsed) s")
                    }
                }
                before = now
                if stages.last != r.stage { stages.append(r.stage) }
                if r.stage == .brushing, brushed.insert(r.phase.quadrant).inserted {
                    for surface in [BrushSurface.outerCheek, .chewingGrooves] {
                        assertWholeBrush(r.phase.quadrant, surface, size: size, now,
                                         brush: MouthPacer.brushSize(surface, focus: focus, zoom: 0))
                    }
                }
                if r.awaitingStart { _ = r.start() }
                _ = r.advance(by: 0.25, now: Date(timeIntervalSince1970: 0))
            }
            XCTAssertEqual(stages, [.brushing, .floss, .rinse])
            XCTAssertEqual(brushed.count, 4)
        }
    }

    /// On screen, the floss pick's path runs from the back right (screen right, as in a mirror)
    /// across the front to the back left, on both arches.
    func testTheFlossPathRunsRightToLeftOnScreen() {
        let size = CGSize(width: 176, height: 116)
        let u = min(size.width, size.height * 1.15)
        for upper in [true, false] {
            let gaps = FlossPacer.gapsInOrder(upper: upper, size: size, unit: u)
            XCTAssertEqual(gaps.count, 13)
            let xs = gaps.map(\.outer.x)
            XCTAssertGreaterThan(xs[0], size.width * 0.8)
            XCTAssertLessThan(xs[12], size.width * 0.2)
            XCTAssertEqual(xs[6], size.width / 2, accuracy: 2)
            for i in 1..<13 { XCTAssertLessThan(xs[i], xs[i - 1]) }
        }
    }
}
