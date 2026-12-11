package org.mouthlife.plaque.wear.shortcut

import android.content.ComponentName
import android.content.Context
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester

/**
 * Asks the system for a new "Brush" Tile and complication (slice W4b): the system draws both from
 * what the app last gave it, so the app asks again when the coach language changes.
 */
object ShortcutRefresh {
    fun request(context: Context) {
        TileService.getUpdater(context).requestUpdate(BrushTileService::class.java)
        ComplicationDataSourceUpdateRequester.create(context, ComponentName(context, BrushComplicationService::class.java)).requestUpdateAll()
    }
}
