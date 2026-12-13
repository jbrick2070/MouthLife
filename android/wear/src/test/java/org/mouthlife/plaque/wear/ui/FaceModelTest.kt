package org.mouthlife.plaque.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.BrushQuadrant
import org.mouthlife.plaque.wear.ritual.BrushSurface
import org.mouthlife.plaque.wear.ritual.CoachLanguage
import org.mouthlife.plaque.wear.ritual.WatchCopy
import org.mouthlife.plaque.wear.ritual.WatchPhoneSettings
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchWord
import org.mouthlife.plaque.wear.ritual.WearWord
import org.mouthlife.plaque.wear.session.WatchArm
import org.mouthlife.plaque.wear.session.WatchSession
import org.mouthlife.plaque.wear.session.WatchSessionEvent
import org.mouthlife.plaque.wear.ui.Rituals.T0
import org.mouthlife.plaque.wear.ui.Rituals.run

/** The faces' content, decided without drawing (docs/wearos-plan.md §2, §6.3, §7). */
class FaceModelTest {
    private val en = CoachLanguage.ENGLISH
    private fun w(word: WatchWord, lang: CoachLanguage = en) = WatchCopy.word(word, lang)

    // ---- Which face

    @Test
    fun theFaceFollowsTheRitualAsOnTheAppleWatch() {
        assertEquals(WatchFace.READY, WatchFaceState().face())
        assertEquals(WatchFace.ACTIVE, WatchFaceState(ritual = Rituals.brushing(5.0)).face())
        assertEquals(WatchFace.ACTIVE, WatchFaceState(ritual = Rituals.flossCard()).face())
        assertEquals(WatchFace.CONTROLS, WatchFaceState(ritual = Rituals.brushing(5.0), showControls = true).face())
        assertEquals(WatchFace.DONE, WatchFaceState(ritual = Rituals.doneFull(), showControls = true).face())
    }

    @Test
    fun actionsBecomeTheSessionsEvents() {
        assertEquals(WatchSessionEvent.Start("ID-1"), FaceAction.START.event { "ID-1" })
        assertEquals(WatchSessionEvent.TapStart, FaceAction.TAP_START.event { error("no id") })
        assertEquals(WatchSessionEvent.TapEnd, FaceAction.TAP_END.event { error("no id") })
        assertEquals(WatchSessionEvent.OpenControls, FaceAction.OPEN_CONTROLS.event { error("no id") })
        assertEquals(WatchSessionEvent.Close, FaceAction.CLOSE.event { error("no id") })
        for (a in FaceAction.entries) assertNotNull(a.event { "X" })
    }

    // ---- Start cards (owner: floss and rinse start only on a tap)

    @Test
    fun theFlossStartCardWaitsForATapAndShowsATitleNotAButton() {
        val m = ActiveModel.of(WatchFaceState(ritual = Rituals.flossCard()))
        assertTrue(m.awaitingStart)
        assertEquals(ActiveBottom.StartButton(w(WatchWord.FLOSS), w(WatchWord.START) + ", " + w(WatchWord.FLOSS)), m.bottom)
        assertEquals(WatchWord.FLOSS, m.title)
        assertEquals("0:45", m.clock)
        assertNull("no 3-2-1 on a Start card", m.countdown)
        assertEquals(0f, m.progress, 0f)
    }

    @Test
    fun aStartCardStaysPutWhateverTheClockDoes() {
        val r = Rituals.flossCard()
        r.run(300.0, T0 + 120)
        val m = ActiveModel.of(WatchFaceState(ritual = r))
        assertTrue("floss never starts by itself", m.awaitingStart)
        assertEquals("0:45", m.clock)
    }

    @Test
    fun theRinseStartCardWaitsForATap() {
        val m = ActiveModel.of(WatchFaceState(ritual = Rituals.rinseCard()))
        assertEquals(ActiveBottom.StartButton(w(WatchWord.RINSE), w(WatchWord.START) + ", " + w(WatchWord.RINSE)), m.bottom)
        assertEquals(WatchWord.RINSE, m.title)
        assertEquals("1:00", m.clock)
    }

