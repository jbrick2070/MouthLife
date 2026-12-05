import Foundation

/// Supported spoken & visual coaching languages for MouthLife's hands-free Brush-Along and UI.
/// Auto-detects the player's device locale on first launch and supports instant 1-tap switching.
///
/// Chinese comes three ways (owner, 4 December 2026): `zh` is Simplified (the raw value it always
/// had, so saved choices keep working), `zh-Hant` is Traditional as written in Taiwan, `zh-HK` is
/// Traditional as written in Hong Kong and Macau, spoken in Cantonese. The language is kept in
/// UserDefaults beside the save, never inside the ML2: Sync Code.
public enum CoachLanguage: String, Codable, CaseIterable, Equatable, Sendable, Identifiable {
    case english = "en"
    case spanish = "es"
    case french = "fr"
    case japanese = "ja"
    case chinese = "zh"
    case chineseTraditional = "zh-Hant"
    case chineseHongKong = "zh-HK"
    case korean = "ko"
    case portuguese = "pt"
    case german = "de"

    public var id: String { rawValue }

    public var bcp47VoiceCode: String {
        switch self {
        case .english: return "en-US"
        case .spanish: return "es-MX"
        case .french: return "fr-CA"
        case .japanese: return "ja-JP"
        case .chinese: return "zh-CN"
        case .chineseTraditional: return "zh-TW"
        case .chineseHongKong: return "zh-HK"
        case .korean: return "ko-KR"
        case .portuguese: return "pt-BR"
        case .german: return "de-DE"
        }
    }

    /// The compact code on the brush screen's language pill.
    public var shortCode: String {
        switch self {
        case .chinese: return "简体"
        case .chineseTraditional: return "繁體·台"
        case .chineseHongKong: return "繁體·港"
        default: return rawValue.uppercased()
        }
    }

    /// No flag for any Chinese entry: the name says which one it is.
    public var flagEmoji: String {
        switch self {
        case .english: return "🇺🇸"
        case .spanish: return "🇪🇸"
        case .french: return "🇫🇷"
        case .japanese: return "🇯🇵"
        case .chinese, .chineseTraditional, .chineseHongKong: return ""
        case .korean: return "🇰🇷"
        case .portuguese: return "🇧🇷"
        case .german: return "🇩🇪"
        }
    }

    public var nativeName: String {
        switch self {
        case .english: return "English"
        case .spanish: return "Español"
        case .french: return "Français"
        case .japanese: return "日本語"
        case .chinese: return "简体中文"
        case .chineseTraditional: return "繁體中文（台灣）"
        case .chineseHongKong: return "繁體中文（香港）"
        case .korean: return "한국어"
        case .portuguese: return "Português"
        case .german: return "Deutsch"
        }
    }

    /// A language picker's entry: the flag and the name, or the name alone where there is no flag.
    public var menuLabel: String {
        flagEmoji.isEmpty ? nativeName : "\(flagEmoji) \(nativeName)"
    }

    /// Where a copy table without a row of this language reads instead: Hong Kong writes what Taiwan
    /// writes unless it has its own row (web twin: `COPY_FALLBACK` in brushCoach.ts).
    public var copyFallback: CoachLanguage? {
        switch self {
        case .chineseHongKong: return .chineseTraditional
        default: return nil
        }
    }

    /// This language's row of a copy table, or the row its `copyFallback` chain reaches.
    public func row<T>(in table: [CoachLanguage: T]) -> T? {
        var at: CoachLanguage? = self
        while let lang = at {
            if let hit = table[lang] { return hit }
            at = lang.copyFallback
        }
        return nil
    }

    /// One entry of a per-language word table, following the `copyFallback` chain word by word, so
    /// a language may list only the words it says differently.
    public func value<Key: Hashable, Value>(_ key: Key, in table: [CoachLanguage: [Key: Value]]) -> Value? {
        var at: CoachLanguage? = self
        while let lang = at {
            if let hit = table[lang]?[key] { return hit }
            at = lang.copyFallback
        }
        return nil
    }

    /// The typesetting language the app's root view sets, so the system font draws the Han glyphs
    /// of the chosen Chinese (the same character differs between Simplified, Taiwan and Hong Kong),
    /// whatever the device's own language is. `nil`: leave the system's choice.
    public var typesettingLanguageIdentifier: String? {
        switch self {
        case .chinese: return "zh-Hans"
        case .chineseTraditional: return "zh-Hant"
        case .chineseHongKong: return "zh-Hant-HK"
        default: return nil
        }
    }

    /// Which Chinese a language tag asks for: the script decides first (Hans or Hant), then the
    /// region (Hong Kong and Macau: zh-HK; Taiwan: zh-Hant; anywhere else: Simplified). Cantonese
    /// (`yue`) is zh-HK. `nil` for a tag that is not Chinese. Web twin: `chineseVariantOf`.
    public static func chineseVariant(forTag tag: String) -> CoachLanguage? {
        let parts = tag.lowercased().replacingOccurrences(of: "_", with: "-").split(separator: "-").map(String.init)
        guard let primary = parts.first, ["zh", "yue", "cmn"].contains(primary) else { return nil }
        let rest = parts.dropFirst()
        let script = rest.first { $0.count == 4 }
        let region = rest.first { $0.count == 2 || ($0.count == 3 && $0.allSatisfy(\.isNumber)) }
        if script == "hans" { return .chinese }
        if primary == "yue" || region == "hk" || region == "mo" { return .chineseHongKong }
        if script == "hant" || region == "tw" { return .chineseTraditional }
        return .chinese
    }

    public static func detectSystemDefault(preferredLanguages: [String] = Locale.preferredLanguages) -> CoachLanguage {
        for tag in preferredLanguages {
            if let chinese = chineseVariant(forTag: tag) { return chinese }
            let primary = tag.lowercased().replacingOccurrences(of: "_", with: "-")
                .split(separator: "-").first.map(String.init) ?? ""
            switch primary {
            case "es": return .spanish
            case "fr": return .french
            case "ja": return .japanese
            case "ko": return .korean
            case "pt": return .portuguese
            case "de": return .german
            case "en": return .english
            default: continue
            }
        }
        return .english
    }
}

/// How well a system voice fits a coach language, kept apart from AVFoundation so it can be tested.
/// The exact region wins; for Chinese the kind of speech comes next (Mandarin or Cantonese), and a
/// voice's quality only decides inside a tier, so an enhanced Cantonese or Taiwan voice never beats
/// the default voice of the region asked for. Web twin: `voiceScore` in VoiceCoach.ts.
public enum CoachVoiceMatch {
    private enum ChineseSpeech { case mandarin, cantonese }

    private static func parts(_ tag: String) -> [String] {
        tag.lowercased().replacingOccurrences(of: "_", with: "-").split(separator: "-").map(String.init)
    }

