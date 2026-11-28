import Foundation

/// What the brush screen is running: the 2-Minute Brush ritual from Home, or a floss on its own.
///
/// The floss-only run has one way in: "Start Flossing" on the card a brush that ended on Home
/// before floss put up (`BrushResultCard.offersFloss`); you can't start with floss, you brush first
/// (the owner, 28 November). It runs the same 45-second guided floss (Pick or String), then the
/// rinse's Start card if a grown-up turned the rinse on. That brush was already paid as a good try,
/// and floss adds nothing to a good try (as after the early "Floss ›"), so the run pays nothing,
/// keeps no note of an unpaid brush (`PendingBrush`), takes no mid-brush checkpoint and puts up no
/// result card. Web twin: `BrushAlongOverlay`'s `flossOnly`.
public enum BrushRun: String, Sendable, CaseIterable {
    case ritual
    case flossOnly

    /// Finishing pays the brush (and records it for Health, the widgets and the reminders).
    public var paysOnFinish: Bool { self == .ritual }
    /// It writes the note of an unpaid brush and its mid-brush checkpoints.
    public var keepsPendingNote: Bool { self == .ritual }

    /// What follows a stage of floss or the rinse.
    public enum Next: Equatable, Sendable {
        /// The rinse waits on its Start card.
        case rinseStartCard
        /// The run is over: Home.
        case finish
    }

    /// Floss ran its 45 seconds: the rinse's Start card when a grown-up turned it on.
    public func afterFlossTimeUp(includeRinse: Bool) -> Next {
        includeRinse ? .rinseStartCard : .finish
    }

    /// Skip on floss: the ritual moves on to the rinse's Start card (when on) or finishes; a floss
    /// on its own goes Home.
    public func afterFlossSkipped(includeRinse: Bool) -> Next {
        self == .ritual && includeRinse ? .rinseStartCard : .finish
    }
}
