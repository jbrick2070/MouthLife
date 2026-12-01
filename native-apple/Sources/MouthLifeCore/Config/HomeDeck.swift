import Foundation

/// Home's two actions, brushing first (the owner, 28 November, on a real iPhone: "Can we make it
/// bigger than Toronto? I want to emphasize brushing."). The 2-Minute Brush is the big mint button;
/// the city's Dive sits under it as a smaller outlined one. Where there is room for both side by
/// side (a phone on its side, iPad, a Mac window), Brush takes two thirds of the row.
///
/// Web twin: `src/config/homeDeck.ts`; `tests/homeDeck.test.ts` has the same cases as
/// `HomeDeckTests`.
public enum HomeDeck {
    /// The brush button's least height, in points (CSS pixels on the web).
    public static let brushMinHeight: Double = 64
    /// The city button's least height: still an easy tap.
    public static let cityMinHeight: Double = 48
    /// The brush button's timer icon and its two lines.
    public static let brushIconSize: Double = 20
    public static let brushHeadlineSize: Double = 20
    public static let brushDetailSize: Double = 13
    /// The city button's name and its campaign count ("1/5").
    public static let cityNameSize: Double = 16
    public static let cityCountSize: Double = 12
    /// Brush and the city side by side once the two buttons together have this much width (after
    /// the gap between them and, on the web, the More button); stacked below it.
    public static let sideBySideMinWidth: Double = 480
    /// Side by side, Brush is twice as wide as the city.
    public static let brushShare: Double = 2.0 / 3.0

    /// Whether the two buttons go side by side, given the width they share.
    public static func isSideBySide(buttonsWidth: Double) -> Bool {
        buttonsWidth.isFinite && buttonsWidth >= sideBySideMinWidth
    }

    /// Side by side: the brush's and the city's widths out of the width they share.
    public static func sideBySideWidths(buttonsWidth: Double) -> (brush: Double, city: Double) {
        let total = max(0, buttonsWidth)
        let brush = (total * brushShare).rounded(.down)
        return (brush, total - brush)
    }

    /// Where the label's first line ends: the bullet (" • ") of the Latin scripts and Korean, the
    /// katakana middle dot of Japanese ("・"), the middle dot of Chinese and Korean ("·").
    public static let labelSeparators: Set<Character> = ["•", "・", "·"]

    /// The brush button's two lines, from its existing translated label split at its first
    /// separator: "2-Min Brush" over "Floss" (or "Floss • Rinse" with the rinse on). Nothing new to
    /// translate. A label without a separator is all headline.
    public static func brushLabelLines(_ label: String) -> (headline: String, detail: String?) {
        let whole = label.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let sep = whole.firstIndex(where: { labelSeparators.contains($0) }) else {
            return (whole, nil)
        }
        let head = whole[..<sep].trimmingCharacters(in: .whitespacesAndNewlines)
        let tail = whole[whole.index(after: sep)...].trimmingCharacters(in: .whitespacesAndNewlines)
        guard !head.isEmpty, !tail.isEmpty else { return (whole, nil) }
        return (head, tail)
    }
}
