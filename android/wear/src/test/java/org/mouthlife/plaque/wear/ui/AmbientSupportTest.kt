package org.mouthlife.plaque.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Found on the Wear OS 3 emulator in W0b: Wear Compose foundation 1.6.2's ambient manager is built
 * on the watch's own `wear-sdk` library, which older watches do not have, and the app stopped at
 * launch (`NoClassDefFoundError: com.google.wear.services.ambient.AmbientComponentState`). The
 * faces use it only where that library is there.
 */
class AmbientSupportTest {
    @Test
    fun itAsksForTheClassTheAmbientManagerNeeds() {
        val asked = mutableListOf<String>()
        assertTrue(AmbientSupport.available { asked += it })
        assertEquals(listOf("com.google.wear.services.ambient.AmbientComponentState"), asked)
    }

    @Test
    fun withoutTheWatchLibraryThereIsNoAmbientManager() {
        assertFalse(AmbientSupport.available { throw ClassNotFoundException(it) })
        assertFalse(AmbientSupport.available { throw NoClassDefFoundError(it) })
        assertFalse(AmbientSupport.available { throw LinkageError(it) })
    }

    @Test
    fun theDeskHasNoWatchLibrary() {
        assertFalse(AmbientSupport.available())
    }
}
