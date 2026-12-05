import AVFoundation
import MouthLifeCore

/// The coach's few spoken words on the watch, kept to one word per change: "Brush" when the brush
/// starts, the quarter numbers ("Two" ... "Four") as the phone counts them, then "Floss", "Rinse" and
/// "Done" (the phone's own words, in the coach's eight languages). The screen and the taps carry
/// everything else.
@MainActor
final class WatchVoice: NSObject, AVSpeechSynthesizerDelegate {
    private let synth = AVSpeechSynthesizer()
    /// Called when a word has been spoken (or cut off): the song's audio may be let go then.
    var onQuiet: () -> Void = {}

    /// A word is being spoken: the watch's audio session must stay on until it ends.
    var isSpeaking: Bool { synth.isSpeaking }

    override init() {
        super.init()
        synth.delegate = self
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in self.onQuiet() }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in self.onQuiet() }
    }

    func say(_ text: String, _ lang: CoachLanguage) {
        let utterance = AVSpeechUtterance(string: text)
        // the exact region (zh-TW, zh-HK, ...); a near voice only if the watch has none, Cantonese
        // never standing in for Mandarin before another Mandarin voice (`CoachVoiceMatch`)
        let voices = AVSpeechSynthesisVoice.speechVoices()
        utterance.voice = AVSpeechSynthesisVoice(language: lang.bcp47VoiceCode)
            ?? CoachVoiceMatch.bestIndex(voices.map { (language: $0.language, quality: $0.quality.rawValue) }, for: lang)
                .map { voices[$0] }
        utterance.volume = 1
        synth.stopSpeaking(at: .immediate)
        synth.speak(utterance)
    }

    func stop() {
        synth.stopSpeaking(at: .immediate)
    }
}