    @Test
    fun theStageTitleShowsOnlyAtAStagesStart() {
        assertEquals(WatchWord.BRUSH, ActiveModel.of(WatchFaceState(ritual = Rituals.brushing(1.0))).title)
        assertNull(ActiveModel.of(WatchFaceState(ritual = Rituals.brushing(3.0))).title)
        assertEquals(WatchWord.FLOSS, ActiveModel.of(WatchFaceState(ritual = Rituals.flossing(2.0))).title)
        assertNull(ActiveModel.of(WatchFaceState(ritual = Rituals.flossing(3.0))).title)
        assertNull("not while paused", ActiveModel.of(WatchFaceState(ritual = Rituals.paused(1.0))).title)
    }

    // ---- The running face

    @Test
    fun brushingShowsTheQuarterSurfaceAndTimeInOneSpokenLine() {
        val m = ActiveModel.of(WatchFaceState(ritual = Rituals.brushing(4.0)))
        assertEquals("1:56", m.clock)
        assertEquals("1/4", m.quarter)
        assertEquals(ActiveBottom.Word(w(WatchWord.OUTSIDE), Tint.OUTSIDE), m.bottom)
        assertEquals(MouthMode.Brushing(BrushQuadrant.UPPER_RIGHT, BrushSurface.OUTER_CHEEK, 0, null), m.mouth)
        assertEquals("TOP RIGHT, Outside. 1 / 4, 1:56", m.spoken)
        assertEquals("TOP RIGHT, Outside. 1 / 4", m.cue)
        assertNull("a running clock is not read under TalkBack's focus (§7)", m.timeSpoken)
        assertTrue(m.zoomed)
        assertEquals(4, m.brushTooth)
    }

    @Test
    fun theSecondQuarterAndItsSurfaces() {
        val m = ActiveModel.of(WatchFaceState(ritual = Rituals.brushing(57.0)))
        assertEquals("2/4", m.quarter)
        assertEquals(ActiveBottom.Word(w(WatchWord.INSIDE), Tint.INSIDE), m.bottom)
        assertEquals(MouthMode.Brushing(BrushQuadrant.UPPER_LEFT, BrushSurface.INNER_TONGUE, 0b1, BrushQuadrant.LOWER_LEFT), m.mouth)
        assertFalse("pulled back before the next quarter", m.zoomed)
        assertEquals(3, m.countdown)
    }

    @Test
    fun pausedShowsResumeAndSaysSo() {
        val m = ActiveModel.of(WatchFaceState(ritual = Rituals.paused(14.0)))
        assertTrue(m.paused)
        assertEquals(ActiveBottom.ResumeButton(w(WatchWord.RESUME)), m.bottom)
        assertTrue(m.spoken.startsWith(w(WatchWord.PAUSE) + ", "))
        assertEquals("Pause, 1:46", m.timeSpoken)
        assertNull(m.countdown)
    }

    @Test
    fun flossAndRinseShowTheirWords() {
        val floss = ActiveModel.of(WatchFaceState(ritual = Rituals.flossing(30.0)))
        assertEquals(ActiveBottom.Word(w(WatchWord.BOTTOM), Tint.GOLD), floss.bottom)
        assertEquals(MouthMode.Floss(upper = false, contact = 4), floss.mouth)
        assertNull(floss.quarter)
        assertEquals(w(WatchWord.FLOSS) + ", " + w(WatchWord.BOTTOM) + ", 0:15", floss.spoken)
        val rinse = ActiveModel.of(WatchFaceState(ritual = Rituals.rinsing(25.0)))
        assertEquals(ActiveBottom.Word(w(WatchWord.BETWEEN_TEETH), Tint.RINSE), rinse.bottom)
        assertEquals(MouthMode.Rinse(1), rinse.mouth)
    }

    // ---- Controls

