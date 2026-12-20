import Foundation

/// What a finished brush says on Home, as a card: bigger than the toast and up for longer (the
/// owner, 28 November, on build 5: the toast was small and gone before a screenshot). The words
/// are the toast's own, already translated; the card only lays them out: the emoji they start
/// with, large in front, then the headline, then the part after " • " as a smaller second line.
/// No new text, so nothing to translate (every language keeps the emoji and the " • ").
///
/// Web twin: `src/config/brushResultCard.ts`; `tests/brushResultCard.test.ts` has the same cases
/// as `BrushResultCardTests`.
public struct BrushResultCard: Equatable, Sendable {
    /// Seconds the card stays up unless tapped away (the toast it replaces stayed 3.2 s).
    public static let holdSec: Double = 8
    /// Where a message splits into its headline and its second line.
    public static let separator = " • "

    /// The whole message, as the toast said it (what VoiceOver reads).
    public let text: String
    /// The emoji in front: the first word, when it has no letters or digits; nil otherwise.
    public let icon: String?
    public let headline: String
    /// What follows the first " • "; nil when there is no break.
    public let detail: String?
    /// The card has a "Start Flossing" button under its words (`afterBrush`): a brush that ended on
    /// Home before floss was ever offered. Only a brush's own card can carry it (any other words make
    /// a card without it), it belongs to that one brush, and it is never stored: the card goes when
    /// tapped, when Home is left or when another brush starts, and nothing brings it back.
    public private(set) var offersFloss = false

    /// A purely visual finish on the card of a rinse that reached zero. The five arrangements
    /// follow the local calendar date, as in dailyRinsePoints on the web. Nothing is saved.
    public private(set) var rinseStars = 0

    public func withTimedRinse(at date: Date = Date(), zone: TimeZone = .current) -> BrushResultCard {
        var card = self
        card.rinseStars = Self.dailyRinseStars(at: date, zone: zone)
        return card
    }

    /// Same arrangement on the watch, even if the results reach the phone much later.
    public static func dailyRinseStars(at date: Date, zone: TimeZone = .current) -> Int {
        let localSeconds = date.timeIntervalSince1970 + Double(zone.secondsFromGMT(for: date))
        let day = Int(floor(localSeconds / 86_400))
        return [6, 8, 5, 10, 7][((day % 5) + 5) % 5]
    }

    /// A finished brush's card. It invites flossing when the brush was a "good try" (stopped before
    /// its 2 minutes) that never reached floss: not after a full brush (floss was already offered on
    /// the brush screen), nor after floss done, started or skipped there.
    /// `endedAt`: when that brush ended. A brush already over for `flossOfferSec` (a watch brush that
    /// reached the phone late) makes a card without the button.
    public static func afterBrush(text: String, fullBrush: Bool, flossDone: Bool, flossStarted: Bool, endedAt: Date, now: Date = Date()) -> BrushResultCard {
        var card = BrushResultCard(text: text)
        card.offersFloss = invitesFloss(fullBrush: fullBrush, flossDone: flossDone, flossStarted: flossStarted)
            && flossOfferOpen(endedAt: endedAt, now: now)
        card.brushEndedAt = card.offersFloss ? endedAt : nil
        return card
    }

    /// When the brush behind a card that offers floss ended; nil for any other card.
    public private(set) var brushEndedAt: Date?

    /// Seconds a card's "Start Flossing" stays on offer after its brush ended: as long as the floss
    /// Start card waits (`GameConfig.brushAlongStageWaitSec`). Past that the card is put away, so a
    /// brush long over (the app left in the background, a watch brush arriving late) cannot start a
    /// floss. Web twin: `BRUSH_RESULT_FLOSS_OFFER_SEC`.
    public static let flossOfferSec: Double = GameConfig.brushAlongStageWaitSec

    /// Whether a brush that ended at `endedAt` may still offer floss at `now` (web twin:
    /// `brushResultFlossOfferOpen`).
    public static func flossOfferOpen(endedAt: Date, now: Date) -> Bool {
        let age = now.timeIntervalSince(endedAt)
        return age >= 0 && age < flossOfferSec
    }

    /// This card's "Start Flossing" can still be used at `now`.
    public func flossOfferStillOpen(now: Date) -> Bool {
        guard offersFloss, let endedAt = brushEndedAt else { return false }
        return Self.flossOfferOpen(endedAt: endedAt, now: now)
    }

    /// The rule behind `afterBrush` (web twin: `brushResultInvitesFloss`).
    public static func invitesFloss(fullBrush: Bool, flossDone: Bool, flossStarted: Bool) -> Bool {
        !fullBrush && !flossDone && !flossStarted
    }

    /// While the card offers floss it stays up until tapped, its button is used or the offer runs
    /// out (`flossOfferSec`), so the invitation is not lost; otherwise `holdSec`.
    public var holdsUntilTapped: Bool { offersFloss }

    public init(text: String) {
        let whole = text.trimmingCharacters(in: .whitespacesAndNewlines)
        self.text = whole
        var rest = whole
        var icon: String?
        if let space = whole.firstIndex(of: " ") {
            let first = String(whole[..<space])
            let after = whole[space...].trimmingCharacters(in: .whitespacesAndNewlines)
            if !first.isEmpty, !after.isEmpty, !Self.hasLetterOrDigit(first) {
                icon = first
                rest = after
            }
        }
        self.icon = icon
        if let sep = rest.range(of: Self.separator) {
            let head = rest[..<sep.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines)
            let tail = rest[sep.upperBound...].trimmingCharacters(in: .whitespacesAndNewlines)
            if !head.isEmpty, !tail.isEmpty {
                headline = head
                detail = tail
                return
            }
        }
        headline = rest
        detail = nil
    }

    /// The same words with another emoji in front: a short brush on the Apple Watch gets the
    /// phone's own "Good try" words, with the watch as its icon (native only: the web has no watch).
    public func withIcon(_ newIcon: String) -> BrushResultCard {
        let words = detail.map { "\(headline)\(Self.separator)\($0)" } ?? headline
        var card = BrushResultCard(text: "\(newIcon) \(words)")
        card.offersFloss = offersFloss
        card.brushEndedAt = brushEndedAt
        return card
    }

    /// Letters and digits by Unicode category (L*, N*), as the web's `[\p{L}\p{N}]`.
    private static func hasLetterOrDigit(_ word: String) -> Bool {
        word.unicodeScalars.contains { scalar in
            switch scalar.properties.generalCategory {
            case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter,
                 .decimalNumber, .letterNumber, .otherNumber:
                return true
            default:
                return false
            }
        }
    }
}
