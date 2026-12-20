import XCTest
@testable import MouthLifeCore

/// The card a finished brush shows on Home: the toast's own words, laid out as an emoji, a
/// headline and a second line. Twin of tests/brushResultCard.test.ts: the same cases, one for one.
final class BrushResultCardTests: XCTestCase {
    func testOnlyTimedRinseDecoratesItsCardByLocalDay() {
        let card = BrushResultCard(text: "Finished")
        let epoch = Date(timeIntervalSince1970: 0)
        let utc = TimeZone(secondsFromGMT: 0)!
        XCTAssertEqual(card.rinseStars, 0)
        for (day, expected) in [6, 8, 5, 10, 7, 6].enumerated() {
            let result = card.withTimedRinse(at: epoch.addingTimeInterval(Double(day * 86_400)), zone: utc)
            XCTAssertEqual(result.rinseStars, expected)
            XCTAssertEqual(result.text, card.text)
        }
        XCTAssertEqual(card.withTimedRinse(at: epoch, zone: TimeZone(secondsFromGMT: -3600)!).rinseStars, 7)
        XCTAssertEqual(card.rinseStars, 0)
    }

    func testTheCardStaysEightSeconds() {
        XCTAssertEqual(BrushResultCard.holdSec, 8)
        XCTAssertEqual(BrushResultCard.separator, " • ")
    }

