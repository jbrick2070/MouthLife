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
}
