package expo.modules.tvrecommendations

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.tvprovider.media.tv.TvContractCompat.WatchNextPrograms
import androidx.tvprovider.media.tv.WatchNextProgram
import org.json.JSONObject

/**
 * Android TV's own "Play Next" row: what was begun, and each show's next episode, beside those of
 * the TV's other apps. The TV keeps the entries; this reads back the ones this app wrote.
 */
internal object WatchNextRow {
  private const val TAG = "TvRecommendations"
  private val OPTIONAL_COLUMNS = listOf(
    WatchNextPrograms.COLUMN_SHORT_DESCRIPTION,
    WatchNextPrograms.COLUMN_POSTER_ART_URI,
    WatchNextPrograms.COLUMN_LAST_PLAYBACK_POSITION_MILLIS,
    WatchNextPrograms.COLUMN_DURATION_MILLIS,
  )

  private class Entry(
    val rowId: Long,
    val hidden: Boolean,
    val engagedAt: Long,
    /** When the viewer last played it, as this app wrote it; 0 for never. */
    val lastPlayed: Long,
  )

  /** Items without `watchNext` in the payload do not belong in the row. */
  fun sync(context: Context, items: List<JSONObject>, intentUri: (JSONObject) -> Uri) {
    try {
      val published = published(context)
      val wanted = items.filter { it.has("watchNext") && it.optString("id").isNotBlank() }
        .associateBy { it.getString("id") }

      for ((itemId, entry) in published) {
        if (itemId !in wanted) delete(context, entry)
      }
      // Newest first is the row's order: without times of their own, entries keep the given one.
      var newTime = System.currentTimeMillis()
      for ((itemId, item) in wanted) {
        write(context, itemId, item, published[itemId], intentUri(item), newTime--)
      }
      Log.d(TAG, "watch next: ${wanted.size} item(s), ${published.size} before")
    } catch (e: RuntimeException) {
      // Launchers without the row, and vendors that guard it.
      Log.w(TAG, "watch next: could not be written", e)
    }
  }

  fun clear(context: Context) {
    try {
      published(context).values.forEach { delete(context, it) }
    } catch (e: RuntimeException) {
      Log.w(TAG, "watch next: could not be cleared", e)
    }
  }

  private fun write(
    context: Context,
    itemId: String,
    item: JSONObject,
    entry: Entry?,
    intentUri: Uri,
    newTime: Long,
  ) {
    val watchNext = item.getJSONObject("watchNext")
    val lastPlayed = watchNext.optLong("lastPlayedMs", 0L)
    // Taken off the row by the viewer: it comes back once they watch it again, as a new entry,
    // because an app cannot show a hidden one.
    if (entry?.hidden == true) {
      if (lastPlayed <= entry.lastPlayed) return
      delete(context, entry)
    }
    val kept = entry?.takeUnless { it.hidden }

    val builder = WatchNextProgram.Builder()
      .setType(
        if (item.optString("itemType") == "Movie") WatchNextPrograms.TYPE_MOVIE
        else WatchNextPrograms.TYPE_TV_EPISODE
      )
      .setWatchNextType(
        if (watchNext.optString("kind") == "continue") WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE
        else WatchNextPrograms.WATCH_NEXT_TYPE_NEXT
      )
      // The row is in this order. Without one, an entry keeps the time it first appeared.
      .setLastEngagementTimeUtcMillis(
        watchNext.optLong("orderMs", 0L).takeIf { it > 0L }
          ?: kept?.engagedAt
          ?: newTime
      )
      .setTitle(item.optString("title"))
      .setInternalProviderId(itemId)
      .setContentId(itemId)
      .setIntentUri(intentUri)
      .setPosterArtAspectRatio(WatchNextPrograms.ASPECT_RATIO_16_9)
    item.optString("subtitle").takeIf { it.isNotBlank() }?.let(builder::setDescription)
    item.optString("imageUrl").takeIf { it.isNotBlank() }
      ?.let { builder.setPosterArtUri(Uri.parse(it)) }
    watchNext.optInt("positionMs", 0).takeIf { it > 0 }
      ?.let(builder::setLastPlaybackPositionMillis)
    watchNext.optInt("durationMs", 0).takeIf { it > 0 }?.let(builder::setDurationMillis)

    val values = builder.build().toContentValues()
    values.put(WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_FLAG1, lastPlayed)
    // An update leaves out what is not named, and an episode set back to unwatched has no position.
    for (column in OPTIONAL_COLUMNS) {
      if (!values.containsKey(column)) values.putNull(column)
    }
    val resolver = context.contentResolver
    val updated = kept != null && resolver.update(uriOf(kept), values, null, null) > 0
    if (!updated) resolver.insert(WatchNextPrograms.CONTENT_URI, values)
  }

  private fun published(context: Context): Map<String, Entry> {
    val entries = mutableMapOf<String, Entry>()
    context.contentResolver.query(
      WatchNextPrograms.CONTENT_URI,
      arrayOf(
        WatchNextPrograms._ID,
        WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID,
        WatchNextPrograms.COLUMN_BROWSABLE,
        WatchNextPrograms.COLUMN_LAST_ENGAGEMENT_TIME_UTC_MILLIS,
        WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_FLAG1,
      ),
      null,
      null,
      null,
    )?.use { cursor ->
      while (cursor.moveToNext()) {
        val itemId = cursor.getString(1) ?: continue
        entries[itemId] = Entry(
          rowId = cursor.getLong(0),
          hidden = cursor.getInt(2) == 0,
          engagedAt = cursor.getLong(3),
          lastPlayed = cursor.getLong(4),
        )
      }
    }
    return entries
  }

  private fun delete(context: Context, entry: Entry) {
    context.contentResolver.delete(uriOf(entry), null, null)
  }

  private fun uriOf(entry: Entry): Uri =
    ContentUris.withAppendedId(WatchNextPrograms.CONTENT_URI, entry.rowId)
}
