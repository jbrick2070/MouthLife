import {
  COACH_LANGUAGE_INFO,
  detectCoachLanguage,
  isCoachLanguage,
  type CoachLanguage,
} from '../../config/brushCoach';
import {
  getNativeLocalTtsLanguages,
  isNativeApp,
  onNativeTtsReady,
  onNativeTtsUtterance,
  speakNativeTts,
  stopNativeTts,
} from '../nativePlatform';
import { notifyPacerPrefsChanged } from '../persistence/pacerPrefs';

const ENABLED_KEY = 'mouthlife.voiceCoach.enabled';
const LANGUAGE_KEY = 'mouthlife.voiceCoach.language';

function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the choice simply lasts for this visit.
  }
}

/**
 * If the browser never says a cue has ended, the music comes back up this long after the cue began
 * (a cue is one word). The native app uses the same 5.5 seconds.
 */
export const VOICE_DUCK_RELEASE_MS = 5500;

type ChineseSpeech = 'mandarin' | 'cantonese';

/**
 * Which Chinese a voice (or a wanted voice tag) speaks: Cantonese for yue and for Hong Kong and
 * Macau (zh-HK, zh-MO, zh-Hant-HK), Mandarin for every other zh or cmn tag; null for other languages.
 */
function chineseSpeechOf(tag: string): ChineseSpeech | null {
  const parts = tag.split('-');
  const primary = parts[0];
  if (primary === 'yue') return 'cantonese';
  if (primary === 'cmn') return 'mandarin';
  if (primary !== 'zh') return null;
  return parts.includes('hk') || parts.includes('mo') || parts.includes('yue') ? 'cantonese' : 'mandarin';
}

/** The region subtag of a tag ("zh-hant-tw" -> "tw"), or "". */
const regionOf = (tag: string): string => tag.split('-').slice(1).find((p) => p.length === 2) ?? '';

/**
 * How well a voice fits the wanted tag; 0 = not at all. The exact locale is best. For Chinese the
 * order is deliberate (native twin: `CoachVoiceMatch.tier`): Mandarin wanted -> the other Mandarin
 * voice, and a Cantonese voice only as a last resort; Cantonese wanted -> another Cantonese voice,
 * then Taiwan Mandarin (it reads the same Traditional text), then Mainland Mandarin.
 */
function voiceScore(voiceTag: string, want: string): number {
  if (voiceTag === want) return 5;
  const wantChinese = chineseSpeechOf(want);
  if (wantChinese) {
    const voiceChinese = chineseSpeechOf(voiceTag);
    if (!voiceChinese) return 0;
    if (voiceChinese === wantChinese) {
      // zh-CN wanted: cmn-CN is the same voice by another name
      return regionOf(voiceTag) === regionOf(want) ? 4 : 3;
    }
    if (wantChinese === 'cantonese') return regionOf(voiceTag) === 'tw' ? 2 : 1;
    return 1;
  }
  return voiceTag.split('-')[0] === want.split('-')[0] ? 1 : 0;
}

/**
 * Pick the voice that best fits a BCP-47 tag: exact locale first, then the same language (for
 * Chinese, see `voiceScore`). Only a voice the browser marks as local is ever picked. Any other
 * voice is spoken by a server, which would be sent the coach's words, and the game promises that
 * everything stays on this device. Returns -1 when no local voice fits: the coach then says nothing.
 */
