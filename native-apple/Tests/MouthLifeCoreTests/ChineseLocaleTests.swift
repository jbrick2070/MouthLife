import Foundation
import XCTest
@testable import MouthLifeCore

/// Three Chinese locales (owner, 4 December 2026): `zh` stays Simplified with the Mainland voice,
/// `zh-Hant` is Traditional for Taiwan with the Taiwan Mandarin voice, `zh-HK` is Traditional for
/// Hong Kong and Macau with the Cantonese voice. Web twin: tests/chineseLocales.test.ts.
final class ChineseLocaleTests: XCTestCase {
    func testThreeChineseLanguagesKeepTheOldCodeForSimplified() {
        XCTAssertEqual(CoachLanguage(rawValue: "zh"), .chinese)
        XCTAssertEqual(CoachLanguage(rawValue: "zh-Hant"), .chineseTraditional)
        XCTAssertEqual(CoachLanguage(rawValue: "zh-HK"), .chineseHongKong)
        XCTAssertEqual(CoachLanguage.chinese.nativeName, "简体中文")
        XCTAssertEqual(CoachLanguage.chineseTraditional.nativeName, "繁體中文（台灣）")
        XCTAssertEqual(CoachLanguage.chineseHongKong.nativeName, "繁體中文（香港）")
    }

    func testVoicesAreMainlandTaiwanMandarinAndCantonese() {
        XCTAssertEqual(CoachLanguage.chinese.bcp47VoiceCode, "zh-CN")
        XCTAssertEqual(CoachLanguage.chineseTraditional.bcp47VoiceCode, "zh-TW")
        XCTAssertEqual(CoachLanguage.chineseHongKong.bcp47VoiceCode, "zh-HK")
    }

    func testNoFlagBesideAnyChineseEntry() {
        for lang in [CoachLanguage.chinese, .chineseTraditional, .chineseHongKong] {
            XCTAssertEqual(lang.flagEmoji, "", lang.rawValue)
            XCTAssertEqual(lang.menuLabel, lang.nativeName, lang.rawValue)
        }
        XCTAssertEqual(CoachLanguage.english.menuLabel, "🇺🇸 English")
    }

    func testDetectionReadsTheScriptFirstThenTheRegion() {
        let cases: [(String, CoachLanguage)] = [
            ("zh-Hant-TW", .chineseTraditional),
            ("ZH-Hant-TW", .chineseTraditional),
            ("zh-TW", .chineseTraditional),
            ("zh_TW", .chineseTraditional),
            ("zh-Hant", .chineseTraditional),
            ("zh-HK", .chineseHongKong),
            ("zh-Hant-HK", .chineseHongKong),
            ("zh-MO", .chineseHongKong),
            ("zh-Hant-MO", .chineseHongKong),
            ("yue", .chineseHongKong),
            ("yue-HK", .chineseHongKong),
            ("yue-Hant-HK", .chineseHongKong),
            ("zh-Hans-CN", .chinese),
            ("zh-CN", .chinese),
            ("zh-SG", .chinese),
            ("zh-MY", .chinese),
            ("zh", .chinese),
            ("zh-Hans", .chinese),
            ("zh-Hans-HK", .chinese),
        ]
        for (tag, want) in cases {
            XCTAssertEqual(CoachLanguage.detectSystemDefault(preferredLanguages: [tag]), want, tag)
        }
        XCTAssertEqual(CoachLanguage.detectSystemDefault(preferredLanguages: ["it-IT", "zh-TW", "en-US"]), .chineseTraditional)
        XCTAssertEqual(CoachLanguage.detectSystemDefault(preferredLanguages: ["en-US", "zh-HK"]), .english)
        XCTAssertEqual(CoachLanguage.detectSystemDefault(preferredLanguages: ["zu-ZA"]), .english)
    }

