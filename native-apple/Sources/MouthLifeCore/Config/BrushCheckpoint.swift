import Foundation

/// A brush still inside its 2 minutes is noted on the device every few seconds, so one the app
/// never got to finish (closed, crashed or frozen mid-brush) is still paid at the next launch
/// with the seconds really brushed: as a "good try", or as a full brush when the note was
/// written within the grace of the whole 2 minutes (`countsAsFull`, the rule of a finished stage).
///
/// Only the seconds on the note count. A phone locked mid-brush keeps its time for as long as the
/// app lives (H04, `PacerSessionClock`), but a brush whose app was closed is not assumed to have
/// gone on: at the next launch nothing tells a swipe-away from the system ending the app, and
/// counting the time since the start would turn a swipe and a 2-minute wait into a full brush.
///
/// The watch keeps its own note and offers to resume instead (`WatchController`); its End keeps
/// nothing under `minBrushedSec` either (`WatchRitual.endKeepsNothing`).
///
/// Web twin: `src/config/brushCheckpoint.ts`, the same numbers and rules (the browser and Android
/// keep the same note); `tests/brushCheckpoint.test.ts` matches the cases in `BetaFeedbackTests`.
public enum BrushCheckpoint {
    /// Under this, no note is written: a brush that only got this far and was never finished
    /// earns nothing (a start by mistake). A tap on "Floss ›" is the player's own choice and is
    /// kept whatever the time (`AppCoordinator.skipToFlossNow`).
    public static let minBrushedSec: Double = 20
    /// Seconds between notes while brushing runs.
    public static let intervalSec: Double = 10

    /// Whether brushing has gone on long enough to be worth keeping.
    public static func isWorthKeeping(brushedSec: Double) -> Bool {
        brushedSec.isFinite && brushedSec >= minBrushedSec
    }

    /// Whether the next note is due. Both times are on the session's clock, the one that keeps
    /// counting while the phone sleeps; `nil` means this brush has no note yet. A clock that
    /// stepped backwards (a restart) is due at once.
    public static func isDue(lastWriteClockSec: Double?, nowClockSec: Double) -> Bool {
        guard let last = lastWriteClockSec else { return true }
        return nowClockSec < last || nowClockSec - last >= intervalSec
    }

    /// A direct jump to rinse ends floss at the tap (or at Pause). A Start card already
    /// recorded the last stage that ran, even if floss was skipped and midnight has passed.
    /// Ignore a late tap from another stage.
    public static func endBeforeRinse(
        stage: PacerStage, awaiting: PacerStage?, previousEnd: Date?,
        pausedAt: Date?, now: Date, overflowSec: Double
    ) -> Date? {
        if awaiting == .mouthwashBonus { return previousEnd }
        guard awaiting == nil, stage == .flossBonus else { return nil }
        return pausedAt ?? BrushEndTime.endedAt(now: now, overflowSec: overflowSec)
    }

    /// The rule of a finished brushing stage: within the grace of the whole 2 minutes.
    public static func countsAsFull(brushedSec: Double) -> Bool {
        brushedSec >= GameConfig.brushAlongTotalSec - GameConfig.brushAlongFullBrushGraceSec
    }
}
