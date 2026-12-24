import MouthLifeCore
@testable import MouthLifeWatchUI
import AppKit
import CoreText
import SwiftUI
import XCTest

/// Owner feedback from the wrist (Series 9, 4 December; slice A0 of `docs/wearos-plan.md`): a
/// stage title must not look like a button, and the Done screen must use the whole display.
/// Pictures go to $WATCH_A0_DIR when it is set (a before/after set for each watch size, bright and
/// dimmed, English, German and Japanese, default and largest text).
@MainActor
final class WatchA0LayoutTests: XCTestCase {
    /// Full screens in points: 40 and 44 mm (SE), 41 and 45 mm (Series 7 to 9), 49 mm (Ultra).
    static let sizes: [(String, CGSize)] = [
        ("40mm", CGSize(width: 162, height: 197)), ("41mm", CGSize(width: 176, height: 215)),
        ("44mm", CGSize(width: 184, height: 224)), ("45mm", CGSize(width: 198, height: 242)),
        ("49mm", CGSize(width: 205, height: 251)),
    ]

    static let languages: [CoachLanguage] = [.english, .german, .japanese]

    /// The app's content area on each screen, measured on the watchOS 27 simulator: watchOS keeps
    /// the clock's row and the rounded corners out of it. Faces that keep to it are drawn there in
    /// the captures; the Done face draws on the whole screen.
    static let contentAreas: [String: CGRect] = [
        "40mm": CGRect(x: 2, y: 40, width: 158, height: 138), "41mm": CGRect(x: 2, y: 46, width: 172, height: 143),
        "44mm": CGRect(x: 2, y: 46.5, width: 180, height: 155.5), "45mm": CGRect(x: 2, y: 51, width: 194, height: 164),
        "49mm": CGRect(x: 2, y: 55, width: 201, height: 157),
    ]

    /// A face as the wrist shows it: on the whole screen or in the content area, with a stand-in
    /// for the system's clock at the top right (where the simulator draws it).
    func onScreen<V: View>(_ face: V, _ label: String, size: CGSize, wholeScreen: Bool) -> some View {
        let area = wholeScreen ? CGRect(origin: .zero, size: size) : Self.contentAreas[label]!
        return ZStack(alignment: .topLeading) {
            WatchLook.background
            face.frame(width: area.width, height: area.height).offset(x: area.minX, y: area.minY)
            Text("10:09")
                .font(.system(size: size.height * 0.08, weight: .regular))
                .foregroundStyle(.white)
                .padding(.top, size.height * 0.055)
                .padding(.trailing, size.width * 0.06)
                .frame(width: size.width, height: size.height, alignment: .topTrailing)
        }
    }

    func ritual(at t: Double, includeRinse: Bool = false, tapStart: Bool = true) -> WatchRitual {
        var r = WatchRitual(sessionId: UUID(uuidString: "00000000-0000-0000-0000-0000000000A0")!, startedAt: Date(timeIntervalSince1970: 0), includeRinse: includeRinse)
        var left = t
        while left > 0 {
            if r.awaitingStart {
                guard tapStart else { break }
                _ = r.start()
            }
            if r.stage == .done { break }
            let step = min(0.25, left)
            _ = r.advance(by: step, now: Date(timeIntervalSince1970: 0))
            left -= step
        }
        return r
    }

    /// A finished ritual: the whole brush, floss and (if asked) the rinse.
    func finished(rinse: Bool) -> WatchRitual {
        let r = ritual(at: 600, includeRinse: rinse)
        XCTAssertEqual(r.stage, .done)
        return r
    }

    func image<V: View>(_ view: V, size: CGSize?, background: Color? = WatchLook.background, dynamicType: DynamicTypeSize = .large) -> CGImage? {
        let framed = Group {
            if let size {
                view.frame(width: size.width, height: size.height)
            } else {
                view.fixedSize()
            }
        }
        .background(background ?? Color.clear)
        .environment(\.colorScheme, .dark)
        .environment(\.dynamicTypeSize, dynamicType)
        let renderer = ImageRenderer(content: framed)
        renderer.scale = 2
        renderer.isOpaque = background != nil
        return renderer.cgImage
    }

