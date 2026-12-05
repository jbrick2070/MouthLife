package org.mouthlife.plaque.wear.ui

/**
 * Whether the watch can run Wear Compose foundation's ambient manager (`rememberAmbientModeManager`).
 * In 1.6.2 it is built on the watch's own `wear-sdk` library (an optional `uses-library`), which
 * older watches lack: on the Wear OS 3 emulator the app stopped at launch with
 * `NoClassDefFoundError: com.google.wear.services.ambient.AmbientComponentState` (found in W0b).
 * Without it the faces never draw the dimmed still; the system shows its own dimmed screen, and the
 * brush carries on through the short foreground service.
 */
object AmbientSupport {
    private const val NEEDED = "com.google.wear.services.ambient.AmbientComponentState"

    fun available(load: (String) -> Unit = { Class.forName(it, false, AmbientSupport::class.java.classLoader) }): Boolean =
        try {
            load(NEEDED)
            true
        } catch (_: ClassNotFoundException) {
            false
        } catch (_: LinkageError) {
            false
        }
}
