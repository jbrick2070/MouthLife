package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.ritual.WatchRitual
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import org.mouthlife.plaque.wear.ritual.WatchSessionId

/**
 * The three stage songs on the watch speaker (Q7), twin of `WatchMusic.swift`: the ritual's clock
 * leads and the song follows it; quiet while paused or on a Start card; a dip under each word.
 */
class WatchMusicTest {
    private class FakeTrack(val song: String, val loop: Boolean, override val durationSec: Double) : MusicTrack {
        override var positionSec = 0.0
        override var playing = false
        override var volume = 1f
        var stopped = false
        var seeks = 0
        val fades = mutableListOf<Pair<Float, Double>>()
        var playWorks = true

        override fun seek(sec: Double) {
            seeks++
            positionSec = sec
        }

        override fun play(): Boolean {
            if (!playWorks) return false
            playing = true
            return true
        }

        override fun pause() {
            playing = false
        }

        override fun fade(to: Float, overSec: Double) {
            fades += to to overSec
            volume = to
        }

        override fun stop() {
            playing = false
            stopped = true
        }
    }

    private class FakeOutput : MusicOutput {
        val opened = mutableListOf<FakeTrack>()
        var activations = 0
        var releases = 0
        var activateWorks = true
        override fun open(song: String, loop: Boolean): MusicTrack {
            val t = FakeTrack(song, loop, if (song == "watch_rinse") 40.0 else 125.0)
            opened += t
            return t
        }

        override fun activate(): Boolean {
            activations++
            return activateWorks
        }

        override fun release() {
            releases++
        }
    }

    private val clock = FakeClock()
    private val scheduler = FakeScheduler(clock)
    private val out = FakeOutput()
    private val music = WatchMusic(out, clock, scheduler)

    private fun ritual(rinse: Boolean = true) = WatchRitual.create(WatchSessionId.new(), clock.wall, includeRinse = rinse, rinseSec = 30.0)

    @Test
    fun eachStageHasItsSong() {
        assertEquals("watch_brush", WatchMusic.song(WatchRitualStage.BRUSHING))
        assertEquals("watch_floss", WatchMusic.song(WatchRitualStage.FLOSS))
        assertEquals("watch_rinse", WatchMusic.song(WatchRitualStage.RINSE))
        assertNull(WatchMusic.song(WatchRitualStage.DONE))
    }

    @Test
    fun aSongFromItsStartJustPlaysAndOneJoinedMidWayFadesIn() {
        val r = ritual()
        music.follow(r)
        val t = out.opened.single()
        assertEquals("watch_brush", t.song)
        assertFalse(t.loop)
        assertTrue(t.playing)
        assertEquals(1f, t.volume)
        assertTrue(t.fades.isEmpty())
        assertEquals(1, out.activations)

        val other = WatchMusic(FakeOutput(), clock, scheduler)
        val later = ritual().also { it.advance(12.0, clock.wall + 12) }
        other.follow(later)
        // a resume or a new stage mid-way: in at the ritual's place, faded in
        val o = (other as WatchMusic)
        val track = o.current as FakeTrack
        assertEquals(12.0, track.positionSec, 1e-9)
        assertEquals(1f to 0.6, track.fades.single())
    }

    @Test
    fun theSongFollowsTheClockWhenItDrifts() {
        val r = ritual()
        music.follow(r)
        val t = out.opened.single()
        val placed = t.seeks
        t.positionSec = 3.0
        r.advance(4.0, clock.wall + 4)
        music.follow(r)
        // within 1.5 s: left alone
        assertEquals(placed, t.seeks)
        r.advance(2.0, clock.wall + 6)
        music.follow(r)
        assertEquals(placed + 1, t.seeks)
        assertEquals(6.0, t.positionSec, 1e-9)
    }

    @Test
    fun quietWhilePausedOrOnAStartCardAndTheAudioLetGo() {
        val r = ritual()
        music.follow(r)
        val t = out.opened.single()
        r.setPaused(true, clock.wall + 1)
        music.follow(r)
        assertFalse(t.playing)
        assertEquals(1, out.releases)
        r.setPaused(false, clock.wall + 2)
        music.follow(r)
        assertTrue(t.playing)

        val waiting = ritual().also { it.advance(121.0, clock.wall + 121) }
        assertTrue(waiting.awaitingStart)
        music.follow(waiting)
        val floss = out.opened.last()
        assertEquals("watch_floss", floss.song)
        assertFalse(floss.playing)
    }

    @Test
    fun aStageChangeFadesTheOldSongOutAndTheRinseLoops() {
        val r = ritual()
        music.follow(r)
        val brush = out.opened.single()
        r.skipToFloss(clock.wall + 30)
        music.follow(r)
        val floss = out.opened.last()
        assertEquals("watch_floss", floss.song)
        assertEquals(0f to 0.85, brush.fades.last())
        assertFalse(brush.stopped)
        scheduler.advance(1.0)
        assertTrue(brush.stopped)

        r.skip(clock.wall + 40)
        r.start()
        music.follow(r)
        val rinse = out.opened.last()
        assertEquals("watch_rinse", rinse.song)
        assertTrue(rinse.loop)
    }

    @Test
    fun doneFadesTheSongOut() {
        val r = ritual(rinse = false)
        music.follow(r)
        val t = out.opened.single()
        r.end(clock.wall + 30)
        music.follow(r)
        assertEquals(0f to 1.2, t.fades.last())
        scheduler.advance(1.5)
        assertTrue(t.stopped)
        assertNull(music.current)
    }