    func save(_ image: CGImage, _ name: String) {
        guard let dir = ProcessInfo.processInfo.environment["WATCH_A0_DIR"] else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        let url = URL(fileURLWithPath: dir).appendingPathComponent("\(name).png")
        guard let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { return }
        CGImageDestinationAddImage(dest, image, nil)
        CGImageDestinationFinalize(dest)
    }

    /// RGBA bytes of an image, premultiplied, row by row.
    func pixels(_ image: CGImage) -> (bytes: [UInt8], width: Int, height: Int) {
        let w = image.width, h = image.height
        var bytes = [UInt8](repeating: 0, count: w * h * 4)
        let space = CGColorSpaceCreateDeviceRGB()
        bytes.withUnsafeMutableBytes { buf in
            let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        }
        return (bytes, w, h)
    }

    // MARK: - 1. A stage title is a label, not a button

    /// The "Floss" / "Rinse" / "Brush" title over the mouth is the picture and the word alone: no
    /// filled or outlined box round it (that shape is kept for things that can be tapped). Drawn on
    /// a clear background, the card's rim is empty: an outline or a fill would show there.
    func testStageTitleHasNoButtonShape() throws {
        for (label, size) in Self.sizes {
            for word in [WatchWord.floss, .rinse, .brush] {
                for lang in Self.languages {
                    for dimmed in [false, true] {
                        guard let img = image(StageCard(word: word, lang: lang, width: size.width, dimmed: dimmed), size: nil, background: nil) else {
                            XCTFail("could not render the \(word) card")
                            continue
                        }
                        let (px, w, h) = pixels(img)
                        let rim = 3
                        var opaque = 0
                        for y in 0..<h {
                            for x in 0..<w where x < rim || x >= w - rim || y < rim || y >= h - rim {
                                if px[(y * w + x) * 4 + 3] > 8 { opaque += 1 }
                            }
                        }
                        XCTAssertEqual(opaque, 0, "\(word) title at \(label) \(lang.rawValue)\(dimmed ? " dimmed" : "") has a box round it (\(opaque) rim pixels drawn)")
                    }
                }
            }
        }
    }

    // MARK: - 2. The Done screen uses the whole display

    /// The width, in points, of the topmost gold shape on the Done face (the smile's ring), below
    /// `top` points (the clock's row, where the title is).
    func smileWidth(_ img: CGImage, below top: Double = 0) -> Double {
        let (px, w, h) = pixels(img)
        func gold(_ x: Int, _ y: Int) -> Bool {
            let i = (y * w + x) * 4
            return px[i] > 200 && px[i + 1] > 130 && px[i + 1] < 215 && px[i + 2] < 90
        }
        var minX = w, maxX = -1
        var inShape = false
        for y in Int(top * 2)..<h {
            var rowHas = false
            for x in 0..<w where gold(x, y) {
                rowHas = true
                minX = min(minX, x)
                maxX = max(maxX, x)
            }
            if rowHas { inShape = true } else if inShape { break }
        }
        return maxX < 0 ? 0 : Double(maxX - minX + 1) / 2
    }

