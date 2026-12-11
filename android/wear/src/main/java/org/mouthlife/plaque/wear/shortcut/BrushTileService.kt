package org.mouthlife.plaque.wear.shortcut

import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit

/**
 * Serves the "Brush" Tile to the system (slice W4b). Bound only by the system
 * (`BIND_TILE_PROVIDER`); builds the layout at once on the calling thread, in the coach language.
 */
class BrushTileService : TileService() {
    override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> =
        Ready(BrushTile.tile(this, requestParams.deviceConfiguration, ShortcutLanguage.current(this)))

    override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        Ready(BrushTile.resources())
}

/** A future that already holds its value (the Tile is built at once; no thread is needed). */
internal class Ready<T>(private val value: T) : ListenableFuture<T> {
    override fun addListener(listener: Runnable, executor: Executor) = executor.execute(listener)
    override fun cancel(mayInterruptIfRunning: Boolean): Boolean = false
    override fun isCancelled(): Boolean = false
    override fun isDone(): Boolean = true
    override fun get(): T = value
    override fun get(timeout: Long, unit: TimeUnit): T = value
}