    private static func chineseSpeech(_ p: [String]) -> ChineseSpeech? {
        switch p.first {
        case "yue": return .cantonese
        case "cmn": return .mandarin
        case "zh": return p.contains("hk") || p.contains("mo") || p.contains("yue") ? .cantonese : .mandarin
        default: return nil
        }
    }

    private static func region(_ p: [String]) -> String {
        p.dropFirst().first { $0.count == 2 } ?? ""
    }

    /// 0 = never use this voice for the language; higher is better.
    public static func tier(voiceLanguage: String, for lang: CoachLanguage) -> Int {
        let voice = parts(voiceLanguage)
        let want = parts(lang.bcp47VoiceCode)
        if voice == want { return 5 }
        if let wantSpeech = chineseSpeech(want) {
            guard let voiceSpeech = chineseSpeech(voice) else { return 0 }
            if voiceSpeech == wantSpeech { return region(voice) == region(want) ? 4 : 3 }
            // Cantonese wanted: Taiwan Mandarin reads the same Traditional text, so it comes first
            if wantSpeech == .cantonese { return region(voice) == "tw" ? 2 : 1 }
            return 1
        }
        return voice.first == want.first ? 1 : 0
    }

    /// Index of the best voice among (language, quality) pairs: the tier first, then the quality.
    public static func bestIndex(_ voices: [(language: String, quality: Int)], for lang: CoachLanguage) -> Int? {
        var best: (index: Int, tier: Int, quality: Int)?
        for (i, v) in voices.enumerated() {
            let t = tier(voiceLanguage: v.language, for: lang)
            guard t > 0 else { continue }
            if let b = best, (b.tier, b.quality) >= (t, v.quality) { continue }
            best = (i, t, v.quality)
        }
        return best?.index
    }
}

/// Canonical body-locked quadrant (`0..3`), independent of camera transforms.
/// In Bathroom Mirror View: `patientRight` (`Q1`, `Q4`) is on **screen-right**, and `patientLeft` (`Q2`, `Q3`) is on **screen-left**.
public enum BrushQuadrant: Int, CaseIterable, Codable, Sendable {
    case upperRight = 0
    case upperLeft = 1
    case lowerLeft = 2
    case lowerRight = 3

    public var isUpper: Bool {
        self == .upperRight || self == .upperLeft
    }

    public var isPatientRight: Bool {
        self == .upperRight || self == .lowerRight
    }
}

/// Canonical tooth surface (`0..2`) within each 30-second quadrant.
public enum BrushSurface: Int, CaseIterable, Codable, Sendable {
    case outerCheek = 0
    case chewingGrooves = 1
    case innerTongue = 2
}

/// Single authoritative timeline snapshot driving the 2D Mirror Arch Compass, 3D SceneKit/Metal shaders,
/// 3-second musical anticipation chimes, and multilingual spoken voice cues in lockstep.
public struct BrushPhaseState: Equatable, Sendable {
    public let stage: PacerStage
    public var inFlossBonus: Bool { stage == .flossBonus }
    public var inMouthwashBonus: Bool { stage == .mouthwashBonus }
    public let quadrant: BrushQuadrant
    public let surface: BrushSurface
    public let phaseIndex12: Int
    public let phaseElapsedSec: Double
    public let phaseDurationSec: Double
    /// `3`, `2`, or `1` during the final 3 seconds before the next surface/arch/completion transition; `nil` otherwise.
    public let countdownPip: Int?
    /// `0...1` smooth pulse ramp during the final `0.85s` before switching surfaces or quadrants (or `0...1` rinse seal progress in mouthwash bonus).
    public let preEcho01: Float
    /// Next quadrant (`0..3`) when a quadrant boundary is within `0.85s`, otherwise `-1`.
    public let upcomingQuadrantIndex: Int
    /// Bitmask (`0...15`) of quadrants already completed (`0b1111` = all 4 crystal-clean during Floss & Mouthwash Bonus).
    public let completedQuadrantsMask: Int
    public let flossIsUpper: Bool
    public let flossContactIndex: Int
    /// `0` = saw-glide past contact, `1` = lean onto wall A, `2` = lean onto wall B & lift.
    public let flossStepIndex: Int
    /// `0` = Pour 10 mL & Swish Cheek-to-Cheek, `1` = Pump Between All 26 Gaps, `2` = Final Swish & Prepare to Spit (No Water 30m).
    public let mouthwashStepIndex: Int
    /// `0...1` overall Purple Total Care Fluoride Rinse progress for progressive Fluorapatite crystal sealing.
    public let mouthwashProgress01: Float

    public static func evaluate(
        elapsedSec: Double,
        inFlossBonus: Bool
    ) -> BrushPhaseState {
        evaluate(elapsedSec: elapsedSec, stage: inFlossBonus ? .flossBonus : .brushing)
    }