    @Test
    fun controlsWhileBrushingOfferPauseFlossAndEnd() {
        val c = ControlsModel.of(WatchFaceState(ritual = Rituals.brushing(30.0), showControls = true))
        assertEquals(listOf(FaceAction.TOGGLE_PAUSE, FaceAction.TAP_FLOSS, FaceAction.TAP_END), c.buttons.map { it.action })
        assertEquals(listOf(w(WatchWord.PAUSE), w(WatchWord.FLOSS), w(WatchWord.END)), c.buttons.map { it.label })
        assertEquals(ButtonStyle.DANGER, c.buttons.last().style)
    }

    @Test
    fun aSecondTapIsAskedFor() {
        val c = ControlsModel.of(WatchFaceState(ritual = Rituals.flossing(10.0), showControls = true, armed = WatchArm.SKIP))
        assertEquals(listOf(w(WatchWord.PAUSE), w(WatchWord.DONE), w(WatchWord.TAP_AGAIN), w(WatchWord.END)), c.buttons.map { it.label })
        assertEquals(ButtonStyle.GOLD, c.buttons[1].style)
    }

    @Test
    fun onAStartCardNothingRunsSoThereIsNoPauseOrDone() {
        val c = ControlsModel.of(WatchFaceState(ritual = Rituals.flossCard(), showControls = true))
        assertEquals(listOf(FaceAction.TAP_SKIP, FaceAction.TAP_END), c.buttons.map { it.action })
    }

    @Test
    fun pausedBrushingOffersResumeAndEndOnly() {
        val c = ControlsModel.of(WatchFaceState(ritual = Rituals.paused(30.0), showControls = true))
        assertEquals(listOf(w(WatchWord.RESUME), w(WatchWord.END)), c.buttons.map { it.label })
    }

    // ---- Done (§2)

