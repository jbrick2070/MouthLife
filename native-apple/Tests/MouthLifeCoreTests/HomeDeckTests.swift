import XCTest
@testable import MouthLifeCore

/// Home's two actions, brushing first, and the floss-only run. The deck cases are twins of
/// tests/homeDeck.test.ts, one for one; the web's floss-only run is tested in
/// tests/pendingBrush.test.ts.
final class HomeDeckTests: XCTestCase {
    func testSizes() {
        XCTAssertEqual(HomeDeck.brushMinHeight, 64)
        XCTAssertEqual(HomeDeck.cityMinHeight, 48)
        XCTAssertEqual(HomeDeck.brushIconSize, 20)
        XCTAssertEqual(HomeDeck.brushHeadlineSize, 20)
        XCTAssertEqual(HomeDeck.brushDetailSize, 13)
        XCTAssertEqual(HomeDeck.cityNameSize, 16)
        XCTAssertEqual(HomeDeck.cityCountSize, 12)
        // the brush is the bigger button, and its headline the bigger words
        XCTAssertGreaterThan(HomeDeck.brushMinHeight, HomeDeck.cityMinHeight)
        XCTAssertGreaterThan(HomeDeck.brushHeadlineSize, HomeDeck.cityNameSize)
        XCTAssertGreaterThanOrEqual(HomeDeck.cityMinHeight, 44, "the city stays an easy tap")
    }

    func testSideBySideFrom480AtTwoToOne() {
        XCTAssertFalse(HomeDeck.isSideBySide(buttonsWidth: 356)) // an iPhone in portrait
        XCTAssertFalse(HomeDeck.isSideBySide(buttonsWidth: 479.5))
        XCTAssertTrue(HomeDeck.isSideBySide(buttonsWidth: 480))
        XCTAssertTrue(HomeDeck.isSideBySide(buttonsWidth: 800))
        XCTAssertFalse(HomeDeck.isSideBySide(buttonsWidth: .nan))
        XCTAssertFalse(HomeDeck.isSideBySide(buttonsWidth: .infinity))

        let at480 = HomeDeck.sideBySideWidths(buttonsWidth: 480)
        XCTAssertEqual(at480.brush, 320)
        XCTAssertEqual(at480.city, 160)
        let odd = HomeDeck.sideBySideWidths(buttonsWidth: 601)
        XCTAssertEqual(odd.brush, 400)
        XCTAssertEqual(odd.city, 201)
        XCTAssertEqual(HomeDeck.sideBySideWidths(buttonsWidth: -5).brush, 0)
    }

    /// The two lines come from the existing translated label, split at its first separator, in all
    /// eight languages and both rinse settings: nothing new to translate.
    func testTheBrushLabelSplitsInEveryLanguage() {
        let expected: [CoachLanguage: (head: String, noRinse: String, rinse: String)] = [
            .english: ("2-Min Brush", "Floss", "Floss • Rinse"),
            .spanish: ("2 min Cepillo", "Hilo", "Hilo • Enjuague"),
            .french: ("2 min Brosse", "Fil", "Fil • Rinçage"),
            .japanese: ("2分 歯磨き", "フロス", "フロス・うがい"),
            .chinese: ("2分钟 刷牙", "牙线", "牙线·漱口水"),
            .chineseTraditional: ("2分鐘 刷牙", "牙線", "牙線·漱口水"),
            .chineseHongKong: ("2分鐘 刷牙", "牙線", "牙線·漱口水"),
            .korean: ("2분 양치", "치실픽", "치실픽·가글"),
            .portuguese: ("2 min Escova", "Fio", "Fio • Enxaguante"),
            .german: ("2 min Putzen", "Stick", "Stick • Spülung"),
        ]
        XCTAssertEqual(expected.count, CoachLanguage.allCases.count)
        for lang in CoachLanguage.allCases {
            guard let want = expected[lang] else { return XCTFail("\(lang)") }
            let off = HomeDeck.brushLabelLines(BrushCoachCopy.hubStartBrushLabel(for: lang, rinse: false))
            XCTAssertEqual(off.headline, want.head, "\(lang)")
            XCTAssertEqual(off.detail, want.noRinse, "\(lang)")
            let on = HomeDeck.brushLabelLines(BrushCoachCopy.hubStartBrushLabel(for: lang, rinse: true))
            XCTAssertEqual(on.headline, want.head, "\(lang)")
            XCTAssertEqual(on.detail, want.rinse, "\(lang)")
        }
    }

    func testLabelEdges() {
        // the web's labels keep the toothbrush in front of the headline
        let web = HomeDeck.brushLabelLines("🪥 2 min Putzen • Zahnseide • Spülen")
        XCTAssertEqual(web.headline, "🪥 2 min Putzen")
        XCTAssertEqual(web.detail, "Zahnseide • Spülen")
        let none = HomeDeck.brushLabelLines("  2 min Brush ")
        XCTAssertEqual(none.headline, "2 min Brush")
        XCTAssertNil(none.detail)
        let trailing = HomeDeck.brushLabelLines("2 min Brush • ")
        XCTAssertEqual(trailing.headline, "2 min Brush •")
        XCTAssertNil(trailing.detail)
        let leading = HomeDeck.brushLabelLines("• Pick")
        XCTAssertEqual(leading.headline, "• Pick")
        XCTAssertNil(leading.detail)
        XCTAssertEqual(HomeDeck.brushLabelLines("").headline, "")
    }

    // MARK: - The floss-only run

    func testAFlossOnlyRunPaysNothingAndKeepsNoNote() {
        XCTAssertFalse(BrushRun.flossOnly.paysOnFinish)
        XCTAssertFalse(BrushRun.flossOnly.keepsPendingNote)

        XCTAssertTrue(BrushRun.ritual.paysOnFinish)
        XCTAssertTrue(BrushRun.ritual.keepsPendingNote)
    }

    func testWhatFollowsFloss() {
        for run in BrushRun.allCases {
            // floss ran its time: the rinse's Start card when a grown-up turned it on, in both runs
            XCTAssertEqual(run.afterFlossTimeUp(includeRinse: true), .rinseStartCard)
            XCTAssertEqual(run.afterFlossTimeUp(includeRinse: false), .finish)
        }
        // Skip: the ritual moves on to the rinse card; a floss on its own goes Home
        XCTAssertEqual(BrushRun.ritual.afterFlossSkipped(includeRinse: true), .rinseStartCard)
        XCTAssertEqual(BrushRun.ritual.afterFlossSkipped(includeRinse: false), .finish)
        XCTAssertEqual(BrushRun.flossOnly.afterFlossSkipped(includeRinse: true), .finish)
        XCTAssertEqual(BrushRun.flossOnly.afterFlossSkipped(includeRinse: false), .finish)
    }
}