    public static func evaluate(
        elapsedSec: Double,
        stage: PacerStage,
        mouthwashDurationSec: Double = GameConfig.brushAlongMouthwashBonusSec
    ) -> BrushPhaseState {
        switch stage {
        case .mouthwashBonus:
            let mwStart = GameConfig.brushAlongTotalSec + GameConfig.brushAlongFlossBonusSec
            let mwTotal = max(6.0, mouthwashDurationSec)
            let mwElapsed = min(mwTotal - 0.001, max(0.0, elapsedSec - mwStart))
            let prog01 = Float(min(1.0, max(0.0, mwElapsed / mwTotal)))
            let subDur = mwTotal / 3.0
            let stepIdx = min(2, max(0, Int(floor(mwElapsed / subDur))))
            let subElapsed = mwElapsed - Double(stepIdx) * subDur
            let remInSub = max(0.0, subDur - subElapsed)
            let pip: Int? = (remInSub <= 3.0 && remInSub > 0.05) ? max(1, min(3, Int(ceil(remInSub)))) : nil

            // Alternate active mirror side pulse left/right smoothly for compass landmark balance
            let sloshRight = sin(mwElapsed * 2.4) >= 0
            let activeQuad: BrushQuadrant = sloshRight ? .upperRight : .upperLeft

            return BrushPhaseState(
                stage: .mouthwashBonus,
                quadrant: activeQuad,
                surface: .outerCheek,
                phaseIndex12: 14 + stepIdx,
                phaseElapsedSec: subElapsed,
                phaseDurationSec: subDur,
                countdownPip: pip,
                preEcho01: prog01,
                upcomingQuadrantIndex: -1,
                completedQuadrantsMask: 0b1111,
                flossIsUpper: true,
                flossContactIndex: 0,
                flossStepIndex: 0,
                mouthwashStepIndex: stepIdx,
                mouthwashProgress01: prog01
            )

        case .flossBonus:
            let flossElapsed = max(0.0, elapsedSec - GameConfig.brushAlongTotalSec)
            let bonusTotal = max(2.0, GameConfig.brushAlongFlossBonusSec)
            let halfDur = bonusTotal * 0.5
            let isUpper = flossElapsed < halfDur
            let archElapsed = isUpper ? flossElapsed : min(halfDur, flossElapsed - halfDur)
            let halfNorm = min(0.999, max(0.0, archElapsed / halfDur))
            let contactProg = min(12.999, max(0.0, halfNorm * 13.0))
            let cIdx = min(12, max(0, Int(floor(contactProg))))
            let gapFrac = contactProg - Double(cIdx)
            let stepIdx: Int
            if gapFrac < 0.30 {
                stepIdx = 0
            } else if gapFrac < 0.65 {
                stepIdx = 1
            } else {
                stepIdx = 2
            }

            let remInHalf = max(0.0, halfDur - archElapsed)
            let pip: Int? = (remInHalf <= 3.0 && remInHalf > 0.05) ? max(1, min(3, Int(ceil(remInHalf)))) : nil
            let preEcho: Float = remInHalf < 0.85 ? Float(min(1.0, max(0.0, (0.85 - remInHalf) / 0.85))) : 0.0

            // Mirror-Right (`cIdx < 6`) -> Q1/Q4; Mirror-Left (`cIdx >= 6`) -> Q2/Q3
            let activeQuad: BrushQuadrant
            if isUpper {
                activeQuad = cIdx < 6 ? .upperRight : .upperLeft
            } else {
                activeQuad = cIdx < 6 ? .lowerRight : .lowerLeft
            }

            return BrushPhaseState(
                stage: .flossBonus,
                quadrant: activeQuad,
                surface: .outerCheek,
                phaseIndex12: isUpper ? 12 : 13,
                phaseElapsedSec: archElapsed,
                phaseDurationSec: halfDur,
                countdownPip: pip,
                preEcho01: preEcho,
                upcomingQuadrantIndex: -1,
                completedQuadrantsMask: 0b1111,
                flossIsUpper: isUpper,
                flossContactIndex: cIdx,
                flossStepIndex: stepIdx,
                mouthwashStepIndex: 0,
                mouthwashProgress01: 0
            )

        case .brushing:
            let clamped = min(GameConfig.brushAlongTotalSec - 0.001, max(0.0, elapsedSec))
            let qRaw = min(3, max(0, Int(clamped / 30.0)))
            let qElapsed = clamped - Double(qRaw) * 30.0
            let sRaw = min(2, max(0, Int(qElapsed / 10.0)))
            let sElapsed = qElapsed - Double(sRaw) * 10.0
            let remSurface = max(0.0, 10.0 - sElapsed)

            let pip: Int? = (remSurface <= 3.0 && remSurface > 0.05) ? max(1, min(3, Int(ceil(remSurface)))) : nil
            let preEcho: Float = remSurface < 0.85 ? Float(min(1.0, max(0.0, (0.85 - remSurface) / 0.85))) : 0.0
            let upcomingQuad: Int = (sRaw == 2 && remSurface < 0.85 && qRaw < 3) ? (qRaw + 1) : -1

            var completedMask = 0
            for i in 0..<qRaw {
                completedMask |= (1 << i)
            }

            return BrushPhaseState(
                stage: .brushing,
                quadrant: BrushQuadrant(rawValue: qRaw) ?? .upperRight,
                surface: BrushSurface(rawValue: sRaw) ?? .outerCheek,
                phaseIndex12: qRaw * 3 + sRaw,
                phaseElapsedSec: sElapsed,
                phaseDurationSec: 10.0,
                countdownPip: pip,
                preEcho01: preEcho,
                upcomingQuadrantIndex: upcomingQuad,
                completedQuadrantsMask: completedMask,
                flossIsUpper: true,
                flossContactIndex: 0,
                flossStepIndex: 0,
                mouthwashStepIndex: 0,
                mouthwashProgress01: 0
            )
        }
    }
}

/// Glanceable 3-foot visual headlines (zero paragraph reading!) + a minimal spoken script (numbers and single words) across 8 languages.
public enum BrushCoachCopy {

    // MARK: - Mirror Compass Side Labels

    public static func mirrorSideLabels(for lang: CoachLanguage) -> (left: String, right: String) {
        switch lang {
        case .english: return ("LEFT", "RIGHT")
        case .spanish: return ("IZQ", "DER")
        case .french: return ("GAUCHE", "DROITE")
        case .japanese: return ("左", "右")
        case .chinese: return ("左", "右")
        case .chineseTraditional, .chineseHongKong: return ("左", "右")
        case .korean: return ("왼쪽", "오른쪽")
        case .portuguese: return ("ESQ", "DIR")
        case .german: return ("LINKS", "RECHTS")
        }
    }

    // MARK: - Giant 3-Foot Glanceable Headlines

    public static func quadrantLabel(_ q: BrushQuadrant, lang: CoachLanguage) -> String {
        switch (lang, q) {
        case (.english, .upperRight): return "TOP RIGHT"
        case (.english, .upperLeft): return "TOP LEFT"
        case (.english, .lowerLeft): return "BOTTOM LEFT"
        case (.english, .lowerRight): return "BOTTOM RIGHT"

        case (.spanish, .upperRight): return "ARRIBA DERECHA"
        case (.spanish, .upperLeft): return "ARRIBA IZQUIERDA"
        case (.spanish, .lowerLeft): return "ABAJO IZQUIERDA"
        case (.spanish, .lowerRight): return "ABAJO DERECHA"

        case (.french, .upperRight): return "EN HAUT À DROITE"
        case (.french, .upperLeft): return "EN HAUT À GAUCHE"
        case (.french, .lowerLeft): return "EN BAS À GAUCHE"
        case (.french, .lowerRight): return "EN BAS À DROITE"

        case (.japanese, .upperRight): return "右上"
        case (.japanese, .upperLeft): return "左上"
        case (.japanese, .lowerLeft): return "左下"
        case (.japanese, .lowerRight): return "右下"

        case (.chinese, .upperRight): return "右上"
        case (.chineseTraditional, .upperRight), (.chineseHongKong, .upperRight): return "右上"
        case (.chinese, .upperLeft): return "左上"
        case (.chineseTraditional, .upperLeft), (.chineseHongKong, .upperLeft): return "左上"
        case (.chinese, .lowerLeft): return "左下"
        case (.chineseTraditional, .lowerLeft), (.chineseHongKong, .lowerLeft): return "左下"
        case (.chinese, .lowerRight): return "右下"
        case (.chineseTraditional, .lowerRight), (.chineseHongKong, .lowerRight): return "右下"

        case (.korean, .upperRight): return "오른쪽 위"
        case (.korean, .upperLeft): return "왼쪽 위"
        case (.korean, .lowerLeft): return "왼쪽 아래"
        case (.korean, .lowerRight): return "오른쪽 아래"

        case (.portuguese, .upperRight): return "CIMA DIREITA"
        case (.portuguese, .upperLeft): return "CIMA ESQUERDA"
        case (.portuguese, .lowerLeft): return "BAIXO ESQUERDA"
        case (.portuguese, .lowerRight): return "BAIXO DIREITA"

        case (.german, .upperRight): return "OBEN RECHTS"
        case (.german, .upperLeft): return "OBEN LINKS"
        case (.german, .lowerLeft): return "UNTEN LINKS"
        case (.german, .lowerRight): return "UNTEN RECHTS"
        }
    }

