import Foundation
import XCTest
@testable import MouthLifeCore

/// Hong Kong (zh-HK, owner 4 December 2026): Taiwan's Traditional text with Hong Kong wording where
/// Hong Kong writes differently, standard written Chinese on screen, spoken Cantonese only in the
/// cues the Cantonese voice reads. Web twin: tests/chineseHongKong.test.ts.
final class ChineseHongKongTests: XCTestCase {
    private func assertTraditional(_ text: String, _ what: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertFalse(text.isEmpty, what, file: file, line: line)
        let leaks = text.filter { ChineseLocaleTests.simplifiedOnly.contains($0) }
        XCTAssertTrue(leaks.isEmpty, "\(what): \(text) has Simplified \(leaks)", file: file, line: line)
    }

    /// Colloquial Cantonese: right for the Cantonese voice, wrong on Hong Kong's screens.
    static let colloquialCantonese = Set("唔嘅咗喺啲嘢喇冇嚟咁佢哋")

    func testHongKongCatalogIsBundledInStandardWrittenChinese() throws {
        XCTAssertTrue(L10nCatalogs.languageCodes.contains("zh-HK"))
        let json = try XCTUnwrap(L10nCatalogs.json(for: "zh-HK"))
        let catalog = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: String])
        XCTAssertGreaterThan(catalog.count, 1200)
        for (key, value) in catalog {
            assertTraditional(value, key)
            XCTAssertTrue(value.filter { Self.colloquialCantonese.contains($0) }.isEmpty, "\(key): \(value)")
        }
    }

    func testHongKongScreensAreWrittenAndItsVoiceSpeaksCantonese() {
        let hk = CoachLanguage.chineseHongKong
        var screen: [String] = WatchWord.allCases.map { WatchCopy.word($0, hk) } + WidgetWord.allCases.map { WidgetCopy.word($0, hk) }
        for i in 0...2 {
            let h = BrushCoachCopy.mouthwashHeadline(stepIndex: i, lang: hk)
            screen += [h.archTitle, h.actionBadge, h.ruleTag]
        }
        screen.append(BrushCoachCopy.hubStartBrushLabel(for: hk))
        for line in screen {
            assertTraditional(line, line)
            XCTAssertTrue(line.filter { Self.colloquialCantonese.contains($0) }.isEmpty, line)
        }
        XCTAssertEqual(BrushCoachCopy.hubStartBrushLabel(for: hk), BrushCoachCopy.hubStartBrushLabel(for: .chineseTraditional))
        let spoken = BrushCoachCopy.SpokenStageWord.allCases.map { BrushCoachCopy.spokenStageWord($0, lang: hk) }
        let taiwan = BrushCoachCopy.SpokenStageWord.allCases.map { BrushCoachCopy.spokenStageWord($0, lang: .chineseTraditional) }
        XCTAssertNotEqual(spoken, taiwan)
        for w in spoken { assertTraditional(w, w) }
    }

    /// The cues that passed the blind Cantonese audio check (4 December 2026, Sinji zh-HK): no
    /// sentence-final 喇 (heard as a coaxing laa1), and rinse is 用漱口水 (浪口 came out as long6).
    /// The watch's brush cue is the word on its card, 刷牙, which needed no spoken form.
    func testHongKongSpokenCuesMatchTheAudioCheck() {
        let hk = CoachLanguage.chineseHongKong
        XCTAssertEqual(BrushCoachCopy.spokenStageWord(.floss, lang: hk), "用牙線。")
        XCTAssertEqual(BrushCoachCopy.spokenStageWord(.rinse, lang: hk), "用漱口水。")
        XCTAssertEqual(BrushCoachCopy.spokenStageWord(.done, lang: hk), "搞掂。")
        XCTAssertEqual(BrushQuadrant.allCases.map { BrushCoachCopy.spokenQuadrantNumber($0, lang: hk) }, ["一。", "二。", "三。", "四。"])
        XCTAssertEqual(WatchCopy.word(.brush, hk), "刷牙")
    }
}
