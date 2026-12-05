import Foundation

/// Words only the Wear OS watch needs (docs/wearos-plan.md §2, §3.1, §3.4), in the coach's ten
/// languages. Kept here, beside `WatchCopy`, so Swift stays the one source of every watch word: the
/// fixture generator (`WatchFixtureTests`) writes both tables into `tests/fixtures/watchRitual.json`,
/// and `scripts/wear-copy.mjs` turns that into the Wear OS app's table. The Apple Watch does not
/// use these; words both watches share (such as A0's "Sent") belong in `WatchCopy`.
public enum WearWord: String, CaseIterable, Sendable {
    /// The Done screen while the brush waits for the phone (Apple: "Sending to iPhone").
    case sendingToPhone
    /// Ready, when a phone is in reach but MouthLife is not on it (§3.1).
    case installOnPhone
    /// Ready, above the reward from the last brush the phone paid ("Last brush: +N F⁻", §3.4).
    case lastBrush
}

public enum WearCopy {
    public static func word(_ w: WearWord, _ lang: CoachLanguage) -> String {
        lang.value(w, in: table) ?? table[.english]![w]!
    }

    /// A language may list only the words it writes differently: Hong Kong reads Taiwan's row
    /// (`CoachLanguage.copyFallback`), and today writes all three words as Taiwan does.
    static let table: [CoachLanguage: [WearWord: String]] = [
        .english: [.sendingToPhone: "Sending to phone", .installOnPhone: "Install MouthLife on your phone", .lastBrush: "Last brush"],
        .spanish: [.sendingToPhone: "Enviando al teléfono", .installOnPhone: "Instala MouthLife en tu teléfono", .lastBrush: "Último cepillado"],
        .french: [.sendingToPhone: "Envoi au téléphone", .installOnPhone: "Installe MouthLife sur ton téléphone", .lastBrush: "Dernier brossage"],
        .japanese: [.sendingToPhone: "スマホに送信中", .installOnPhone: "スマホに MouthLife をインストール", .lastBrush: "前回の歯磨き"],
        .chinese: [.sendingToPhone: "正在发送到手机", .installOnPhone: "请在手机上安装 MouthLife", .lastBrush: "上次刷牙"],
        .chineseTraditional: [.sendingToPhone: "正在傳送到手機", .installOnPhone: "請在手機上安裝 MouthLife", .lastBrush: "上次刷牙"],
        .korean: [.sendingToPhone: "휴대폰으로 보내는 중", .installOnPhone: "휴대폰에 MouthLife를 설치하세요", .lastBrush: "지난 양치"],
        .portuguese: [.sendingToPhone: "Enviando ao celular", .installOnPhone: "Instale o MouthLife no celular", .lastBrush: "Última escovação"],
        .german: [.sendingToPhone: "Wird ans Handy gesendet", .installOnPhone: "Installiere MouthLife auf deinem Handy", .lastBrush: "Letztes Putzen"],
    ]
}