    public static func surfaceActionBadge(_ s: BrushSurface, lang: CoachLanguage) -> (headline: String, angleTag: String) {
        switch (lang, s) {
        case (.english, .outerCheek): return ("OUTSIDE • GUMLINE", "45° ANGLE")
        case (.english, .chewingGrooves): return ("CHEWING GROOVES", "SHORT STROKES")
        case (.english, .innerTongue): return ("INSIDE • TILT FRONT", "UP & DOWN")

        case (.spanish, .outerCheek): return ("AFUERA • ENCÍA", "ÁNGULO 45°")
        case (.spanish, .chewingGrooves): return ("CARAS DE MASTICAR", "PLANO")
        case (.spanish, .innerTongue): return ("ADENTRO • VERTICAL", "PUNTA 90°")

        case (.french, .outerCheek): return ("EXTÉRIEUR • GENCIVE", "ANGLE 45°")
        case (.french, .chewingGrooves): return ("DESSUS • SILLONS", "À PLAT")
        case (.french, .innerTongue): return ("INTÉRIEUR • VERTICAL", "VERTICAL 90°")

        case (.japanese, .outerCheek): return ("外側 • 歯ぐき", "斜め45°")
        case (.japanese, .chewingGrooves): return ("かみ合わせの溝", "水平")
        case (.japanese, .innerTongue): return ("内側 • 前歯は縦", "縦磨き")

        case (.chinese, .outerCheek): return ("外侧 • 牙龈线", "45°斜角")
        case (.chineseTraditional, .outerCheek), (.chineseHongKong, .outerCheek): return ("外側 • 牙齦邊緣", "45°斜角")
        case (.chinese, .chewingGrooves): return ("咬合面沟槽", "平刷")
        case (.chineseTraditional, .chewingGrooves), (.chineseHongKong, .chewingGrooves): return ("咬合面溝槽", "來回平刷")
        case (.chinese, .innerTongue): return ("内侧 • 前牙竖刷", "竖立刷头")
        case (.chineseTraditional, .innerTongue), (.chineseHongKong, .innerTongue): return ("內側 • 前牙直刷", "直立刷頭")

        case (.korean, .outerCheek): return ("바깥쪽 • 잇몸선", "45° 각도")
        case (.korean, .chewingGrooves): return ("씹는 면 홈", "수평")
        case (.korean, .innerTongue): return ("안쪽 • 앞니 세우기", "수직 칫솔질")

        case (.portuguese, .outerCheek): return ("FORA • GENGIVA", "ÂNGULO 45°")
        case (.portuguese, .chewingGrooves): return ("TOPO • SULCOS", "PLANO")
        case (.portuguese, .innerTongue): return ("DENTRO • VERTICAL", "PONTA 90°")

        case (.german, .outerCheek): return ("AUSSEN • ZAHNFLEISCH", "45° WINKEL")
        case (.german, .chewingGrooves): return ("KAUFLÄCHEN", "FLACH")
        case (.german, .innerTongue): return ("INNEN • HOCHKANT", "VERTIKAL")
        }
    }

    public static func flossHeadline(isUpper: Bool, style: FlossToolStyle, stepIndex: Int, lang: CoachLanguage) -> (archTitle: String, actionBadge: String) {
        let usePick = (style == .flossPick)
        switch lang {
        case .english:
            let arch = isUpper ? "FLOSS PICK • TOP TEETH" : "FLOSS PICK • BOTTOM TEETH"
            let silk = isUpper ? "STRING FLOSS • TOP TEETH" : "STRING FLOSS • BOTTOM TEETH"
            let step: String
            if !usePick {
                step = "HUG BOTH SIDES IN A C-CURVE"
            } else if stepIndex == 0 {
                step = "WIGGLE GENTLY IN (DON'T SNAP)"
            } else if stepIndex == 1 {
                step = "LEAN RIGHT • HUG TOOTH WALL"
            } else {
                step = "LEAN LEFT • HUG OTHER WALL"
            }
            return (usePick ? arch : silk, step)

        case .spanish:
            let arch = isUpper ? "HILO DENTAL • DIENTES ARRIBA" : "HILO DENTAL • DIENTES ABAJO"
            let step = stepIndex == 0 ? "DESLIZA SUAVE SIN GOLPEAR" : "INCLINA A CADA LADO DEL DIENTE"
            if !usePick { return (isUpper ? "HILO DENTAL • DIENTES ARRIBA" : "HILO DENTAL • DIENTES ABAJO", "ABRAZA CADA LADO EN FORMA DE C") }
            return (arch, step)

        case .french:
            let arch = isUpper ? "PORTE-FIL • DENTS DU HAUT" : "PORTE-FIL • DENTS DU BAS"
            let step = stepIndex == 0 ? "GLISSEZ DOUCEMENT" : "INCLINEZ SUR CHAQUE PAROI"
            if !usePick { return (isUpper ? "FIL DENTAIRE • DENTS DU HAUT" : "FIL DENTAIRE • DENTS DU BAS", "ENTOUREZ CHAQUE DENT EN C") }
            return (arch, step)

        case .japanese:
            let arch = isUpper ? "フロスピック • 上の歯" : "フロスピック • 下の歯"
            let step = stepIndex == 0 ? "やさしく前後にスライド" : "左右の歯に沿わせる"
            if !usePick { return (isUpper ? "デンタルフロス • 上の歯" : "デンタルフロス • 下の歯", "Cの形で両側の歯を包む") }
            return (arch, step)

        case .chinese:
            let arch = isUpper ? "牙线棒 • 上排牙齿" : "牙线棒 • 下排牙齿"
            let step = stepIndex == 0 ? "轻轻锯动滑入牙缝" : "左右倾斜贴紧两侧牙面"
            if !usePick { return (isUpper ? "牙线 • 上排牙齿" : "牙线 • 下排牙齿", "绕成C形贴紧两侧牙面") }
            return (arch, step)

        case .chineseTraditional, .chineseHongKong:
            let arch = isUpper ? "牙線棒 • 上排牙齒" : "牙線棒 • 下排牙齒"
            let step = stepIndex == 0 ? "輕輕來回滑入牙縫" : "左右傾斜貼緊兩側牙面"
            if !usePick { return (isUpper ? "牙線 • 上排牙齒" : "牙線 • 下排牙齒", "繞成C形貼緊兩側牙面") }
            return (arch, step)

        case .korean:
            let arch = isUpper ? "치실 픽 • 윗니" : "치실 픽 • 아랫니"
            let step = stepIndex == 0 ? "살살 앞뒤로 미끄러지듯 넣기" : "양쪽 치아 벽에 기대어 쓸기"
            if !usePick { return (isUpper ? "치실 • 윗니" : "치실 • 아랫니", "C자 모양으로 양쪽 치아 감싸기") }
            return (arch, step)

        case .portuguese:
            let arch = isUpper ? "FIO COM HASTE • DENTES DE CIMA" : "FIO COM HASTE • DENTES DE BAIXO"
            let step = stepIndex == 0 ? "DESLIZE SUAVE SEM FORÇAR" : "INCLINE NOS DOIS LADOS"
            if !usePick { return (isUpper ? "FIO DENTAL • DENTES DE CIMA" : "FIO DENTAL • DENTES DE BAIXO", "ABRACE OS DOIS LADOS EM C") }
            return (arch, step)

        case .german:
            let arch = isUpper ? "ZAHNSEIDESTICK • OBEN" : "ZAHNSEIDESTICK • UNTEN"
            let step = stepIndex == 0 ? "SANFT HINEINGLEITEN" : "LINKS & RECHTS ANLEHNEN"
            if !usePick { return (isUpper ? "ZAHNSEIDE • OBEN" : "ZAHNSEIDE • UNTEN", "C-FÖRMIG UM JEDEN ZAHN LEGEN") }
            return (arch, step)
        }
    }

