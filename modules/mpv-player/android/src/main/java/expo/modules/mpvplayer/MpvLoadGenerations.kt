package expo.modules.mpvplayer

import android.util.Log
import org.json.JSONArray
import org.json.JSONException

/**
 * Tells the file mpv is playing apart from the one the latest load() asked for. Until mpv starts
 * the new file, event-thread clock values still describe the old one, and one stale value near its
 * end would mark the new item played. A start is matched to its load by its playlist entry, not by
 * order: a load replaced before mpv got to its file never starts.
 */
internal class MpvLoadGenerations {
    private val lock = Any()
    // Loads whose file mpv has not started yet, oldest first: entry id (null if unread) to generation.
    private val pending = ArrayDeque<Pair<Long?, Long>>()
    // The entry mpv last started, for a start that beats load() to recording its entry.
    private var startedEntryId: Long? = null
    @Volatile private var requested = 0L
    @Volatile private var active = 0L

    fun begin(): Long = synchronized(lock) { ++requested }

    /** [begin], unless a load has begun since [generation] was the latest: then null. */
    fun beginAfter(generation: Long): Long? =
        synchronized(lock) { if (generation == requested) ++requested else null }

    val latest: Long
        get() = requested

    fun queue(generation: Long, entryId: Long?) {
        synchronized(lock) {
            pending.addLast(entryId to generation)
            if (entryId != null && entryId == startedEntryId) activateAt(pending.lastIndex)
        }
    }

    /** Event thread, at MPV_EVENT_START_FILE. Returns whether a load became current. */
    fun onStartFile(entryId: Long?): Boolean = synchronized(lock) {
        startedEntryId = entryId
        if (entryId == null) return@synchronized false
        // A load whose entry id could not be read falls back to order, or it holds every position back.
        val index = pending.indexOfFirst { it.first == entryId }.takeIf { it >= 0 }
            ?: pending.indexOfFirst { it.first == null }
        if (index < 0) return@synchronized false
        activateAt(index)
        true
    }

    private fun activateAt(index: Int) {
        active = pending[index].second
        // The loads queued before it were replaced before mpv got to their file.
        repeat(index + 1) { pending.removeFirst() }
    }

    fun reset() {
        synchronized(lock) {
            pending.clear()
            startedEntryId = null
            active = 0
        }
    }

    val current: Long?
        get() = active.takeIf { it == requested }

    /**
     * Runs [write] if its value belongs to the latest load's file, and returns that generation.
     * Atomic with [begin], so a value read before a load cannot land in the cache that load seeded.
     */
    fun ifCurrent(write: () -> Unit): Long? = synchronized(lock) { current?.also { write() } }

    fun isLatest(generation: Long): Boolean = generation == requested
}

/**
 * The playlist entry mpv is playing, or null once a newer load took it out. Read at the start
 * event, as this binding passes no event data, so a late read can name a replacement.
 */
internal fun MPVLib.playingEntryId(): Long? {
    val playlist = getPropertyString("playlist") ?: return null
    return try {
        val entries = JSONArray(playlist)
        (0 until entries.length())
            .map { entries.getJSONObject(it) }
            .firstOrNull { it.optBoolean("playing") }
            ?.optLong("id")
    } catch (e: JSONException) {
        Log.w("MPVLayerRenderer", "Unreadable playlist at start of file: ${e.message}")
        null
    }
}