    @Test
    fun theSongDipsForAMomentUnderAWord() {
        val r = ritual()
        music.follow(r)
        val t = out.opened.single()
        music.duck()
        assertEquals(0.35f to 0.12, t.fades.last())
        scheduler.advance(1.3)
        assertEquals(0.35f, t.volume)
        scheduler.advance(0.2)
        assertEquals(1f to 0.4, t.fades.last())
    }

    @Test
    fun noSongTriesToStartWhileAnotherAppHasTheAudio() {
        val r = ritual()
        music.interruption(began = true)
        music.follow(r)
        val t = out.opened.single()
        assertFalse(t.playing)
        assertEquals(0, out.activations)
        music.interruption(began = false)
        music.follow(r)
        assertTrue(t.playing)
    }

    @Test
    fun anotherAppsMusicKeepsThisStageQuietAndTheNextStagePlaysAgain() {
        // found on the Wear OS 6 emulator (W4e): another app's music took the audio for good
        // (AUDIOFOCUS_LOSS, no focus coming back), then stopped; the brush song stayed paused and
        // the floss and rinse songs never started. A permanent loss now quiets only the stage it
        // came in; the wearer's next step (a Start card, a Resume, a new brush) plays again.
        val r = ritual()
        music.follow(r)
        val brush = out.opened.single()
        assertTrue(brush.playing)
        music.interruption(began = true, permanent = true)
        assertFalse(brush.playing)
        r.advance(5.0, clock.wall + 5)
        clock.move(5.0)
        music.follow(r)
        assertFalse("the rest of the brushing stays quiet", brush.playing)
        assertEquals(1, out.activations)
        // the floss card, then its Start: the floss song plays
        r.advance(116.0, clock.wall + 116)
        music.follow(r)
        r.start()
        music.follow(r)
        val floss = out.opened.last()
        assertEquals("watch_floss", floss.song)
        assertTrue(floss.playing)
        assertEquals(2, out.activations)
    }

    @Test
    fun afterAPermanentLossAResumePlaysAgain() {
        val r = ritual()
        music.follow(r)
        music.interruption(began = true, permanent = true)
        r.setPaused(true, clock.wall)
        music.follow(r)
        r.setPaused(false, clock.wall)
        music.follow(r)
        assertTrue(out.opened.single().playing)
    }

    @Test
    fun aCallStillHoldsEveryStageQuietUntilItGivesTheAudioBack() {
        val r = ritual()
        music.follow(r)
        music.interruption(began = true)
        r.advance(121.0, clock.wall + 121)
        music.follow(r)
        r.start()
        music.follow(r)
        assertFalse(out.opened.last().playing)
        music.interruption(began = false)
        music.follow(r)
        assertTrue(out.opened.last().playing)
    }

    @Test
    fun aBrushThatEndsDuringACallGivesTheAudioBack() {
        val r = ritual()
        music.follow(r)
        music.interruption(began = true)
        music.releaseIfIdle()
        assertEquals("mid-brush the place in line is kept", 0, out.releases)
        music.stop(1.2)
        assertEquals(1, out.releases)
        // the next brush plays: nothing is left waiting for a focus that was given up
        val next = ritual()
        music.follow(next)
        assertTrue(out.opened.last().playing)
    }

    @Test
    fun aBrushPausedDuringACallGivesTheAudioBackWhenTheCallEnds() {
        val r = ritual()
        music.follow(r)
        music.interruption(began = true)
        r.setPaused(true, clock.wall)
        music.follow(r)
        assertEquals(0, out.releases)
        music.interruption(began = false)
        assertEquals(1, out.releases)
        r.setPaused(false, clock.wall)
        music.follow(r)
        assertTrue(out.opened.single().playing)
    }

    @Test
    fun theSystemsFocusChangesMapToTheirKindOfInterruption() {
        assertEquals(MusicInterruption.PERMANENT, MusicInterruption.of(android.media.AudioManager.AUDIOFOCUS_LOSS))
        assertEquals(MusicInterruption.TRANSIENT, MusicInterruption.of(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT))
        assertEquals(MusicInterruption.TRANSIENT, MusicInterruption.of(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK))
        assertEquals(MusicInterruption.ENDED, MusicInterruption.of(android.media.AudioManager.AUDIOFOCUS_GAIN))
        assertNull(MusicInterruption.of(12345))
    }

    @Test
    fun aFailedStartIsTriedAgainOnlyAfterFiveSeconds() {
        out.activateWorks = false
        val r = ritual()
        music.follow(r)
        assertEquals(1, out.activations)
        clock.move(2.0)
        music.follow(r)
        assertEquals(1, out.activations)
        clock.move(3.5)
        out.activateWorks = true
        music.follow(r)
        assertEquals(2, out.activations)
        assertTrue(out.opened.single().playing)
    }

    @Test
    fun theAudioIsNotLetGoMidWord() {
        var speaking = true
        music.speechActive = { speaking }
        val r = ritual()
        music.follow(r)
        r.setPaused(true, clock.wall + 1)
        music.follow(r)
        assertEquals(0, out.releases)
        speaking = false
        music.releaseIfIdle()
        assertEquals(1, out.releases)
    }
}