    /// Home's brush button. With the rinse step off it
    /// leaves the rinse out, so nobody waits for a rinse that will not come (web twin: the same
    /// strings in `HUB_START_LABEL_NO_RINSE`, src/config/brushCoach.ts).
    public static func hubStartBrushLabel(for lang: CoachLanguage, rinse: Bool = true) -> String {
        if !rinse {
            switch lang {
            case .english: return "2-Min Brush • Floss"
            case .spanish: return "2 min Cepillo • Hilo"
            case .french: return "2 min Brosse • Fil"
            case .japanese: return "2分 歯磨き・フロス"
            case .chinese: return "2分钟 刷牙·牙线"
            case .chineseTraditional, .chineseHongKong: return "2分鐘 刷牙·牙線"
            case .korean: return "2분 양치·치실픽"
            case .portuguese: return "2 min Escova • Fio"
            case .german: return "2 min Putzen • Stick"
            }
        }
        switch lang {
        case .english: return "2-Min Brush • Floss • Rinse"
        case .spanish: return "2 min Cepillo • Hilo • Enjuague"
        case .french: return "2 min Brosse • Fil • Rinçage"
        case .japanese: return "2分 歯磨き・フロス・うがい"
        case .chinese: return "2分钟 刷牙·牙线·漱口水"
        case .chineseTraditional, .chineseHongKong: return "2分鐘 刷牙·牙線·漱口水"
        case .korean: return "2분 양치·치실픽·가글"
        case .portuguese: return "2 min Escova • Fio • Enxaguante"
        case .german: return "2 min Putzen • Stick • Spülung"
        }
    }

    /// With the rinse step off, finishing the floss pays what floss and rinse would (+100).
    public static func actionButtonLabels(for lang: CoachLanguage, rinseStepOff: Bool = false) -> (flossJump: String, doneFloss: String, skipFloss: String) {
        let done = rinseStepOff ? 100 : 75
        switch lang {
        case .english: return ("Floss Pick", "Done (+\(done) F⁻)", "Skip (+50 F⁻)")
        case .spanish: return ("Usar Hilo", "Listo (+\(done) F⁻)", "Saltar (+50 F⁻)")
        case .french: return ("Porte-Fil", "Fini (+\(done) F⁻)", "Passer (+50 F⁻)")
        case .japanese: return ("フロスピック", "完了 (+\(done) F⁻)", "スキップ (+50 F⁻)")
        case .chinese: return ("牙线棒", "完成 (+\(done) F⁻)", "跳过 (+50 F⁻)")
        case .chineseTraditional, .chineseHongKong: return ("牙線棒", "完成 (+\(done) F⁻)", "略過 (+50 F⁻)")
        case .korean: return ("치실 픽", "완료 (+\(done) F⁻)", "건너뛰기 (+50 F⁻)")
        case .portuguese: return ("Fio Dental", "Pronto (+\(done) F⁻)", "Pular (+50 F⁻)")
        case .german: return ("Stick-Runde", "Fertig (+\(done) F⁻)", "Weiter (+50 F⁻)")
        }
    }

    /// The Start cards between stages: floss and rinse begin only when tapped. Web twin:
    /// `BrushCoachCopy.stageStartLabels`.
    public static func stageStartLabels(lang: CoachLanguage) -> (startFloss: String, startRinse: String, readyFloss: String, readyRinse: String) {
        switch lang {
        case .english: return ("Start Flossing", "Start Rinse", "READY TO FLOSS?", "READY TO RINSE?")
        case .spanish: return ("Empezar Hilo", "Empezar Enjuague", "¿LISTO PARA EL HILO?", "¿LISTO PARA ENJUAGAR?")
        case .french: return ("Commencer le Fil", "Commencer le Rinçage", "PRÊT POUR LE FIL ?", "PRÊT À RINCER ?")
        case .japanese: return ("フロス開始", "うがい開始", "フロスの準備OK？", "うがいの準備OK？")
        case .chinese: return ("开始用牙线", "开始漱口", "准备好用牙线了吗？", "准备好漱口了吗？")
        case .chineseTraditional, .chineseHongKong: return ("開始用牙線", "開始漱口", "準備好用牙線了嗎？", "準備好漱口了嗎？")
        case .korean: return ("치실 시작", "가글 시작", "치실 준비됐나요?", "가글 준비됐나요?")
        case .portuguese: return ("Começar Fio Dental", "Começar Enxágue", "PRONTO PARA O FIO?", "PRONTO PARA ENXAGUAR?")
        case .german: return ("Stick starten", "Spülung starten", "BEREIT FÜR DEN STICK?", "BEREIT ZUM SPÜLEN?")
        }
    }

    /// "Done (+75 F⁻)" → "Done": after an early tap-through the promised amounts no longer apply.
    public static func withoutIonAmount(_ label: String) -> String {
        guard label.hasSuffix(" F⁻)"), let open = label.range(of: " (+", options: .backwards) else { return label }
        return String(label[..<open.lowerBound])
    }

