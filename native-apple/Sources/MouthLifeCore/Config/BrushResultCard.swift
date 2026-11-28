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
        return BrushResultCard(text: "\(newIcon) \(words)")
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
