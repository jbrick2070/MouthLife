package org.mouthlife.plaque.wear.ui

import org.mouthlife.plaque.wear.ritual.CoachLanguage

/**
 * Chinese words kept whole when a line wraps (W3d). Chinese puts no spaces between words, so
 * Android's line breaker may break between any two characters: "請在手機上安 / 裝 MouthLife" split
 * 安裝 ("install") across two lines. Every word of two or more characters in the watch's Chinese
 * copy (zh, zh-Hant, zh-HK) is listed here; each is drawn with a word joiner (U+2060, no width, no
 * ink) between its characters, so a line breaks only between words. The words mean what the copy
 * table says; nothing here changes them. Japanese is left as it is (its own phrase breaking).
 *
 * `ChineseWordsTest` fails when the copy gains a Chinese word that is not listed here.
 */
internal object ChineseWords {
    /** The word joiner: no line break on either side of it, drawn as nothing. */
    const val JOIN = '⁠'

    /** The languages written in Chinese characters without spaces between words. */
    fun isChinese(lang: CoachLanguage): Boolean =
        lang == CoachLanguage.CHINESE || lang == CoachLanguage.ZH_HANT || lang == CoachLanguage.ZH_HK

    /**
     * The words of the watch's drawn Chinese copy, Simplified and Traditional (WatchCopyTable's
     * watch words, Wear words and quarter headlines). A phrase that reads as one unit on a watch
     * ("做得不错", "下一步", "漱一漱") is one word here.
     */
    val words: Set<String> = setOf(
        // all clean, good try
        "干干净净", "乾乾淨淨", "做得不错", "做得好", "很棒",
        // the mouth
        "牙缝", "牙縫", "上排", "下排", "咬合面", "内侧", "內側", "外侧", "外側",
        "右上", "左上", "左下", "右下",
        // the stages and their steps
        "刷牙", "牙线", "牙線", "漱口", "漱一漱", "最后", "最後", "一次", "吐出来", "吐出來",
        // the buttons
        "开始", "開始", "暂停", "暫停", "继续", "繼續", "下一步", "跳过", "略過", "结束", "結束",
        "完成", "更多", "点一下", "點一下",
        // the reward and the status lines
        "习惯", "習慣", "印章", "氟离子", "氟離子", "已存", "手表", "手錶", "正在", "发送", "傳送",
        "手机", "手機", "安装", "安裝", "上次",
    )

    private val longest = words.maxOf { it.length }

    /**
     * Where the listed words are in [text], left to right, longest first at each place (index
     * ranges into [text]; characters between them are words of one character, or not Chinese).
     */
    fun spans(text: String): List<IntRange> {
        val out = mutableListOf<IntRange>()
        var i = 0
        while (i < text.length) {
            var found = 0
            for (n in minOf(longest, text.length - i) downTo 2) {
                if (text.substring(i, i + n) in words) {
                    found = n
                    break
                }
            }
            if (found > 0) {
                out += i until i + found
                i += found
            } else {
                i++
            }
        }
        return out
    }

    /** [text] as drawn in [lang]: in Chinese, each listed word joined so no line breaks inside it. */
    fun keepWhole(text: String, lang: CoachLanguage): String {
        if (!isChinese(lang)) return text
        val spans = spans(text)
        if (spans.isEmpty()) return text
        val out = StringBuilder(text.length + spans.sumOf { it.last - it.first })
        var next = 0
        for (s in spans) {
            out.append(text, next, s.first)
            for (i in s) {
                if (i > s.first) out.append(JOIN)
                out.append(text[i])
            }
            next = s.last + 1
        }
        out.append(text, next, text.length)
        return out.toString()
    }
}