    /// The exact region first, then the same kind of speech (Mandarin or Cantonese), and quality only
    /// inside a tier: an enhanced Cantonese voice must never beat the default Mainland voice.
    func testVoiceTiersPutTheExactRegionFirstAndCantoneseLastForMandarin() {
        func tier(_ voice: String, _ lang: CoachLanguage) -> Int {
            CoachVoiceMatch.tier(voiceLanguage: voice, for: lang)
        }
        // Mandarin wanted
        XCTAssertGreaterThan(tier("zh-TW", .chineseTraditional), tier("zh-CN", .chineseTraditional))
        XCTAssertGreaterThan(tier("zh-CN", .chineseTraditional), tier("zh-HK", .chineseTraditional))
        XCTAssertGreaterThan(tier("zh-HK", .chineseTraditional), 0)
        XCTAssertGreaterThan(tier("zh-CN", .chinese), tier("zh-TW", .chinese))
        XCTAssertGreaterThan(tier("zh-TW", .chinese), tier("zh-HK", .chinese))
        // Cantonese wanted: another Cantonese voice, then Taiwan Mandarin, then Mainland
        XCTAssertGreaterThan(tier("zh-HK", .chineseHongKong), tier("yue-HK", .chineseHongKong))
        XCTAssertGreaterThan(tier("yue-HK", .chineseHongKong), tier("zh-TW", .chineseHongKong))
        XCTAssertGreaterThan(tier("zh-TW", .chineseHongKong), tier("zh-CN", .chineseHongKong))
        XCTAssertGreaterThan(tier("zh-CN", .chineseHongKong), 0)
        // other languages: exact, then same language, never another language
        XCTAssertGreaterThan(tier("en-US", .english), tier("en-GB", .english))
        XCTAssertGreaterThan(tier("en-GB", .english), 0)
        XCTAssertEqual(tier("ja-JP", .chinese), 0)
        XCTAssertEqual(tier("zh-CN", .japanese), 0)
    }

    func testBestVoiceRanksTierBeforeQuality() {
        // (language, quality): an enhanced Cantonese voice beside the default Mainland one
        let voices: [(String, Int)] = [("zh-HK", 2), ("zh-CN", 1), ("zh-TW", 1)]
        XCTAssertEqual(CoachVoiceMatch.bestIndex(voices, for: .chinese), 1)
        XCTAssertEqual(CoachVoiceMatch.bestIndex(voices, for: .chineseTraditional), 2)
        XCTAssertEqual(CoachVoiceMatch.bestIndex(voices, for: .chineseHongKong), 0)
        // inside one tier the better voice wins
        XCTAssertEqual(CoachVoiceMatch.bestIndex([("zh-TW", 1), ("zh-TW", 3)], for: .chineseTraditional), 1)
        XCTAssertNil(CoachVoiceMatch.bestIndex([("ja-JP", 3)], for: .chinese))
    }

    /// The root view sets the typesetting language so Han glyphs follow the chosen variant, not the device.
    func testTypesettingLanguageFollowsTheChineseVariant() {
        XCTAssertEqual(CoachLanguage.chinese.typesettingLanguageIdentifier, "zh-Hans")
        XCTAssertEqual(CoachLanguage.chineseTraditional.typesettingLanguageIdentifier, "zh-Hant")
        XCTAssertEqual(CoachLanguage.chineseHongKong.typesettingLanguageIdentifier, "zh-Hant-HK")
        XCTAssertNil(CoachLanguage.english.typesettingLanguageIdentifier)
    }

    /// The App Store lists the languages the app declares; the three app targets declare all three.
    func testAppTargetsDeclareAllThreeChineseLocalizations() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        for target in ["MouthLifeApp", "MouthLifeWatch", "MouthLifeWidgets"] {
            let data = try Data(contentsOf: root.appendingPathComponent("\(target)/Info.plist"))
            let plist = try XCTUnwrap(PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
            let langs = try XCTUnwrap(plist["CFBundleLocalizations"] as? [String], target)
            for code in ["zh-Hans", "zh-Hant", "zh-HK"] {
                XCTAssertTrue(langs.contains(code), "\(target) should declare \(code)")
            }
        }
    }

    // MARK: - Traditional Chinese for Taiwan

    /// Characters only Simplified writes; ambiguous ones (后, 里, 面, 干, 准) are left out.
    static let simplifiedOnly = Set("线齿侧龈钟备开点这们说话时为过还发让对动关门间问题么吗边应该样头学习种实现产买卖网络软件视频气爱书长张乐图币数据设录选择换复记忆护脸颊冲测试储传")

