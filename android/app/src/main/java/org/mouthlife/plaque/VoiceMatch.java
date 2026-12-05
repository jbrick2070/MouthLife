package org.mouthlife.plaque;

/**
 * How well a text-to-speech voice fits the coach's wanted voice tag; 0 = never use it. Twin of
 * {@code voiceScore} in src/engine/audio/VoiceCoach.ts (and {@code CoachVoiceMatch} in the Apple app).
 * The exact locale is best. For Chinese the order is deliberate: Mandarin wanted (zh-CN, zh-TW) -> the
 * other Mandarin voice, and a Cantonese voice only as a last resort; Cantonese wanted (zh-HK) ->
 * another Cantonese voice (Android names them yue-HK), then Taiwan Mandarin, then Mainland Mandarin.
 * Tags are lower case with hyphens.
 */
final class VoiceMatch {
    private VoiceMatch() {}

    private static final int NONE = 0;
    private static final int MANDARIN = 1;
    private static final int CANTONESE = 2;

    private static int chineseSpeech(String[] parts) {
        String primary = parts[0];
        if (primary.equals("yue")) return CANTONESE;
        if (primary.equals("cmn")) return MANDARIN;
        if (!primary.equals("zh")) return NONE;
        for (String p : parts) {
            if (p.equals("hk") || p.equals("mo") || p.equals("yue")) return CANTONESE;
        }
        return MANDARIN;
    }

    private static String region(String[] parts) {
        for (int i = 1; i < parts.length; i++) {
            if (parts[i].length() == 2) return parts[i];
        }
        return "";
    }

    static int score(String voiceTag, String want) {
        if (voiceTag.equals(want)) return 5;
        String[] v = voiceTag.split("-");
        String[] w = want.split("-");
        int wantChinese = chineseSpeech(w);
        if (wantChinese != NONE) {
            int voiceChinese = chineseSpeech(v);
            if (voiceChinese == NONE) return 0;
            if (voiceChinese == wantChinese) return region(v).equals(region(w)) ? 4 : 3;
            if (wantChinese == CANTONESE) return region(v).equals("tw") ? 2 : 1;
            return 1;
        }
        return v[0].equals(w[0]) ? 1 : 0;
    }
}