export function pickVoice(
  voices: readonly Pick<SpeechSynthesisVoice, 'lang' | 'localService'>[],
  bcp47: string
): number {
  const norm = (tag: string): string => tag.toLowerCase().replace(/_/g, '-');
  const want = norm(bcp47);
  let best = -1;
  let bestScore = 0;
  voices.forEach((v, i) => {
    // Not marked local (false, or not marked at all): never used, however well it fits.
    if (v.localService !== true) return;
    const score = voiceScore(norm(v.lang || ''), want);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/**
 * Hands-free spoken brushing coach built on the browser's Web Speech API.
 * Silent where speech synthesis is missing, and where no voice on the device speaks the chosen
 * language. Preferences live outside the save (same choice as the native app, which keeps them in
 * UserDefaults).
 */
export class VoiceCoach {
  private enabled: boolean;
  private language: CoachLanguage;
  /**
   * The cue being spoken, held here until it ends. A browser can drop a cue that nothing holds on
   * to before it has finished, and then never says that it ended.
   */
  private current: SpeechSynthesisUtterance | null = null;
  /** Brings the music back up if the end of the cue is never reported. */
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  /** On-device BCP-47 tags reported by Android TextToSpeech (strictly offline voices). */
  private nativeLocalLanguages: string[] = [];
  /** Currently playing native TTS utterance id (null when idle). */
  private nativeUtteranceId: string | null = null;
  private nativeUtteranceSeq = 0;
  /** Called with true while a cue is being spoken, so music can duck under it. */
  onSpeakingChanged: ((speaking: boolean) => void) | null = null;
  /** Called after the language changes. The whole game uses this one language setting. */
  onLanguageChanged: ((language: CoachLanguage) => void) | null = null;
  /** The game's sound settings: speech is silent when muted and follows the effects volume (0..1). */
  soundLevel: (() => number) | null = null;

  constructor() {
    this.enabled = readPref(ENABLED_KEY) !== '0';
    const stored = readPref(LANGUAGE_KEY);
    this.language = isCoachLanguage(stored)
      ? stored
      : detectCoachLanguage(typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []);
    if (isNativeApp()) {
      onNativeTtsReady((languages) => {
        this.nativeLocalLanguages = languages;
      });
      onNativeTtsUtterance(({ utteranceId }) => {
        this.settleNative(utteranceId);
      });
      void getNativeLocalTtsLanguages().then(({ ready, languages }) => {
        if (ready) this.nativeLocalLanguages = languages;
      });
    } else {
      // Voices load asynchronously in Chromium; touching the list early warms it up.
      this.synth()?.getVoices();
    }
  }

  private synth(): SpeechSynthesis | null {
    return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
  }

  isSupported(): boolean {
    return isNativeApp() || this.synth() !== null;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    const changed = this.enabled !== enabled;
    this.enabled = enabled;
    writePref(ENABLED_KEY, enabled ? '1' : '0');
    if (!enabled) this.stop();
    if (changed) notifyPacerPrefsChanged();
  }

  getLanguage(): CoachLanguage {
    return this.language;
  }

  setLanguage(language: CoachLanguage): void {
    this.language = language;
    writePref(LANGUAGE_KEY, language);
    this.onLanguageChanged?.(language);
  }

  /** True when a voice on this device speaks the current language (false = the coach stays silent). */
  hasVoiceForLanguage(): boolean {
    const bcp47 = COACH_LANGUAGE_INFO[this.language].bcp47VoiceCode;
    if (isNativeApp()) {
      return (
        pickVoice(
          this.nativeLocalLanguages.map((lang) => ({ lang, localService: true })),
          bcp47
        ) >= 0
      );
    }
    const synth = this.synth();
    if (!synth) return false;
    return pickVoice(synth.getVoices(), bcp47) >= 0;
  }

  /** Speak one cue now, replacing any cue still being spoken. */
  speak(text: string): void {
    const level = this.soundLevel ? this.soundLevel() : 1;
    if (!this.enabled || !text || level <= 0.001) return;
    const bcp47 = COACH_LANGUAGE_INFO[this.language].bcp47VoiceCode;

    if (isNativeApp()) {
      if (!this.hasVoiceForLanguage()) return;
      const utteranceId = `ml_${++this.nativeUtteranceSeq}`;
      this.clearReleaseTimer();
      this.nativeUtteranceId = utteranceId;
      this.releaseTimer = setTimeout(() => this.settleNative(utteranceId), VOICE_DUCK_RELEASE_MS);
      this.onSpeakingChanged?.(true);
      void speakNativeTts({
        text,
        lang: bcp47,
        volume: Math.min(1, Math.max(0, level)),
        rate: 1.0,
        pitch: 1.03,
        utteranceId,
      }).then(({ spoken }) => {
        if (!spoken) this.settleNative(utteranceId);
      });
      return;
    }

    const synth = this.synth();
    if (!synth) return;
    const voices = synth.getVoices();
    const idx = pickVoice(voices, bcp47);
    // No voice on this device for the language: say nothing (the pacer's sounds still play). A cue
    // sent with only a language would let the browser choose the voice, and it may choose one that
    // is not on the device.
    if (idx < 0) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = Math.min(1, Math.max(0, level));
    utterance.lang = bcp47;
    utterance.voice = voices[idx];
    utterance.rate = 1.0;
    utterance.pitch = 1.03;

    const finish = (): void => this.settle(utterance);
    utterance.onend = finish;
    utterance.onerror = finish;

    synth.cancel();
    // A cue is spoken only while the ritual runs: if speech was left paused (Pause, then Home or a
    // jump to the next stage), resume it, or this and every later cue would wait silently (M07).
    synth.resume();
    this.clearReleaseTimer();
    this.current = utterance;
    // The end of a cue is not always reported (the system can cut speech off without a word). The
    // music must never stay lowered for that, so it comes back up by itself after a while.
    this.releaseTimer = setTimeout(finish, VOICE_DUCK_RELEASE_MS);
    this.onSpeakingChanged?.(true);
    synth.speak(utterance);
  }

  /** A cue ended, failed, or ran out of time: let go of it and bring the music back up. */
  private settle(utterance: SpeechSynthesisUtterance): void {
    // An earlier cue that a newer one replaced: the newer cue still keeps the music down.
    if (this.current !== utterance) return;
    this.current = null;
    this.clearReleaseTimer();
    this.onSpeakingChanged?.(false);
  }

  private settleNative(utteranceId: string): void {
    if (this.nativeUtteranceId !== utteranceId) return;
    this.nativeUtteranceId = null;
    this.clearReleaseTimer();
    this.onSpeakingChanged?.(false);
  }

  private clearReleaseTimer(): void {
    if (this.releaseTimer === null) return;
    clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
  }

  pause(): void {
    if (isNativeApp()) {
      stopNativeTts();
      if (this.nativeUtteranceId !== null) this.settleNative(this.nativeUtteranceId);
      return;
    }
    this.synth()?.pause();
  }

  resume(): void {
    if (isNativeApp()) return;
    this.synth()?.resume();
  }

  stop(): void {
    if (isNativeApp()) {
      stopNativeTts();
      this.clearReleaseTimer();
      if (this.nativeUtteranceId !== null) {
        this.nativeUtteranceId = null;
        this.onSpeakingChanged?.(false);
      }
      return;
    }
    const synth = this.synth();
    synth?.cancel();
    // Leaving a paused ritual must not leave speech paused for the next one (M07).
    synth?.resume();
    this.clearReleaseTimer();
    if (this.current) {
      this.current = null;
      this.onSpeakingChanged?.(false);
    }
  }
}
