import Foundation

/// The brush log ("This week") and the grown-up brush reminders: which days had brushes, and when to
/// give a gentle nudge. Pure, and the same rules as the web edition (src/config/brushDays.ts).
/// Never a scolding: a missed day is simply an empty day.
public enum BrushDays {
    /// Full 2-minute brushes a day that count toward the goal (morning and evening).
    public static let goalPerDay = 2
    /// How many days ahead reminders are scheduled (refreshed whenever the app opens). A family
    /// that stops opening the app is still reminded for this long. Two a day makes at most 60
    /// waiting notifications; the system keeps only 64 for an app, so this can never be more than 32.
    public static let daysAhead = 30
    /// 07:30 and 19:30, in minutes after midnight.
    public static let defaultMorning = 7 * 60 + 30
    public static let defaultEvening = 19 * 60 + 30

    public struct Day: Equatable, Sendable {
        public let dateKey: String
        public let date: Date
        /// Full 2-minute brushes, at most the goal.
        public let full: Int
        /// Shorter brushes ("good try").
        public let tries: Int
        public let isToday: Bool
    }

    public enum Slot: String, CaseIterable, Sendable {
        case morning, evening

        /// The words of the reminder (English key; the app shows it in the chosen language).
        public var text: String {
            switch self {
            case .morning: return "Time to brush! 🦷"
            case .evening: return "Time to brush before bed! 🌙"
            }
        }
    }

    /// The last `days` days, oldest first, today last.
    public static func week(_ slots: [String: DailySlotLog], today: Date = Date(), days: Int = 7, calendar: Calendar = .current) -> [Day] {
        let start = calendar.startOfDay(for: today)
        return (0..<days).reversed().map { back in
            let date = calendar.date(byAdding: .day, value: -back, to: start) ?? start
            let key = HabitBank.localDateKey(for: date, calendar: calendar)
            let slot = slots[key]
            return Day(
                dateKey: key,
                date: date,
                full: min(goalPerDay, max(0, slot?.fullRewards ?? 0)),
                tries: max(0, slot?.tips ?? 0),
                isToday: back == 0
            )
        }
    }

    /// Full brushes in those days (each day counts up to the goal).
    public static func count(_ week: [Day]) -> Int { week.reduce(0) { $0 + $1.full } }

    /// A full brush before this hour belongs to the night before (the tooth's day starts then too);
    /// an early morning time ends the night sooner (`nightEndMinutes`).
    public static let dayStartHour = ToothMood.dayStartHour
    /// How many full-brush times the device keeps for `countedToday`.
    public static let brushTimesKept = 6

    /// Where the night ends, in minutes after midnight: 5 AM, or an hour before a morning time set
    /// early enough that its own brush would otherwise count as the night's.
    public static func nightEndMinutes(morning: Int) -> Int {
        max(0, min(dayStartHour * 60, morning - 60))
    }

    /// `date` as this device's clock showed it, kept as if it were UTC. Brush times are stored so:
    /// a brush made in the morning stays a morning brush of that date after the time zone changes.
    /// Web twin: `wallClockMs`.
    public static func wallTime(_ date: Date, calendar: Calendar = .current) -> Date {
        date.addingTimeInterval(TimeInterval(calendar.timeZone.secondsFromGMT(for: date)))
    }

    /// Today's full brushes as the reminders and the Today widget's line count them: a brush made
    /// in the night (`nightEndMinutes`) counts for its date in the log and the rewards, but not
    /// here, so a brush just past midnight does not cancel the morning's reminder (the owner's
    /// decision, 29 November). `fullToday` is the save's count for today; `fullBrushTimes` are when
    /// this device's recent full brushes ended, as wall times (`wallTime`). A brush this device
    /// never timed (a Sync Code carries counts only) counts only as far as the save's count goes,
    /// so after a night brush here it may still be asked for. Web twin: `brushesCountedToday`.
    public static func countedToday(fullToday: Int, fullBrushTimes: [Date], now: Date = Date(), morning: Int = defaultMorning, calendar: Calendar = .current) -> Int {
        var wall = calendar
        wall.timeZone = TimeZone(secondsFromGMT: 0) ?? calendar.timeZone
        let todayKey = HabitBank.localDateKey(for: now, calendar: calendar)
        let today = fullBrushTimes.filter { HabitBank.localDateKey(for: $0, calendar: wall) == todayKey }
        let nightEnd = nightEndMinutes(morning: morning)
        let night = today.filter { wall.component(.hour, from: $0) * 60 + wall.component(.minute, from: $0) < nightEnd }.count
        // the save counts at most the goal, so a third brush shows only in the times
        return min(goalPerDay, max(0, fullToday - night, today.count - night))
    }

    /// The wall time kept for `countedToday`: when the brushing ended. `paidAt` is the day the brush
    /// is paid for; one brushed on an earlier day (floss ran over midnight, or a very late payment,
    /// which counts as now) is a night brush of the paid day. Web twin: `reminderTimeMs`.
    public static func reminderTime(brushedAt: Date, paidAt: Date, calendar: Calendar = .current) -> Date {
        if calendar.isDate(brushedAt, inSameDayAs: paidAt) { return wallTime(brushedAt, calendar: calendar) }
        // in the paid day's first minute, each brush at its own second, so that two stay two
        let own = max(0, brushedAt.timeIntervalSince1970.truncatingRemainder(dividingBy: 60))
        return wallTime(calendar.startOfDay(for: paidAt).addingTimeInterval(own), calendar: calendar)
    }

    /// `times` with `date` added: the newest `brushTimesKept`, each once, oldest first.
    public static func addingBrushTime(_ date: Date, to times: [Date]) -> [Date] {
        Array(Set(times + [date]).sorted().suffix(brushTimesKept))
    }

    /// Whether today's reminder at this slot is still wanted: the morning one only if nothing is
    /// brushed yet today, the evening one only while today's brushes are not all done.
    public static func wanted(_ slot: Slot, fullToday: Int) -> Bool {
        slot == .morning ? fullToday < 1 : fullToday < goalPerDay
    }

    /// The reminders to schedule from `now`: each morning and evening for the next days, leaving out
    /// today's when the time has passed or that brush is already done.
    /// The grown-up's two times in order. Settings lets them be set either way round; the earlier
    /// one is the morning brush and the later one the evening brush, for the reminders and the
    /// Today widget alike (M19).
    public static func orderedTimes(morning: Int, evening: Int) -> (morning: Int, evening: Int) {
        (min(morning, evening), max(morning, evening))
    }

    public static func plan(now: Date, morning: Int, evening: Int, fullToday: Int, days: Int = daysAhead, calendar: Calendar = .current) -> [(at: Date, slot: Slot)] {
        let (morning, evening) = orderedTimes(morning: morning, evening: evening)
        let start = calendar.startOfDay(for: now)
        var out: [(at: Date, slot: Slot)] = []
        for day in 0..<days {
            guard let dayStart = calendar.date(byAdding: .day, value: day, to: start) else { continue }
            for slot in Slot.allCases {
                let minutes = slot == .morning ? morning : evening
                guard let at = calendar.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: dayStart),
                      at > now else { continue }
                if day == 0 && !wanted(slot, fullToday: fullToday) { continue }
                out.append((at, slot))
            }
        }
        return out
    }
}
