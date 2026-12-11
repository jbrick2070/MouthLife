package org.mouthlife.plaque;

import static org.junit.Assert.*;

import org.junit.Test;

public class VoiceMatchTest {

    @Test
    public void exactMatchAlwaysWins() {
        assertEquals(5, VoiceMatch.score("en-us", "en-us"));
        assertEquals(5, VoiceMatch.score("zh-hk", "zh-hk"));
        assertEquals(5, VoiceMatch.score("zh-tw", "zh-tw"));
        assertEquals(5, VoiceMatch.score("pt-br", "pt-br"));
    }

    @Test
    public void cantonesePrefersCantoneseThenTaiwanThenMainland() {
        assertEquals(4, VoiceMatch.score("yue-hk", "zh-hk"));
        assertEquals(4, VoiceMatch.score("zh-yue-hk", "zh-hk"));
        assertEquals(3, VoiceMatch.score("zh-mo", "zh-hk"));
        assertEquals(2, VoiceMatch.score("zh-tw", "zh-hk"));
        assertEquals(1, VoiceMatch.score("zh-cn", "zh-hk"));
        assertEquals(0, VoiceMatch.score("ja-jp", "zh-hk"));
    }

    @Test
    public void mandarinPrefersMandarinOverCantonese() {
        assertEquals(4, VoiceMatch.score("cmn-cn", "zh-cn"));
        assertEquals(3, VoiceMatch.score("zh-tw", "zh-cn"));
        assertEquals(3, VoiceMatch.score("zh-cn", "zh-tw"));
        assertEquals(1, VoiceMatch.score("yue-hk", "zh-cn"));
        assertEquals(1, VoiceMatch.score("zh-hk", "zh-tw"));
    }

    @Test
    public void nonChineseMatchesPrimaryLanguageOnly() {
        assertEquals(1, VoiceMatch.score("en-gb", "en-us"));
        assertEquals(1, VoiceMatch.score("es-mx", "es-es"));
        assertEquals(0, VoiceMatch.score("fr-fr", "de-de"));
    }
}
