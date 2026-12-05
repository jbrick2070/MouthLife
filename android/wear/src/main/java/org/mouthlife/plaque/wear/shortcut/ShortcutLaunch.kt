package org.mouthlife.plaque.wear.shortcut

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.wear.protolayout.ActionBuilders
import org.mouthlife.plaque.wear.MainActivity

/**
 * Where a tap on the "Brush" Tile or complication goes (slice W4b): the app's one activity, named by
 * the running package (so a `wearqa` debug build opens itself). The app opens as it always does:
 * on Ready, or on the brush already under way. A tap never starts, ends or drops a brush; Start is
 * the wearer's own tap on Ready, and floss and rinse still wait for theirs on the Start card.
 */
object ShortcutLaunch {
    /** Which shortcut opened the app, for the debug diary: [FROM_TILE] or [FROM_COMPLICATION]. */
    const val EXTRA_OPENED_FROM = "org.mouthlife.plaque.wear.extra.OPENED_FROM"
    const val FROM_TILE = "tile"
    const val FROM_COMPLICATION = "complication"

    /** The Tile's tap: launch MainActivity in this package. */
    fun tileAction(context: Context): ActionBuilders.LaunchAction = ActionBuilders.LaunchAction.Builder()
        .setAndroidActivity(
            ActionBuilders.AndroidActivity.Builder()
                .setPackageName(context.packageName)
                .setClassName(MainActivity::class.java.name)
                .addKeyToExtraMapping(EXTRA_OPENED_FROM, ActionBuilders.AndroidStringExtra.Builder().setValue(FROM_TILE).build())
                .build(),
        )
        .build()

    /**
     * The complication's tap: MainActivity on top of its task, as the Ongoing Activity's tap opens
     * it ("single top": the running activity comes back rather than a second copy).
     */
    fun complicationTap(context: Context): PendingIntent = PendingIntent.getActivity(
        context,
        REQUEST_COMPLICATION,
        Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_OPENED_FROM, FROM_COMPLICATION),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** The shortcut that opened the app with [intent], or null for any other launch. */
    fun openedFrom(intent: Intent?): String? =
        intent?.getStringExtra(EXTRA_OPENED_FROM)?.takeIf { it == FROM_TILE || it == FROM_COMPLICATION }

    /**
     * Whether a newly created activity should finish at once and let the copy below it show. A
     * tile's launch cannot ask for "single top", so with the app already open in its task a tap on
     * the Tile (or, after a Tile opened the app, the launcher icon) puts a second activity on top.
     * That copy hands over before it is shown; the one below, with the ritual as it was, comes back.
     * A restored activity, or the only one in its task, never hands over.
     */
    fun handsOver(isTaskRoot: Boolean, restored: Boolean, intent: Intent?): Boolean {
        if (isTaskRoot || restored || intent == null) return false
        val fromLauncher = intent.action == Intent.ACTION_MAIN && intent.hasCategory(Intent.CATEGORY_LAUNCHER)
        return openedFrom(intent) != null || fromLauncher
    }

    private const val REQUEST_COMPLICATION = 4_020
}