    private func assertTraditional(_ text: String, _ what: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertFalse(text.isEmpty, what, file: file, line: line)
        let leaks = text.filter { Self.simplifiedOnly.contains($0) }
        XCTAssertTrue(leaks.isEmpty, "\(what): \(text) has Simplified \(leaks)", file: file, line: line)
    }

    func testTaiwanHasItsOwnCopyAndHongKongReadsItWhereItWritesTheSame() {
        XCTAssertNil(CoachLanguage.chineseTraditional.copyFallback)
        XCTAssertEqual(CoachLanguage.chineseHongKong.copyFallback, .chineseTraditional)
        XCTAssertNotNil(WatchCopy.table[.chineseTraditional])
        XCTAssertTrue(BrushCoachCopy.surfaceActionBadge(.outerCheek, lang: .chineseTraditional).headline.contains("牙齦邊緣"))
        XCTAssertNotEqual(BrushCoachCopy.hubStartBrushLabel(for: .chineseTraditional), BrushCoachCopy.hubStartBrushLabel(for: .chinese))
    }

    func testTaiwanCopyHasNoSimplifiedCharacters() {
        let lang = CoachLanguage.chineseTraditional
        var lines: [String] = []
        let sides = BrushCoachCopy.mirrorSideLabels(for: lang)
        lines += [sides.left, sides.right]
        lines += BrushQuadrant.allCases.map { BrushCoachCopy.quadrantLabel($0, lang: lang) }
        for s in BrushSurface.allCases {
            let b = BrushCoachCopy.surfaceActionBadge(s, lang: lang)
            lines += [b.headline, b.angleTag]
        }
        for style in [FlossToolStyle.flossPick, .stringFloss] {
            for step in 0...2 {
                for upper in [true, false] {
                    let f = BrushCoachCopy.flossHeadline(isUpper: upper, style: style, stepIndex: step, lang: lang)
                    lines += [f.archTitle, f.actionBadge]
                }
            }
        }
        lines += [BrushCoachCopy.hubStartBrushLabel(for: lang, rinse: true), BrushCoachCopy.hubStartBrushLabel(for: lang, rinse: false)]
        let a = BrushCoachCopy.actionButtonLabels(for: lang)
        lines += [a.flossJump, a.doneFloss, a.skipFloss]
        let st = BrushCoachCopy.stageStartLabels(lang: lang)
        lines += [st.startFloss, st.startRinse, st.readyFloss, st.readyRinse]
        let m = BrushCoachCopy.mouthwashButtonLabels(didFloss: true, lang: lang)
        lines += [m.rinseJump, m.doneRinse, m.skipRinse]
        for i in 0...2 {
            let h = BrushCoachCopy.mouthwashHeadline(stepIndex: i, lang: lang)
            lines += [h.archTitle, h.actionBadge, h.ruleTag]
        }
        lines += BrushQuadrant.allCases.map { BrushCoachCopy.spokenQuadrantNumber($0, lang: lang) }
        lines += BrushCoachCopy.SpokenStageWord.allCases.map { BrushCoachCopy.spokenStageWord($0, lang: lang) }
        lines += [BrushCoachCopy.gyroSwishStatusLabel(isHandheld: true, lang: lang), BrushCoachCopy.gyroSwishStatusLabel(isHandheld: false, lang: lang)]
        lines += WatchWord.allCases.map { WatchCopy.word($0, lang) }
        lines += WidgetWord.allCases.map { WidgetCopy.word($0, lang) }
        lines.append(WidgetCopy.weekAccessibility(fullBrushes: 3, lang))
        for (i, line) in lines.enumerated() { assertTraditional(line, "line \(i)") }
    }

    func testTaiwanCatalogIsBundledAndTraditional() throws {
        XCTAssertTrue(L10nCatalogs.languageCodes.contains("zh-Hant"))
        let json = try XCTUnwrap(L10nCatalogs.json(for: "zh-Hant"))
        let catalog = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: String])
        XCTAssertGreaterThan(catalog.count, 1200)
        for (key, value) in catalog { assertTraditional(value, key) }
        L10n.setLanguage("zh-Hant")
        defer { L10n.setLanguage("en") }
        XCTAssertEqual(L10n.languageCode, "zh-Hant")
        XCTAssertNotEqual(L10n.t("Tooth Atlas"), "Tooth Atlas")
    }
}