    public static func mouthwashButtonLabels(didFloss: Bool, lang: CoachLanguage) -> (rinseJump: String, doneRinse: String, skipRinse: String) {
        let fullIons = didFloss ? 100 : 75
        let skipIons = didFloss ? 75 : 50
        switch lang {
        case .english: return ("Fluoride Rinse", "Done (+\(fullIons) F⁻)", "Skip (+\(skipIons) F⁻)")
        case .spanish: return ("Enjuague Flúor", "Listo (+\(fullIons) F⁻)", "Saltar (+\(skipIons) F⁻)")
        case .french: return ("Rinçage Fluor", "Fini (+\(fullIons) F⁻)", "Passer (+\(skipIons) F⁻)")
        case .japanese: return ("フッ素うがい", "完了 (+\(fullIons) F⁻)", "スキップ (+\(skipIons) F⁻)")
        case .chinese: return ("含氟漱口", "完成 (+\(fullIons) F⁻)", "跳过 (+\(skipIons) F⁻)")
        case .chineseTraditional, .chineseHongKong: return ("含氟漱口", "完成 (+\(fullIons) F⁻)", "略過 (+\(skipIons) F⁻)")
        case .korean: return ("불소 가글", "완료 (+\(fullIons) F⁻)", "건너뛰기 (+\(skipIons) F⁻)")
        case .portuguese: return ("Enxaguante Flúor", "Pronto (+\(fullIons) F⁻)", "Pular (+\(skipIons) F⁻)")
        case .german: return ("Fluorid-Spülung", "Fertig (+\(fullIons) F⁻)", "Weiter (+\(skipIons) F⁻)")
        }
    }

    public static func mouthwashHeadline(stepIndex: Int, lang: CoachLanguage) -> (archTitle: String, actionBadge: String, ruleTag: String) {
        switch lang {
        case .english:
            let title = "FLUORIDE RINSE"
            if stepIndex == 0 {
                return (title, "SWISH CHEEK TO CHEEK • 10 mL", "OPTIONAL • AGE 6+")
            } else if stepIndex == 1 {
                return (title, "SWISH BETWEEN YOUR TEETH", "EVERY GAP")
            } else {
                return (title, "FINAL SWISH • DO NOT SWALLOW", "NO WATER 30 min")
            }

        case .spanish:
            let title = "ENJUAGUE CON FLÚOR"
            if stepIndex == 0 {
                return (title, "BUCHES DE MEJILLA A MEJILLA • 10 mL", "OPCIONAL • 6+")
            } else if stepIndex == 1 {
                return (title, "EMPUJA FUERTE ENTRE LOS DIENTES", "26 ESPACIOS")
            } else {
                return (title, "RECTA FINAL • NO TRAGAR", "SIN AGUA 30 min")
            }

        case .french:
            let title = "BAIN DE BOUCHE AU FLUOR"
            if stepIndex == 0 {
                return (title, "RINCEZ D'UNE JOUE À L'AUTRE • 10 mL", "FACULTATIF • 6 ANS+")
            } else if stepIndex == 1 {
                return (title, "FAITES PASSER ENTRE LES DENTS", "26 ESPACES")
            } else {
                return (title, "DERNIER TOUR • NE PAS AVALER", "SANS EAU 30 min")
            }

        case .japanese:
            let title = "フッ素洗口液"
            if stepIndex == 0 {
                return (title, "10mL、左右の頬でブクブク", "任意 • 6歳以上")
            } else if stepIndex == 1 {
                return (title, "歯と歯の間に強く通す", "全26か所")
            } else {
                return (title, "仕上げ • 飲み込まず吐き出す", "30分は飲食しない")
            }

        case .chinese:
            let title = "含氟漱口水"
            if stepIndex == 0 {
                return (title, "10毫升 左右脸颊鼓漱", "可选 • 6岁以上")
            } else if stepIndex == 1 {
                return (title, "用力把液体冲过所有牙缝", "26处牙缝")
            } else {
                return (title, "最后冲刺 • 切勿吞咽", "30分钟禁水食")
            }

        case .chineseTraditional, .chineseHongKong:
            let title = "含氟漱口水"
            if stepIndex == 0 {
                // Hong Kong writes "optional" its own way; the rest as Taiwan does
                return (title, "10毫升 左右臉頰漱口", lang == .chineseHongKong ? "可選 • 6歲以上" : "選用 • 6歲以上")
            } else if stepIndex == 1 {
                return (title, "用力讓漱口水沖過所有牙縫", "26處牙縫")
            } else {
                return (title, "最後漱口 • 請勿吞嚥", "30分鐘內勿飲食")
            }

        case .korean:
            let title = "불소 가글"
            if stepIndex == 0 {
                return (title, "10mL 양볼로 힘차게 가글", "선택 • 6세 이상")
            } else if stepIndex == 1 {
                return (title, "치아 사이사이로 강하게 통과", "26개 틈새")
            } else {
                return (title, "마무리 가글 • 삼키지 마세요", "30분 물·음식 금지")
            }

        case .portuguese:
            let title = "ENXAGUANTE COM FLÚOR"
            if stepIndex == 0 {
                return (title, "BOCHECHE DE LADO A LADO • 10 mL", "OPCIONAL • 6+")
            } else if stepIndex == 1 {
                return (title, "PASSE FORTE ENTRE OS DENTES", "26 ESPAÇOS")
            } else {
                return (title, "RETA FINAL • NÃO ENGULA", "SEM ÁGUA 30 min")
            }

        case .german:
            let title = "FLUORID-MUNDSPÜLUNG"
            if stepIndex == 0 {
                return (title, "KRÄFTIG HIN UND HER SPÜLEN • 10 mL", "OPTIONAL • AB 6 J.")
            } else if stepIndex == 1 {
                return (title, "DURCH DIE ZAHNZWISCHENRÄUME SPÜLEN", "26 LÜCKEN")
            } else {
                return (title, "ENDSPURT • NICHT SCHLUCKEN", "30 min KEIN WASSER")
            }
        }
    }

    // MARK: - Minimal Spoken Cues (a number per quadrant, one word per stage)

    /// The three stage changes the voice names. Everything else is a chime plus the screen.
    public enum SpokenStageWord: CaseIterable, Sendable {
        case floss
        case rinse
        case done
    }