    @Test
    fun doneWithTheRewardReadsItInWords() {
        val d = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.fullAck))
        assertEquals(w(WatchWord.DONE), d.title)
        assertEquals(Reward("+100 F⁻", star = true, check = false), d.reward)
        assertEquals(listOf(DoneLine(w(WatchWord.SENT), clean = false)), d.lines)
        assertEquals("+100 Fluoride Ions, Habit Stamp, Sent", d.spoken)
        assertEquals("OK", d.ok)
    }

    @Test
    fun afterARinseAllCleanTakesThePlaceOfSent() {
        val d = DoneModel.of(WatchFaceState(ritual = Rituals.doneFull(), ack = Rituals.fullAck))
        assertEquals(listOf(DoneLine(w(WatchWord.ALL_CLEAN), clean = true)), d.lines)
        assertEquals("+100 Fluoride Ions, Habit Stamp, All clean!", d.spoken)
    }

    @Test
    fun aCheckWhenNothingMoreCouldBeEarned() {
        val d = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.checkAck))
        assertEquals(Reward(null, star = false, check = true), d.reward)
        assertEquals("Sent", d.spoken)
        val ions = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly(), ack = Rituals.ionsAck))
        assertEquals(Reward("+50 F⁻", star = false, check = false), ions.reward)
    }

    @Test
    fun theStatusLineSaysSendingToPhoneThenSavedOnWatch() {
        val sending = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly(), syncPending = true, phone = PhoneLink.APP_READY))
        assertNull(sending.reward)
        assertEquals(listOf(DoneLine(WatchCopy.word(WearWord.SENDING_TO_PHONE, en), false)), sending.lines)
        val saved = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly()))
        assertEquals(listOf(DoneLine(w(WatchWord.SAVED_ON_WATCH), false)), saved.lines)
        val rinsed = DoneModel.of(WatchFaceState(ritual = Rituals.doneFull(), syncPending = true, phone = PhoneLink.APP_READY))
        assertEquals(listOf(DoneLine("Sending to phone", false), DoneLine(w(WatchWord.ALL_CLEAN), true)), rinsed.lines)
    }

    @Test
    fun anEarlyEndIsAGoodTry() {
        val d = DoneModel.of(WatchFaceState(ritual = Rituals.doneEarly()))
        assertEquals(w(WatchWord.GOOD_TRY), d.title)
        assertFalse(d.fullBrush)
    }

    // ---- Ready

    @Test
    fun readyOffersStartOrResume() {
        val r = ReadyModel.of(WatchFaceState(includeRinse = false))
        assertEquals(w(WatchWord.START), r.button)
        assertEquals(FaceAction.START, r.action)
        assertFalse(r.showRinse)
        assertEquals("2:00", r.time)
        assertEquals(w(WatchWord.BRUSH) + " 2:00", r.timeSpoken)
        val resume = ReadyModel.of(WatchFaceState(canResume = true))
        assertEquals(w(WatchWord.KEEP_GOING), resume.button)
        assertEquals(FaceAction.RESUME, resume.action)
    }

    @Test
    fun readyAsksForThePhoneAppAndShowsTheLastBrush() {
        assertNull(ReadyModel.of(WatchFaceState(phone = PhoneLink.UNKNOWN)).installLine)
        assertEquals("Install MouthLife on your phone", ReadyModel.of(WatchFaceState(phone = PhoneLink.NO_APP)).installLine)
        val last = ReadyModel.of(WatchFaceState(lastResult = Rituals.fullAck))
        assertEquals("Last brush", last.lastBrushTitle)
        assertEquals(Reward("+100 F⁻", star = true, check = false), last.lastBrushReward)
        assertEquals("Last brush: +100 Fluoride Ions, Habit Stamp", last.lastBrushSpoken)
    }

    // ---- Words: the generated table, every language; the phone's language wins

    @Test
    fun everyFaceUsesTheGeneratedWordsInEveryCoachLanguage() {
        for (lang in CoachLanguage.entries) {
            val active = ActiveModel.of(WatchFaceState(ritual = Rituals.brushing(4.0), language = lang))
            assertEquals(ActiveBottom.Word(WatchCopy.word(WatchWord.OUTSIDE, lang), Tint.OUTSIDE), active.bottom)
            assertEquals(WatchCopy.brushingAccessibility(BrushQuadrant.UPPER_RIGHT, BrushSurface.OUTER_CHEEK, lang) + ", 1:56", active.spoken)
            val card = ActiveModel.of(WatchFaceState(ritual = Rituals.flossCard(), language = lang))
            assertEquals(WatchCopy.word(WatchWord.FLOSS, lang), card.titleText)
            val done = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly(), language = lang, ack = Rituals.fullAck))
            assertEquals(WatchCopy.word(WatchWord.DONE, lang), done.title)
            assertEquals("+100 " + WatchCopy.word(WatchWord.IONS, lang) + ", " + WatchCopy.word(WatchWord.HABIT_STAMP, lang) + ", " + WatchCopy.word(WatchWord.SENT, lang), done.spoken)
            val sending = DoneModel.of(WatchFaceState(ritual = Rituals.doneBrushOnly(), language = lang, syncPending = true, phone = PhoneLink.APP_READY))
            assertEquals(WatchCopy.word(WearWord.SENDING_TO_PHONE, lang), sending.lines.single().text)
            val ready = ReadyModel.of(WatchFaceState(language = lang, phone = PhoneLink.NO_APP, lastResult = Rituals.fullAck))
            assertEquals(WatchCopy.word(WearWord.INSTALL_ON_PHONE, lang), ready.installLine)
            assertEquals(WatchCopy.word(WearWord.LAST_BRUSH, lang), ready.lastBrushTitle)
            val controls = ControlsModel.of(WatchFaceState(ritual = Rituals.flossing(5.0), language = lang, showControls = true))
            assertEquals(listOf(WatchWord.PAUSE, WatchWord.DONE, WatchWord.SKIP, WatchWord.END).map { WatchCopy.word(it, lang) }, controls.buttons.map { it.label })
        }
    }

    @Test
    fun thePhonesLanguageWinsOverTheWatchsLocale() {
        val session = WatchSession()
        session.handle(WatchSessionEvent.Settings(WatchPhoneSettings(language = CoachLanguage.GERMAN, revision = 5.0)), T0)
        val state = WatchFaceState.from(session, watchLanguages = listOf("fr-FR"))
        assertEquals(CoachLanguage.GERMAN, state.language)
        val unset = WatchFaceState.from(WatchSession(), watchLanguages = listOf("fr-FR", "en-US"))
        assertEquals(CoachLanguage.FRENCH, unset.language)
    }

    @Test
    fun theStateComesFromTheSession() {
        val session = WatchSession()
        session.handle(WatchSessionEvent.Settings(WatchPhoneSettings(includeRinse = false, revision = 1.0)), T0)
        session.handle(WatchSessionEvent.Companion(installed = true), T0)
        session.handle(WatchSessionEvent.Start(Rituals.ID), T0)
        var s = WatchFaceState.from(session, listOf("en"))
        assertEquals(PhoneLink.APP_READY, s.phone)
        assertFalse(s.includeRinse)
        assertEquals(WatchRitualStage.BRUSHING, s.ritual?.stage)
        assertFalse(s.syncPending)
        session.handle(WatchSessionEvent.TapEnd, T0 + 1)
        session.handle(WatchSessionEvent.TapEnd, T0 + 2)
        s = WatchFaceState.from(session, listOf("en"))
        // ended under 20 s: the brush is dropped and Ready shows again
        assertEquals(WatchFace.READY, s.face())
        val noApp = WatchFaceState.from(WatchSession(), listOf("en"), phoneInReachWithoutApp = true)
        assertEquals(PhoneLink.NO_APP, noApp.phone)
    }

    @Test
    fun aFinishedBrushWaitingForThePhoneIsSending() {
        val session = WatchSession()
        session.handle(WatchSessionEvent.Companion(installed = true), T0)
        session.handle(WatchSessionEvent.Start(Rituals.ID), T0)
        var now = T0
        repeat(125) { now += 1; session.tick(1.0, now) }
        session.handle(WatchSessionEvent.TapEnd, now)
        session.handle(WatchSessionEvent.TapEnd, now + 0.5)
        val s = WatchFaceState.from(session, listOf("en"))
        assertEquals(WatchFace.DONE, s.face())
        assertTrue(s.syncPending)
        assertEquals("Sending to phone", DoneModel.of(s).lines.first().text)
    }

    @Test
    fun talkBacksAnnouncementChangesAtANewQuarterButNotWhenFlossOrRinseStarts() {
        // the polite live region reads ActiveModel.cue whenever it changes; the coach leaves out its
        // quarter number for TalkBack (CoachOverScreenReader) only where the cue changes with it
        for (lang in CoachLanguage.entries) {
            fun cue(r: org.mouthlife.plaque.wear.ritual.WatchRitual) = ActiveModel.of(WatchFaceState(ritual = r, language = lang)).cue
            assertTrue("${lang.code} quarter", cue(Rituals.brushing(29.0)) != cue(Rituals.brushing(31.0)))
            assertEquals("${lang.code} floss Start", cue(Rituals.flossCard()), cue(Rituals.flossCard().also { it.start() }))
            assertEquals("${lang.code} rinse Start", cue(Rituals.rinseCard()), cue(Rituals.rinseCard().also { it.start() }))
        }
    }

    @Test
    fun eachFrameShowsItsOwnMoment() {
        val s = WatchFaceState(ritual = Rituals.brushing(4.0))
        val later = s.at(2.0, T0 + 6)
        assertEquals("1:54", ActiveModel.of(later).clock)
        assertEquals("1:56", ActiveModel.of(s).clock)
        val paused = WatchFaceState(ritual = Rituals.paused(4.0)).at(30.0, T0 + 40)
        assertEquals("1:56", ActiveModel.of(paused).clock)
    }
}
