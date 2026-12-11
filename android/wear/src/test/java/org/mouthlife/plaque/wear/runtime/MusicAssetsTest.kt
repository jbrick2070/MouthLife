package org.mouthlife.plaque.wear.runtime

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mouthlife.plaque.wear.Fixture
import org.mouthlife.plaque.wear.ritual.WatchRitualStage
import java.io.File
import java.security.MessageDigest

/**
 * The watch's three songs are the Apple Watch's own cuts (Q7: the same low-resolution watch audio),
 * copied by `node scripts/wear-music.mjs --write`; this fails when a copy differs from its source.
 */
class MusicAssetsTest {
    private val repo: File = Fixture.file.parentFile.parentFile.parentFile
    private val source = File(repo, "native-apple/MouthLifeWatch/Music")
    private val raw = File(repo, "android/wear/src/main/res/raw")

    private fun sha256(f: File): ByteArray = MessageDigest.getInstance("SHA-256").digest(f.readBytes())

    @Test
    fun eachStageSongIsTheAppleWatchsCutByteForByte() {
        val songs = WatchRitualStage.entries.mapNotNull { WatchMusic.song(it) }
        assertTrue(songs.size == 3)
        for (song in songs) {
            val from = File(source, "$song.m4a")
            val copy = File(raw, "$song.m4a")
            assertTrue("missing ${from.path}", from.isFile)
            assertTrue("missing ${copy.path}: run node scripts/wear-music.mjs --write", copy.isFile)
            assertArrayEquals("$song differs from the Apple Watch's cut", sha256(from), sha256(copy))
        }
        // nothing else rides along in res/raw
        val extra = raw.listFiles()!!.map { it.name }.toSet() - songs.map { "$it.m4a" }.toSet()
        assertTrue("unexpected files in res/raw: $extra", extra.isEmpty())
    }
}