    /// Brushing is a daily ritual, so the voice only counts the four quadrants ("One" ... "Four").
    /// The number matches the step badge beside the on-screen headline, which carries the detail.
    public static func spokenQuadrantNumber(_ quadrant: BrushQuadrant, lang: CoachLanguage) -> String {
        let words: [String]
        switch lang {
        case .english: words = ["One", "Two", "Three", "Four"]
        case .spanish: words = ["Uno", "Dos", "Tres", "Cuatro"]
        case .french: words = ["Un", "Deux", "Trois", "Quatre"]
        case .japanese: words = ["いち。", "に。", "さん。", "よん。"]
        case .chinese, .chineseTraditional, .chineseHongKong: words = ["一。", "二。", "三。", "四。"]
        case .korean: words = ["하나", "둘", "셋", "넷"]
        case .portuguese: words = ["Um", "Dois", "Três", "Quatro"]
        case .german: words = ["Eins", "Zwei", "Drei", "Vier"]
        }
        return words[min(3, max(0, quadrant.rawValue))]
    }

    /// One word when the ritual moves to flossing, to the rinse, or finishes. Hong Kong's are spoken
    /// Cantonese for the Cantonese voice (owner, 4 December 2026); its screen stays written Chinese.
    public static func spokenStageWord(_ word: SpokenStageWord, lang: CoachLanguage) -> String {
        switch (lang, word) {
        case (.english, .floss): return "Floss"
        case (.english, .rinse): return "Rinse"
        case (.english, .done): return "Done"

        case (.spanish, .floss): return "Hilo"
        case (.spanish, .rinse): return "Enjuague"
        case (.spanish, .done): return "Listo"

        case (.french, .floss): return "Fil"
        case (.french, .rinse): return "Rinçage"
        case (.french, .done): return "Terminé"

        case (.japanese, .floss): return "フロス。"
        case (.japanese, .rinse): return "うがい。"
        case (.japanese, .done): return "完了。"

        case (.chinese, .floss): return "牙线。"
        case (.chineseTraditional, .floss): return "牙線。"
        case (.chineseHongKong, .floss): return "用牙線喇。"
        case (.chinese, .rinse): return "漱口。"
        case (.chineseTraditional, .rinse): return "漱口。"
        case (.chineseHongKong, .rinse): return "浪口喇。"
        case (.chinese, .done): return "完成。"
        case (.chineseTraditional, .done): return "完成。"
        case (.chineseHongKong, .done): return "搞掂喇。"

        case (.korean, .floss): return "치실"
        case (.korean, .rinse): return "가글"
        case (.korean, .done): return "완료"

        case (.portuguese, .floss): return "Fio"
        case (.portuguese, .rinse): return "Enxágue"
        case (.portuguese, .done): return "Pronto"

        case (.german, .floss): return "Zahnseide"
        case (.german, .rinse): return "Spülen"
        case (.german, .done): return "Fertig"
        }
    }

    public static func gyroSwishStatusLabel(isHandheld: Bool, lang: CoachLanguage) -> String {
        if isHandheld {
            switch lang {
            case .english: return "TILT TO SWISH"
            case .spanish: return "INCLINA PARA ENJUAGAR"
            case .french: return "INCLINEZ POUR RINCER"
            case .japanese: return "傾けてブクブク"
            case .chinese: return "倾斜手机实时鼓漱"
            case .chineseTraditional, .chineseHongKong: return "傾斜手機即時漱口"
            case .korean: return "기울여서 라이브 가글"
            case .portuguese: return "INCLINE PARA BOCHECHAR"
            case .german: return "NEIGEN ZUM SPÜLEN"
            }
        } else {
            switch lang {
            case .english: return "AUTO • PICK UP TO TILT"
            case .spanish: return "AUTO • TOMA PARA INCLINAR"
            case .french: return "AUTO • PRENEZ POUR INCLINER"
            case .japanese: return "自動 • 手に持つと傾きに連動"
            case .chinese: return "自动 • 拿起手机可倾斜鼓漱"
            case .chineseTraditional, .chineseHongKong: return "自動 • 拿起手機可傾斜漱口"
            case .korean: return "자동 • 폰을 들면 기울기 연동"
            case .portuguese: return "AUTO • PEGUE PARA INCLINAR"
            case .german: return "AUTO • AUFNEHMEN ZUM NEIGEN"
            }
        }
    }
}

// MARK: - 120Hz Gyroscope Counter-vs-Handheld Auto-Detector & Liquid Slosh Physics

public struct GyroSloshSnapshot: Equatable, Sendable {
    public var isHandheld: Bool
    public var handheldBlend01: Float
    /// `-1.0` = Left Cheek, `+1.0` = Right Cheek.
    public var sloshPosition: Float
    public var sloshVelocity: Float
    /// `0...1` forward/back or shake interdental pump intensity.
    public var pumpPulse01: Float
    public var leftCheekCharge01: Float
    public var rightCheekCharge01: Float
    public var swishCount: Int
    /// Drift-compensated `-1...+1` relative handheld tilt for subtle 120Hz wet-enamel specular glint & parallax.
    public var parallaxX: Float
    public var parallaxY: Float
    /// Discrete splash trigger when purple rinse sloshes briskly across the center line.
    public var didTriggerSplash: Bool
    public var splashPan: Float
    public var splashIntensity01: Float

    public static let idle = GyroSloshSnapshot(
        isHandheld: false,
        handheldBlend01: 0,
        sloshPosition: 0,
        sloshVelocity: 0,
        pumpPulse01: 0,
        leftCheekCharge01: 0,
        rightCheekCharge01: 0,
        swishCount: 0,
        parallaxX: 0,
        parallaxY: 0,
        didTriggerSplash: false,
        splashPan: 0,
        splashIntensity01: 0
    )
}

/// Pure deterministic spring-damper liquid slosh & counter-vs-handheld motion classifier.
/// Rests silently at `isHandheld = false` when the phone sits on the bathroom counter, and wakes instantly
/// into 120Hz shallow-water slosh physics + spirit-level feedback the moment the user picks up the phone.
public struct GyroSloshSim: Sendable {
    public private(set) var isHandheld: Bool = false
    public private(set) var handheldBlend01: Float = 0
    public private(set) var sloshPosition: Float = 0
    public private(set) var sloshVelocity: Float = 0
    public private(set) var pumpPulse01: Float = 0
    public private(set) var leftCheekCharge01: Float = 0
    public private(set) var rightCheekCharge01: Float = 0
    public private(set) var swishCount: Int = 0
    public private(set) var parallaxX: Float = 0
    public private(set) var parallaxY: Float = 0

    private var hasSeededReference: Bool = false
    private var refGravityX: Float = 0
    private var refGravityY: Float = -0.7
    private var prevGravityX: Float = 0
    private var prevGravityY: Float = -0.7
    private var lastSplashSide: Int = 0
    private var splashCooldownSec: Float = 0

    public init() {}

    public mutating func resetMouthwashSession() {
        sloshPosition = 0
        sloshVelocity = 0
        pumpPulse01 = 0
        leftCheekCharge01 = 0
        rightCheekCharge01 = 0
        swishCount = 0
        lastSplashSide = 0
        splashCooldownSec = 0
    }