    /// The smile is drawn well over half the screen's width at the usual text size, on every watch,
    /// while the iPhone is answering, once it has, and after a rinse. On the wrist the first build
    /// drew it 0.31 of the width (a frame half of the 121 pt it sized itself by on a 41 mm watch:
    /// the app's content area, 172 x 143 pt there); in full-screen renders it was 0.45. Even the
    /// tallest moment, a two-line status over "All clean!" before the iPhone answers, keeps 0.55 in
    /// every language (the smile's frame flattens a little there instead of narrowing). Measured
    /// with scrolling on: a face that had to scroll would draw nothing here.
    func testDoneSmileFillsTheWidth() throws {
        let ack = WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true)
        for (label, size) in Self.sizes {
            let states: [(String, WatchFaceState, Double)] = [
                ("sending", WatchFaceState(ritual: finished(rinse: false), syncPending: true), 0.55),
                ("saved-de", WatchFaceState(ritual: finished(rinse: false), language: .german), 0.55),
                ("reward", WatchFaceState(ritual: finished(rinse: false), ack: ack), 0.55),
                ("rinsed", WatchFaceState(ritual: finished(rinse: true), ack: ack), 0.55),
                ("rinsed-de", WatchFaceState(ritual: finished(rinse: true), language: .german, ack: ack), 0.55),
                ("rinsed-sending", WatchFaceState(ritual: finished(rinse: true), syncPending: true), 0.55),
                ("rinsed-sending-de", WatchFaceState(ritual: finished(rinse: true), language: .german, syncPending: true), 0.55),
            ]
            for (tag, state, share) in states {
                guard let img = image(WatchDoneFace(state: state, onClose: {}), size: size) else {
                    XCTFail("could not render done \(tag)")
                    continue
                }
                let smile = smileWidth(img, below: WatchDoneLayout(size: size).clockRow)
                XCTAssertGreaterThanOrEqual(smile, size.width * share, "done \(tag) at \(label): smile \(smile) pt of \(size.width)")
            }
        }
    }

    /// Whether anything but the background is drawn in a rectangle of the image (in points).
    func drawn(_ img: CGImage, in rect: CGRect) -> Int {
        let (px, w, h) = pixels(img)
        let bg = (UInt8(0.05 * 255), UInt8(0.04 * 255), UInt8(0.07 * 255))
        var count = 0
        for y in max(0, Int(rect.minY * 2))..<min(h, Int(rect.maxY * 2)) {
            for x in max(0, Int(rect.minX * 2))..<min(w, Int(rect.maxX * 2)) {
                let i = (y * w + x) * 4
                if abs(Int(px[i]) - Int(bg.0)) > 24 || abs(Int(px[i + 1]) - Int(bg.1)) > 24 || abs(Int(px[i + 2]) - Int(bg.2)) > 24 { count += 1 }
            }
        }
        return count
    }

    /// The Done face uses the whole screen but leaves the time alone: nothing is drawn where
    /// watchOS draws the clock (the top right, measured on the watchOS 27 simulator), and nothing
    /// in the strip at the bottom that keeps OK inside the rounded corners. It fits without
    /// scrolling at the usual text size in every language, in every state, bright and dimmed.
    func testDoneLeavesTheClockAndCornersClearAndFits() throws {
        let acks: [WatchBrushAck?] = [nil, WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true), WatchBrushAck(sessionId: "x", ionsAwarded: 0, stampAwarded: false, fullReward: true)]
        var early = ritual(at: 30)
        _ = early.end(now: Date(timeIntervalSince1970: 0))
        for (label, size) in Self.sizes {
            let l = WatchDoneLayout(size: size)
            let clock = CGRect(x: size.width * 0.72, y: 0, width: size.width * 0.28, height: l.clockRow)
            let bottom = CGRect(x: 0, y: size.height - l.bottomMargin + 1, width: size.width, height: l.bottomMargin - 1)
            for lang in CoachLanguage.allCases {
                for ack in acks {
                    for (tag, r) in [("full", finished(rinse: false)), ("rinsed", finished(rinse: true)), ("goodtry", early)] {
                        for dimmed in [false, true] {
                            let state = WatchFaceState(ritual: r, language: lang, ack: ack, syncPending: true, dimmed: dimmed)
                            let name = "\(tag) \(ack.map { "ack \($0.ionsAwarded)" } ?? "sending") \(label) \(lang.rawValue)\(dimmed ? " dim" : "")"
                            let img = try XCTUnwrap(image(WatchDoneFace(state: state, onClose: {}), size: size))
                            XCTAssertGreaterThan(smileWidth(img, below: l.clockRow), size.width * 0.45, "scrolls: \(name)")
                            XCTAssertEqual(drawn(img, in: clock), 0, "under the clock: \(name)")
                            XCTAssertEqual(drawn(img, in: bottom), 0, "in the bottom corners: \(name)")
                        }
                    }
                }
            }
        }
    }

    /// The tallest moment in every language: a status (two lines in most) over "All clean!", before
    /// the iPhone answers. The smile keeps 0.55 of the width and the face still does not scroll.
    func testRinseWhileSendingKeepsTheSmileBig() throws {
        for (label, size) in Self.sizes {
            for lang in CoachLanguage.allCases {
                for syncPending in [true, false] {
                    let state = WatchFaceState(ritual: finished(rinse: true), language: lang, syncPending: syncPending)
                    let img = try XCTUnwrap(image(WatchDoneFace(state: state, onClose: {}), size: size))
                    let smile = smileWidth(img, below: WatchDoneLayout(size: size).clockRow)
                    XCTAssertGreaterThanOrEqual(smile, size.width * 0.55, "\(label) \(lang.rawValue) \(syncPending ? "sending" : "saved"): smile \(smile)")
                }
            }
        }
    }

    /// When the words do not fit (the largest text sizes on small watches) the face scrolls under a
    /// title that stays put: the scrolling part starts below the clock's row and is clipped there,
    /// so nothing slides under the time. Drawn scrolled part way (as a finger would leave it) and
    /// as a real scroll view.
    func testScrollingDoneStaysBelowTheClock() throws {
        let ack = WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true)
        for (label, size) in Self.sizes {
            let l = WatchDoneLayout(size: size, dynamicType: .accessibility5)
            let clock = CGRect(x: size.width * 0.72, y: 0, width: size.width * 0.28, height: l.clockRow)
            let title = CGRect(x: l.titleInset, y: 0, width: l.titleWidth, height: l.clockRow)
            for lang in Self.languages {
                for (tag, state) in [("sending", WatchFaceState(ritual: finished(rinse: true), language: lang, syncPending: true)), ("reward", WatchFaceState(ritual: finished(rinse: true), language: lang, ack: ack))] {
                    for offset in [0.0, 40, 120] {
                        let face = WatchDoneFace(state: state, onClose: {}, scrollable: false, scrolledBy: offset)
                        let img = try XCTUnwrap(image(face, size: size, dynamicType: .accessibility5))
                        if offset == 120 { save(img, "scrolled-\(tag)-\(label)-\(lang.rawValue)") }
                        let name = "\(tag) \(label) \(lang.rawValue) scrolled \(offset)"
                        XCTAssertEqual(drawn(img, in: clock), 0, "under the clock: \(name)")
                        XCTAssertGreaterThan(drawn(img, in: title), 0, "title gone: \(name)")
                        // the clock's row holds only the title: nothing scrolled up into it
                        XCTAssertEqual(drawn(img, in: CGRect(x: 0, y: 0, width: l.titleInset - 1, height: l.clockRow)), 0, "left of the title: \(name)")
                    }
                    if tag == "sending" && (label == "40mm" || label == "41mm") {
                        // the largest text really does take the scrolling layout on the small watches
                        // (the reward state, with one short line under the reward, still fits)
                        let top = try XCTUnwrap(image(WatchDoneFace(state: state, onClose: {}, scrollable: false, scrolledBy: 0), size: size, dynamicType: .accessibility5))
                        let moved = try XCTUnwrap(image(WatchDoneFace(state: state, onClose: {}, scrollable: false, scrolledBy: 40), size: size, dynamicType: .accessibility5))
                        XCTAssertTrue(pixels(top).bytes != pixels(moved).bytes, "does not scroll: \(tag) \(label) \(lang.rawValue)")
                    }
                    let real = try XCTUnwrap(image(WatchDoneFace(state: state, onClose: {}), size: size, dynamicType: .accessibility5))
                    XCTAssertEqual(drawn(real, in: clock), 0, "under the clock (scroll view): \(tag) \(label) \(lang.rawValue)")
                    XCTAssertGreaterThan(drawn(real, in: title), 0, "title gone (scroll view): \(tag) \(label) \(lang.rawValue)")
                }
            }
        }
    }

    /// VoiceOver reads the reward in words, in the brush's language ("+100 Fluoride Ions, Habit
    /// Stamp, Sent"), never a symbol's name or "F superscript minus".
    func testDoneReadsTheRewardInWords() {
        let full = WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true)
        let none = WatchBrushAck(sessionId: "x", ionsAwarded: 0, stampAwarded: false, fullReward: true)
        XCTAssertEqual(WatchDoneFace.spoken(WatchFaceState(ritual: finished(rinse: false), ack: full)), "+100 Fluoride Ions, Habit Stamp, Sent")
        XCTAssertEqual(WatchDoneFace.spoken(WatchFaceState(ritual: finished(rinse: false), ack: none)), "Sent")
        XCTAssertEqual(WatchDoneFace.spoken(WatchFaceState(ritual: finished(rinse: true), syncPending: true)), "Sending to iPhone, All clean!")
        for lang in CoachLanguage.allCases {
            let s = WatchDoneFace.spoken(WatchFaceState(ritual: finished(rinse: true), language: lang, ack: full))
            XCTAssertTrue(s.contains("100 " + WatchCopy.word(.ions, lang)), "\(lang.rawValue): \(s)")
            XCTAssertTrue(s.contains(WatchCopy.word(.habitStamp, lang)), "\(lang.rawValue): \(s)")
            for symbol in ["F⁻", "star", "check"] { XCTAssertFalse(s.contains(symbol), "\(lang.rawValue): \(s)") }
            if lang != .english { XCTAssertNotEqual(WatchCopy.word(.ions, lang), WatchCopy.word(.ions, .english), lang.rawValue) }
        }
    }

    /// The Done screen's sizes follow the screen's width: the reward is the largest text after the
    /// smile (about w * 0.18), the status line at least w * 0.10, the smile's frame about 70% of the
    /// width; each grows with the watch.
    func testDoneLayoutScalesWithTheScreen() {
        var last: WatchDoneLayout?
        for (label, size) in Self.sizes {
            let l = WatchDoneLayout(size: size)
            XCTAssertGreaterThanOrEqual(l.statusSize, size.width * 0.10, label)
            XCTAssertGreaterThanOrEqual(l.rewardSize, size.width * 0.17, label)
            XCTAssertGreaterThan(l.rewardSize, l.titleSize, label)
            XCTAssertGreaterThan(l.rewardSize, l.statusSize, label)
            XCTAssertGreaterThanOrEqual(l.smileMaxWidth, size.width * 0.7, label)
            XCTAssertGreaterThanOrEqual(l.buttonHeight, 44, label)
            if let last {
                XCTAssertGreaterThan(l.statusSize, last.statusSize, label)
                XCTAssertGreaterThan(l.rewardSize, last.rewardSize, label)
                XCTAssertGreaterThan(l.smileMaxWidth, last.smileMaxWidth, label)
            }
            last = l
        }
    }

    /// Larger text (Dynamic Type) makes the Done screen's words larger, never smaller than the
    /// usual floor, and the reward stays the largest.
    func testDoneTextFollowsTheTextSize() {
        for (label, size) in Self.sizes {
            var last: WatchDoneLayout?
            for type in DynamicTypeSize.allCases {
                let l = WatchDoneLayout(size: size, dynamicType: type)
                XCTAssertGreaterThanOrEqual(l.statusSize, size.width * 0.10, "\(label) \(type)")
                XCTAssertGreaterThan(l.rewardSize, l.titleSize, "\(label) \(type)")
                XCTAssertGreaterThanOrEqual(l.titleSize, last?.titleSize ?? 0, "\(label) \(type)")
                if let last { XCTAssertGreaterThanOrEqual(l.statusSize, last.statusSize, "\(label) \(type)") }
                last = l
            }
            XCTAssertGreaterThan(WatchDoneLayout(size: size, dynamicType: .xxxLarge).statusSize, WatchDoneLayout(size: size).statusSize * 1.2, label)
        }
    }

    /// The rounded system font SwiftUI uses on the faces, measured on the Mac.
    func font(_ size: CGFloat, _ weight: NSFont.Weight) -> NSFont {
        let base = NSFont.systemFont(ofSize: size, weight: weight)
        guard let rounded = base.fontDescriptor.withDesign(.rounded) else { return base }
        return NSFont(descriptor: rounded, size: size) ?? base
    }

    /// How many lines `text` takes in `width` points, and whether every word fits on one line.
    func lines(_ text: String, size: CGFloat, weight: NSFont.Weight, width: CGFloat) -> (count: Int, wordsFit: Bool) {
        let f = font(size, weight)
        let attr = NSAttributedString(string: text, attributes: [.font: f])
        let setter = CTFramesetterCreateWithAttributedString(attr)
        let frame = CTFramesetterCreateFrame(setter, CFRange(location: 0, length: 0), CGPath(rect: CGRect(x: 0, y: 0, width: width, height: 10_000), transform: nil), nil)
        let count = (CTFrameGetLines(frame) as? [CTLine])?.count ?? 0
        let wordsFit = text.split(separator: " ").allSatisfy { word in
            NSAttributedString(string: String(word), attributes: [.font: f]).size().width <= width
        }
        return (count, wordsFit)
    }

    /// Every language's Done words fit without shrinking or cutting at the usual text size: the
    /// status in two lines, "All clean!" and the reward in one; at every text size no word is broken
    /// across lines, and "Done!" / "Good try!" fits the clock's row shrunk at most to its floor.
    func testDoneWordsFitInEveryLanguage() {
        for (label, size) in Self.sizes {
            for type in DynamicTypeSize.allCases {
                let l = WatchDoneLayout(size: size, dynamicType: type)
                for lang in CoachLanguage.allCases {
                    let tag = "\(label) \(lang.rawValue) \(type)"
                    // Japanese and Chinese have no spaces and wrap between any two characters
                    let spaced = lang != .japanese && lang != .chinese
                    for w in [WatchWord.sending, .savedOnWatch, .sent] {
                        let fit = lines(WatchCopy.word(w, lang), size: l.statusSize, weight: .bold, width: l.textWidth)
                        XCTAssertTrue(fit.wordsFit || !spaced, "\(w) \(tag)")
                        if type == .large { XCTAssertLessThanOrEqual(fit.count, 2, "\(w) \(tag)") }
                    }
                    for w in [WatchWord.done, .goodTry] {
                        // one line in the clock's row, shrunk no further than the floor
                        let width = NSAttributedString(string: WatchCopy.word(w, lang), attributes: [.font: font(l.titleSize, .heavy)]).size().width
                        XCTAssertLessThanOrEqual(width * WatchDoneLayout.titleMinimumScale, l.titleWidth, "\(w) \(tag)")
                    }
                    let clean = lines(WatchCopy.word(.allClean, lang), size: l.cleanSize, weight: .bold, width: l.textWidth)
                    XCTAssertTrue(clean.wordsFit || !spaced, "all clean \(tag)")
                    if type == .large { XCTAssertEqual(clean.count, 1, "all clean \(tag)") }
                }
                // the biggest reward with its star beside it, on one line
                let reward = NSAttributedString(string: "+100 F⁻", attributes: [.font: font(l.rewardSize, .heavy)]).size().width
                XCTAssertLessThanOrEqual(reward + l.rewardSize * 1.2, l.textWidth, "reward \(label) \(type)")
            }
        }
    }

    /// "Sent" and "All clean!" are new words, translated in every language (`WatchRitualTests`
    /// checks the table is full).
    func testNewWordsAreTranslated() {
        XCTAssertEqual(WatchCopy.word(.allClean, .english), "All clean!")
        for lang in CoachLanguage.allCases where lang != .english {
            for w in [WatchWord.sent, .allClean] {
                XCTAssertNotEqual(WatchCopy.word(w, lang), WatchCopy.word(w, .english), "\(w) \(lang.rawValue)")
            }
        }
    }

    /// What the status line says: the iPhone's answer wins, then "Sending", else "Saved on watch".
    func testDoneStatusFollowsTheIPhone() {
        let ack = WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true)
        XCTAssertEqual(WatchDoneFace.status(WatchFaceState(ack: ack, syncPending: true)), .sent)
        XCTAssertEqual(WatchDoneFace.status(WatchFaceState(syncPending: true)), .sending)
        XCTAssertEqual(WatchDoneFace.status(WatchFaceState()), .savedOnWatch)
        // after a rinse "All clean!" follows the status, and takes the place of "Sent" beside the reward (owner, 4 December)
        XCTAssertEqual(WatchDoneFace.lines(WatchFaceState(ritual: finished(rinse: false), syncPending: true)), [.sending])
        XCTAssertEqual(WatchDoneFace.lines(WatchFaceState(ritual: finished(rinse: false), ack: ack)), [.sent])
        XCTAssertEqual(WatchDoneFace.lines(WatchFaceState(ritual: finished(rinse: true))), [.savedOnWatch, .allClean])
        XCTAssertEqual(WatchDoneFace.lines(WatchFaceState(ritual: finished(rinse: true), ack: ack)), [.allClean])
    }

    // MARK: - Captures for looking at

    func testRinseCurrentAndTimedConstellation() throws {
        let active = ritual(at: 182, includeRinse: true)
        let drain = ritual(at: 223, includeRinse: true)
        var paused = drain
        _ = paused.setPaused(true)
        let timed = finished(rinse: true)
        var marked = active
        _ = marked.next(now: timed.completedAt!)
        XCTAssertEqual(timed.rinseOutcome, .timed)
        XCTAssertEqual(marked.rinseOutcome, .markedDone)
        for (label, size) in Self.sizes where label == "40mm" || label == "49mm" {
            for (name, state) in [
                ("swish", WatchFaceState(ritual: active)),
                ("drain", WatchFaceState(ritual: drain)),
                ("still", WatchFaceState(ritual: drain, reduceMotion: true)),
                ("paused", WatchFaceState(ritual: paused)),
                ("dim", WatchFaceState(ritual: drain, dimmed: true))
            ] {
                let face = WatchActiveFace(state: state, onMore: {})
                let img = try XCTUnwrap(image(onScreen(face, label, size: size, wholeScreen: false), size: size))
                save(img, "rinse-\(name)-\(label)")
            }
            // Render both outcomes to the same explicit 8-bit sRGB bitmap format. In separate
            // default snapshots macOS can round the white smile's antialiased edges differently.
            let scale: CGFloat = 2
            let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
            let bitmap = try XCTUnwrap(CGContext(
                data: nil, width: Int(size.width * scale), height: Int(size.height * scale),
                bitsPerComponent: 8, bytesPerRow: 0, space: space,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ))
            bitmap.scaleBy(x: scale, y: scale)
            func renderDone(_ ritual: WatchRitual, dimmed: Bool) throws -> CGImage {
                let state = WatchFaceState(ritual: ritual, dimmed: dimmed)
                let view = WatchDoneFace(state: state, onClose: {}, scrollable: false)
                let face = onScreen(view, label, size: size, wholeScreen: true)
                    .frame(width: size.width, height: size.height)
                    .environment(\.colorScheme, .dark)
                    .environment(\.dynamicTypeSize, .large)
                let renderer = ImageRenderer(content: face)
                renderer.scale = scale
                bitmap.clear(CGRect(origin: .zero, size: size))
                bitmap.saveGState()
                renderer.render(rasterizationScale: scale) { _, draw in draw(bitmap) }
                bitmap.restoreGState()
                return try XCTUnwrap(bitmap.makeImage())
            }
            let result = try renderDone(timed, dimmed: false)
            save(result, "rinse-finish-\(label)")
            // Same words and smile. Only the timed bright face gets the constellation.
            let ordinary = try renderDone(marked, dimmed: false)
            XCTAssertTrue(pixels(result).bytes != pixels(ordinary).bytes)
            let dimTimed = try renderDone(timed, dimmed: true)
            let dimMarked = try renderDone(marked, dimmed: true)
            XCTAssertTrue(pixels(dimTimed).bytes == pixels(dimMarked).bytes)
        }
    }

    func testCaptureA0Faces() throws {
        let full = WatchBrushAck(sessionId: "x", ionsAwarded: 100, stampAwarded: true, fullReward: true)
        let starOnly = WatchBrushAck(sessionId: "x", ionsAwarded: 0, stampAwarded: true, fullReward: true)
        let nothingMore = WatchBrushAck(sessionId: "x", ionsAwarded: 0, stampAwarded: false, fullReward: true)
        var early = ritual(at: 30)
        _ = early.end(now: Date(timeIntervalSince1970: 0))
        let flossCard = ritual(at: 125, tapStart: false)
        XCTAssertTrue(flossCard.awaitingStart)
        var rinseCard = ritual(at: 120, includeRinse: true, tapStart: false)
        _ = rinseCard.skip(now: Date(timeIntervalSince1970: 0))
        XCTAssertTrue(rinseCard.awaitingStart)
        func done(_ state: WatchFaceState) -> WatchDoneFace { WatchDoneFace(state: state, onClose: {}, scrollable: false) }
        for (label, size) in Self.sizes {
            for lang in Self.languages {
                for dimmed in [false, true] {
                    let d = dimmed ? "-dim" : ""
                    let tail = "\(label)-\(lang.rawValue)\(d)"
                    let faces: [(String, WatchFaceState)] = [
                        ("done-sending", WatchFaceState(ritual: finished(rinse: false), language: lang, syncPending: true, dimmed: dimmed)),
                        ("done-saved", WatchFaceState(ritual: finished(rinse: false), language: lang, dimmed: dimmed)),
                        ("done-reward", WatchFaceState(ritual: finished(rinse: false), language: lang, ack: full, dimmed: dimmed)),
                        ("done-star", WatchFaceState(ritual: finished(rinse: false), language: lang, ack: starOnly, dimmed: dimmed)),
                        ("done-check", WatchFaceState(ritual: finished(rinse: false), language: lang, ack: nothingMore, dimmed: dimmed)),
                        ("done-rinsed-sending", WatchFaceState(ritual: finished(rinse: true), language: lang, syncPending: true, dimmed: dimmed)),
                        ("done-rinsed", WatchFaceState(ritual: finished(rinse: true), language: lang, ack: full, dimmed: dimmed)),
                        ("done-goodtry", WatchFaceState(ritual: early, language: lang, syncPending: true, dimmed: dimmed)),
                    ]
                    for (tag, state) in faces {
                        save(try XCTUnwrap(image(onScreen(done(state), label, size: size, wholeScreen: true), size: size)), "\(tag)-\(tail)")
                    }
                    for (tag, r) in [("floss-card", flossCard), ("rinse-card", rinseCard)] {
                        let face = WatchActiveFace(state: WatchFaceState(ritual: r, language: lang, dimmed: dimmed), onMore: {})
                        save(try XCTUnwrap(image(onScreen(face, label, size: size, wholeScreen: false), size: size)), "\(tag)-\(tail)")
                    }
                }
                // the largest of the usual text sizes, and the largest a watch offers (then the face
                // scrolls: drawn here as the scroll view's first screen)
                for (tag, type) in [("xxxl", DynamicTypeSize.xxxLarge), ("ax5", DynamicTypeSize.accessibility5)] {
                    let sending = WatchFaceState(ritual: finished(rinse: true), language: lang, syncPending: true)
                    let reward = WatchFaceState(ritual: finished(rinse: true), language: lang, ack: full)
                    save(try XCTUnwrap(image(onScreen(done(sending), label, size: size, wholeScreen: true), size: size, dynamicType: type)), "done-rinsed-sending-\(label)-\(lang.rawValue)-\(tag)")
                    save(try XCTUnwrap(image(onScreen(done(reward), label, size: size, wholeScreen: true), size: size, dynamicType: type)), "done-rinsed-\(label)-\(lang.rawValue)-\(tag)")
                }
            }
        }
    }
}