    func testAGoodTryWithIonsSplitsAtTheBullet() {
        let card = BrushResultCard(text: "🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(card.icon, "🌱")
        XCTAssertEqual(card.headline, "Good try! +12 Fluoride Ions")
        XCTAssertEqual(card.detail, "Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(card.text, "🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.")
    }

    func testAMessageWithoutABulletIsAllHeadline() {
        let goodTry = BrushResultCard(text: "🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(goodTry.icon, "🌱")
        XCTAssertEqual(goodTry.headline, "Good try! Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertNil(goodTry.detail)

        let full = BrushResultCard(text: "🦷 Great job! +100 Fluoride Ions & +1 Habit Stamp!")
        XCTAssertEqual(full.icon, "🦷")
        XCTAssertEqual(full.headline, "Great job! +100 Fluoride Ions & +1 Habit Stamp!")
        XCTAssertNil(full.detail)
    }

    func testTheRinseSeal() {
        let card = BrushResultCard(text: "💜 Rinse done! +100 Fluoride Ions • Spit out and skip water for 30 minutes.")
        XCTAssertEqual(card.icon, "💜")
        XCTAssertEqual(card.headline, "Rinse done! +100 Fluoride Ions")
        XCTAssertEqual(card.detail, "Spit out and skip water for 30 minutes.")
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
        let card = BrushResultCard(text: "🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.").withIcon("⌚")
        XCTAssertEqual(card.icon, "⌚")
        XCTAssertEqual(card.headline, "Good try! +12 Fluoride Ions")
        XCTAssertEqual(card.detail, "Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertEqual(card.text, "⌚ Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.")

        let plain = BrushResultCard(text: "🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.").withIcon("⌚")
        XCTAssertEqual(plain.icon, "⌚")
        XCTAssertEqual(plain.headline, "Good try! Brush the whole 2 minutes to earn a Habit Stamp.")
        XCTAssertNil(plain.detail)

        // a message that starts with a word gains the icon
        let words = BrushResultCard(text: "Brushed!").withIcon("⌚")
        XCTAssertEqual(words.icon, "⌚")
        XCTAssertEqual(words.headline, "Brushed!")
    }

    // MARK: - The floss offer (the owner, 28 November: you brush first; floss comes after)

    /// Only a brush that ended before floss was offered invites flossing: a good try that never
    /// reached floss. Twin of `brushResultInvitesFloss` in tests/brushResultCard.test.ts.
    func testOnlyAGoodTryThatNeverReachedFlossInvitesFlossing() {
        XCTAssertTrue(BrushResultCard.invitesFloss(fullBrush: false, flossDone: false, flossStarted: false))
        // a full brush was offered floss on the brush screen
        XCTAssertFalse(BrushResultCard.invitesFloss(fullBrush: true, flossDone: false, flossStarted: false))
        XCTAssertFalse(BrushResultCard.invitesFloss(fullBrush: true, flossDone: true, flossStarted: true))
        // floss done, or started (the early "Floss ›") and then left or skipped
        XCTAssertFalse(BrushResultCard.invitesFloss(fullBrush: false, flossDone: true, flossStarted: true))
        XCTAssertFalse(BrushResultCard.invitesFloss(fullBrush: false, flossDone: false, flossStarted: true))
        XCTAssertFalse(BrushResultCard.invitesFloss(fullBrush: false, flossDone: true, flossStarted: false))
    }

    /// The offer lives only on a brush's own card: any other words make a card without it, and a
    /// toast is only words.
    func testTheOfferExistsOnlyOnABrushCard() {
        let goodTry = "🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp."
        XCTAssertFalse(BrushResultCard(text: goodTry).offersFloss)
        XCTAssertFalse(BrushResultCard(text: "Code imported! Your save is updated.").offersFloss)

        let invited = BrushResultCard.afterBrush(text: goodTry, fullBrush: false, flossDone: false, flossStarted: false, endedAt: Date())
        XCTAssertTrue(invited.offersFloss)
        XCTAssertTrue(invited.holdsUntilTapped)
        // the words are the same card's
        XCTAssertEqual(invited.headline, BrushResultCard(text: goodTry).headline)
        XCTAssertEqual(invited.detail, BrushResultCard(text: goodTry).detail)

        let full = BrushResultCard.afterBrush(text: "🦷 Great job! +50 Fluoride Ions & +1 Habit Stamp!", fullBrush: true, flossDone: false, flossStarted: false, endedAt: Date())
        XCTAssertFalse(full.offersFloss)
        XCTAssertFalse(full.holdsUntilTapped)
        let flossed = BrushResultCard.afterBrush(text: goodTry, fullBrush: false, flossDone: false, flossStarted: true, endedAt: Date())
        XCTAssertFalse(flossed.offersFloss)
    }

    /// The offer is open as long as the floss Start card waits, and no longer. Twin of
    /// `brushResultFlossOfferOpen` in tests/brushResultCard.test.ts.
    func testTheOfferRunsOutWithTheStartCardsWait() {
        XCTAssertEqual(BrushResultCard.flossOfferSec, GameConfig.brushAlongStageWaitSec)
        XCTAssertEqual(BrushResultCard.flossOfferSec, 600)
        let ended = Date(timeIntervalSince1970: 1_000)
        XCTAssertTrue(BrushResultCard.flossOfferOpen(endedAt: ended, now: ended))
        XCTAssertTrue(BrushResultCard.flossOfferOpen(endedAt: ended, now: ended.addingTimeInterval(599)))
        XCTAssertFalse(BrushResultCard.flossOfferOpen(endedAt: ended, now: ended.addingTimeInterval(600)))
        XCTAssertFalse(BrushResultCard.flossOfferOpen(endedAt: ended, now: ended.addingTimeInterval(3_600)))
        // a clock that went backwards opens nothing
        XCTAssertFalse(BrushResultCard.flossOfferOpen(endedAt: ended, now: ended.addingTimeInterval(-1)))

        let goodTry = "🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp."
        let card = BrushResultCard.afterBrush(text: goodTry, fullBrush: false, flossDone: false, flossStarted: false, endedAt: ended, now: ended.addingTimeInterval(5))
        XCTAssertTrue(card.offersFloss)
        XCTAssertEqual(card.brushEndedAt, ended)
        XCTAssertTrue(card.flossOfferStillOpen(now: ended.addingTimeInterval(599)))
        XCTAssertFalse(card.flossOfferStillOpen(now: ended.addingTimeInterval(600)))
        XCTAssertEqual(card.withIcon("⌚").brushEndedAt, ended)
        // a watch brush that reaches the phone after the offer ran out gets a card without it
        let late = BrushResultCard.afterBrush(text: goodTry, fullBrush: false, flossDone: false, flossStarted: false, endedAt: ended, now: ended.addingTimeInterval(700))
        XCTAssertFalse(late.offersFloss)
        XCTAssertNil(late.brushEndedAt)
        XCTAssertFalse(late.holdsUntilTapped)
        // a card that never offered floss has nothing to keep open
        XCTAssertFalse(BrushResultCard(text: goodTry).flossOfferStillOpen(now: ended))
    }

    /// A short watch brush shown on the phone keeps its offer behind the watch's icon.
    func testAShortWatchBrushKeepsItsOffer() {
        let goodTry = "🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp."
        let invited = BrushResultCard.afterBrush(text: goodTry, fullBrush: false, flossDone: false, flossStarted: false, endedAt: Date()).withIcon("⌚")
        XCTAssertEqual(invited.icon, "⌚")
        XCTAssertTrue(invited.offersFloss)
        XCTAssertFalse(BrushResultCard(text: goodTry).withIcon("⌚").offersFloss)
    }

    /// Every language keeps the emoji in front and the " • ", so the card needs no new text.
    func testEveryLanguageKeepsTheEmojiAndTheBreak() {
        defer { L10n.setLanguage("en") }
        for code in ["en"] + L10nCatalogs.languageCodes {
            L10n.setLanguage(code)
            let split = [
                ("🌱", L10n.t("🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.")),
                ("💜", L10n.t("💜 Rinse done! +100 Fluoride Ions • Spit out and skip water for 30 minutes.")),
            ]
            for (icon, text) in split {
                let card = BrushResultCard(text: text)
                XCTAssertEqual(card.icon, icon, "\(code): \(text)")
                XCTAssertNotNil(card.detail, "\(code): \(text)")
                XCTAssertTrue(card.headline.contains("+"), "\(code): \(text)")
            }
            let whole = [
                ("🌱", L10n.t("🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.")),
                ("🦷", L10n.t("🦷 Great job! +100 Fluoride Ions & +1 Habit Stamp!")),
            ]
            for (icon, text) in whole {
                let card = BrushResultCard(text: text)
                XCTAssertEqual(card.icon, icon, "\(code): \(text)")
                XCTAssertFalse(card.headline.isEmpty, "\(code): \(text)")
            }
        }
    }
}