    public mutating func step(
        dt rawDt: Float,
        gravityX: Float,
        gravityY: Float,
        rotationRateMag: Float,
        userAccelX: Float,
        userAccelY: Float,
        sensorAvailable: Bool,
        reducedMotion: Bool
    ) -> GyroSloshSnapshot {
        if !sensorAvailable || reducedMotion {
            isHandheld = false
            handheldBlend01 = 0
            sloshPosition = 0
            sloshVelocity = 0
            pumpPulse01 = 0
            parallaxX = 0
            parallaxY = 0
            return GyroSloshSnapshot(
                isHandheld: false,
                handheldBlend01: 0,
                sloshPosition: 0,
                sloshVelocity: 0,
                pumpPulse01: 0,
                leftCheekCharge01: leftCheekCharge01,
                rightCheekCharge01: rightCheekCharge01,
                swishCount: swishCount,
                parallaxX: 0,
                parallaxY: 0,
                didTriggerSplash: false,
                splashPan: 0,
                splashIntensity01: 0
            )
        }

        let dt = min(0.05, max(0.001, rawDt))
        splashCooldownSec = max(0, splashCooldownSec - dt)

        if !hasSeededReference {
            hasSeededReference = true
            refGravityX = gravityX
            refGravityY = gravityY
            prevGravityX = gravityX
            prevGravityY = gravityY
        }

        // 1. Detect Bathroom Counter (dead-still) vs. Picked Up in Hand (live gyro/gravity variance)
        let gravDelta = hypot(gravityX - prevGravityX, gravityY - prevGravityY) / dt
        prevGravityX = gravityX
        prevGravityY = gravityY

        let activeSignal = rotationRateMag + gravDelta * 0.75 + hypot(userAccelX, userAccelY) * 2.2
        // Natural human hand micro-tremor + tilt is >= 0.09 rad/s; a phone on a counter is < 0.015 rad/s.
        let instantActivity: Float = activeSignal > 0.11 ? min(1.0, (activeSignal - 0.04) * 2.4) : 0.0
        if instantActivity > handheldBlend01 {
            let rise = 1.0 - exp(-9.5 * dt)
            handheldBlend01 += (instantActivity - handheldBlend01) * rise
        } else {
            // Hold handheld mode through brief pauses (~2.2s decay) so holding steady tilted still counts!
            let holdBias: Float = abs(gravityX) > 0.16 ? 0.45 : 0.0
            let target = max(instantActivity, isHandheld ? holdBias : 0.0)
            let decay = 1.0 - exp(-0.75 * dt)
            handheldBlend01 += (target - handheldBlend01) * decay
        }

        if !isHandheld && handheldBlend01 >= 0.36 {
            isHandheld = true
        } else if isHandheld && handheldBlend01 <= 0.15 {
            isHandheld = false
        }

        // 2. Drift-free relative handheld parallax around the user's natural grip angle (for Hub/Cosmic enamel glint)
        let refFollow = 1.0 - exp(-0.42 * dt)
        refGravityX += (gravityX - refGravityX) * refFollow
        refGravityY += (gravityY - refGravityY) * refFollow
        let rawPx = max(-1.0, min(1.0, (gravityX - refGravityX) * 3.8))
        let rawPy = max(-1.0, min(1.0, (gravityY - refGravityY) * 3.8))
        let smoothP = 1.0 - exp(-14.0 * dt)
        parallaxX += (rawPx * handheldBlend01 - parallaxX) * smoothP
        parallaxY += (rawPy * handheldBlend01 - parallaxY) * smoothP

        // 3. Spring-damper shallow-water purple mouthwash slosh (-1 Left Cheek ... +1 Right Cheek)
        let prevPos = sloshPosition
        let targetSlosh = max(-1.0, min(1.0, gravityX * 2.25 + userAccelX * 0.90))
        let accel = (targetSlosh - sloshPosition) * 28.0 - sloshVelocity * 4.4
        sloshVelocity += accel * dt
        sloshPosition = max(-1.0, min(1.0, sloshPosition + sloshVelocity * dt))

        // Forward/back pitch + gentle shake drives interdental pumping pulse
        let pumpDrive = min(1.0, abs(rawPy) * 0.85 + hypot(userAccelX, userAccelY) * 1.45)
        let pumpRate: Float = pumpDrive > pumpPulse01 ? 12.0 : 3.6
        pumpPulse01 += (pumpDrive * handheldBlend01 - pumpPulse01) * (1.0 - exp(-pumpRate * dt))

        var didSplash = false
        var splashPan: Float = 0
        var splashIntensity: Float = 0

        if isHandheld {
            if sloshPosition <= -0.34 {
                leftCheekCharge01 = min(1.0, leftCheekCharge01 + dt * 0.42)
                if lastSplashSide != -1 && splashCooldownSec <= 0 && abs(sloshVelocity) > 0.32 {
                    lastSplashSide = -1
                    swishCount += 1
                    splashCooldownSec = 0.28
                    didSplash = true
                    splashPan = -0.62
                    splashIntensity = min(1.0, 0.42 + abs(sloshVelocity) * 0.25)
                }
            } else if sloshPosition >= 0.34 {
                rightCheekCharge01 = min(1.0, rightCheekCharge01 + dt * 0.42)
                if lastSplashSide != 1 && splashCooldownSec <= 0 && abs(sloshVelocity) > 0.32 {
                    lastSplashSide = 1
                    swishCount += 1
                    splashCooldownSec = 0.28
                    didSplash = true
                    splashPan = 0.62
                    splashIntensity = min(1.0, 0.42 + abs(sloshVelocity) * 0.25)
                }
            } else if (prevPos < 0 && sloshPosition >= 0) || (prevPos > 0 && sloshPosition <= 0) {
                if splashCooldownSec <= 0 && abs(sloshVelocity) > 0.85 {
                    splashCooldownSec = 0.26
                    didSplash = true
                    splashPan = sloshVelocity > 0 ? 0.30 : -0.30
                    splashIntensity = min(1.0, 0.35 + abs(sloshVelocity) * 0.22)
                }
            }
        }

        return GyroSloshSnapshot(
            isHandheld: isHandheld,
            handheldBlend01: handheldBlend01,
            sloshPosition: sloshPosition,
            sloshVelocity: sloshVelocity,
            pumpPulse01: pumpPulse01,
            leftCheekCharge01: leftCheekCharge01,
            rightCheekCharge01: rightCheekCharge01,
            swishCount: swishCount,
            parallaxX: parallaxX,
            parallaxY: parallaxY,
            didTriggerSplash: didSplash,
            splashPan: splashPan,
            splashIntensity01: splashIntensity
        )
    }
}
