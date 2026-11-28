import XCTest
@testable import MouthLifeCore

/// The card a finished brush shows on Home: the toast's own words, laid out as an emoji, a
/// headline and a second line. Twin of tests/brushResultCard.test.ts: the same cases, one for one.
final class BrushResultCardTests: XCTestCase {
    func testTheCardStaysEightSeconds() {
        XCTAssertEqual(BrushResultCard.holdSec, 8)
        XCTAssertEqual(BrushResultCard.separator, " • ")
    }

    func testAGoodTryWithIonsSplitsAtTheBullet() {
        let card = BrushResultCard(text: "🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(card.icon, "🌱")
        XCTAssertEqual(card.headline, "Good try! +12 F⁻")
        XCTAssertEqual(card.detail, "Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(card.text, "🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.")
    }

    func testAMessageWithoutABulletIsAllHeadline() {
        let goodTry = BrushResultCard(text: "🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(goodTry.icon, "🌱")
        XCTAssertEqual(goodTry.headline, "Good try! Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertNil(goodTry.detail)

        let full = BrushResultCard(text: "🦷 Fresh Mint Smooth Bask! +100 F⁻ & +1 Habit Stamp!")
        XCTAssertEqual(full.icon, "🦷")
        XCTAssertEqual(full.headline, "Fresh Mint Smooth Bask! +100 F⁻ & +1 Habit Stamp!")
        XCTAssertNil(full.detail)
    }

    func testTheRinseSeal() {
        let card = BrushResultCard(text: "💜 Fluoride Rinse Seal! +100 F⁻ • Spit out, no water for 30 min!")
        XCTAssertEqual(card.icon, "💜")
        XCTAssertEqual(card.headline, "Fluoride Rinse Seal! +100 F⁻")
        XCTAssertEqual(card.detail, "Spit out, no water for 30 min!")
    }

    func testTranslationsSplitTheSameWay() {
        let zh = BrushResultCard(text: "🌱 不错哦，继续加油！+12 F⁻ • 刷满整整 2 分钟，就能获得习惯印章。")
        XCTAssertEqual(zh.icon, "🌱")
        XCTAssertEqual(zh.headline, "不错哦，继续加油！+12 F⁻")
        XCTAssertEqual(zh.detail, "刷满整整 2 分钟，就能获得习惯印章。")

        let fr = BrushResultCard(text: "💜 Bain de bouche fluoré ! +100 F⁻ • Recrache, pas d'eau pendant 30 min !")
        XCTAssertEqual(fr.icon, "💜")
        XCTAssertEqual(fr.headline, "Bain de bouche fluoré ! +100 F⁻")
        XCTAssertEqual(fr.detail, "Recrache, pas d'eau pendant 30 min !")
    }

    func testOnlyAWordWithoutLettersOrDigitsIsAnIcon() {
        let words = BrushResultCard(text: "Code imported! Your save is updated.")
        XCTAssertNil(words.icon)
        XCTAssertEqual(words.headline, "Code imported! Your save is updated.")
        XCTAssertNil(words.detail)

        let number = BrushResultCard(text: "+12 F⁻ • Brush again tonight")
        XCTAssertNil(number.icon)
        XCTAssertEqual(number.headline, "+12 F⁻")
        XCTAssertEqual(number.detail, "Brush again tonight")

        // an emoji with its variation selector is still one icon
        let watch = BrushResultCard(text: "⌚️ Brushed on Apple Watch!")
        XCTAssertEqual(watch.icon, "⌚️")
        XCTAssertEqual(watch.headline, "Brushed on Apple Watch!")
    }

    func testEdges() {
        let alone = BrushResultCard(text: "🌱")
        XCTAssertNil(alone.icon)
        XCTAssertEqual(alone.headline, "🌱")
        XCTAssertNil(alone.detail)

        let padded = BrushResultCard(text: "  🦷 Done!  ")
        XCTAssertEqual(padded.icon, "🦷")
        XCTAssertEqual(padded.headline, "Done!")
        XCTAssertEqual(padded.text, "🦷 Done!")

        // only the first bullet splits
        let three = BrushResultCard(text: "💜 One • Two • Three")
        XCTAssertEqual(three.headline, "One")
        XCTAssertEqual(three.detail, "Two • Three")

        // a bullet at the very end is no break
        let trailing = BrushResultCard(text: "🌱 Good try! • ")
        XCTAssertEqual(trailing.headline, "Good try! •")
        XCTAssertNil(trailing.detail)

        let empty = BrushResultCard(text: "")
        XCTAssertNil(empty.icon)
        XCTAssertEqual(empty.headline, "")
        XCTAssertNil(empty.detail)
    }

    /// A short watch brush: the phone's "Good try" words with the watch in front (native only).
    func testAShortWatchBrushKeepsThePhoneWordsBehindTheWatch() {
        let card = BrushResultCard(text: "🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.").withIcon("⌚")
        XCTAssertEqual(card.icon, "⌚")
        XCTAssertEqual(card.headline, "Good try! +12 F⁻")
        XCTAssertEqual(card.detail, "Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(card.text, "⌚ Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.")

        let plain = BrushResultCard(text: "🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.").withIcon("⌚")
        XCTAssertEqual(plain.icon, "⌚")
        XCTAssertEqual(plain.headline, "Good try! Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertNil(plain.detail)

        // a message that starts with a word gains the icon
        let words = BrushResultCard(text: "Brushed!").withIcon("⌚")
        XCTAssertEqual(words.icon, "⌚")
        XCTAssertEqual(words.headline, "Brushed!")
    }

    /// Every language keeps the emoji in front and the " • ", so the card needs no new text.
    func testEveryLanguageKeepsTheEmojiAndTheBreak() {
        defer { L10n.setLanguage("en") }
        for code in ["en"] + L10nCatalogs.languageCodes {
            L10n.setLanguage(code)
            let split = [
                ("🌱", L10n.t("🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.")),
                ("💜", L10n.t("💜 Fluoride Rinse Seal! +100 F⁻ • Spit out, no water for 30 min!")),
            ]
            for (icon, text) in split {
                let card = BrushResultCard(text: text)
                XCTAssertEqual(card.icon, icon, "\(code): \(text)")
                XCTAssertNotNil(card.detail, "\(code): \(text)")
                XCTAssertTrue(card.headline.contains("+"), "\(code): \(text)")
            }
            let whole = [
                ("🌱", L10n.t("🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.")),
                ("🦷", L10n.t("🦷 Fresh Mint Smooth Bask! +100 F⁻ & +1 Habit Stamp!")),
            ]
            for (icon, text) in whole {
                let card = BrushResultCard(text: text)
                XCTAssertEqual(card.icon, icon, "\(code): \(text)")
                XCTAssertFalse(card.headline.isEmpty, "\(code): \(text)")
            }
        }
    }
}
