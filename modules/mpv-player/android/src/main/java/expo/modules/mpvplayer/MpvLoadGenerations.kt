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
    // The load between its loadfile and [queue]; 0 for none. A server that refuses at once can beat it there.
    private var underWay = 0L
    // The load whose file mpv started and has not given up since; 0 for none.
    private var started = 0L
    @Volatile private var requested = 0L
    @Volatile private var active = 0L

    fun begin(): Long = synchronized(lock) { ++requested }

    /** [begin], unless a load has begun since [generation] was the latest: then null. */
    fun beginAfter(generation: Long): Long? =
        synchronized(lock) { if (generation == requested) ++requested else null }

    val latest: Long
        get() = requested

    /** Just before the loadfile of [generation]. */
    fun loading(generation: Long) {
        synchronized(lock) { underWay = generation }
    }

    /** Once that loadfile has made its playlist entry. */
    fun queue(generation: Long, entryId: Long?) {
        synchronized(lock) {
            underWay = 0L
            // Its file already started.
            if (generation == active) return@synchronized
            pending.addLast(entryId to generation)
        }
    }

    /**
     * Event thread, at MPV_EVENT_START_FILE, with the entry mpv is playing: null when a newer load
     * took the file out, or when mpv gave it up before this could be read. Returns whether a load
     * became current.
     */
    fun onStartFile(entryId: Long?): Boolean = synchronized(lock) {
        // Nothing else was waiting to start, so this is the file of the load on its way to queue().
        if (pending.isEmpty() && underWay != 0L) return@synchronized activateUnderWay()
        if (entryId == null) {
            // Only when the latest load is the only one waiting can the file have been no other's.
            if (pending.size != 1 || pending.first().second != requested) return@synchronized false
            activateAt(0)
            return@synchronized true
        }
        // A load whose entry id could not be read falls back to order, or it holds every position back.
        val index = pending.indexOfFirst { it.first == entryId }.takeIf { it >= 0 }
            ?: pending.indexOfFirst { it.first == null }
        if (index >= 0) {
            activateAt(index)
            return@synchronized true
        }
        if (underWay == 0L) return@synchronized false
        activateUnderWay()
    }

    /**
     * Event thread, at MPV_EVENT_IDLE: the latest load, once, when mpv gave its file up; else null.
     * mpv goes idle when nothing is left to play. The end of a file pauses instead (keep-open), and
     * the idle of the stop before a load comes before the new file starts, so an idle after that
     * start means the file did not open. libmpv 1.0 passes no reason with MPV_EVENT_END_FILE.
     *
     * [idleNow] is mpv's idle-active: false when a later loadfile has run, whose file the entry read at
     * an earlier start may have named, so this idle is only the stop between the two.
     */
    fun onIdle(idleNow: Boolean): Long? = synchronized(lock) {
        if (!idleNow) return@synchronized null
        val failed = started.takeIf { it != 0L && it == requested }
        started = 0L
        failed
    }

    private fun activateUnderWay(): Boolean {
        active = underWay
        started = underWay
        // Every load still waiting was replaced by it.
        pending.clear()
        return true
    }

    private fun activateAt(index: Int) {
        active = pending[index].second
        started = active
        // The loads queued before it were replaced before mpv got to their file.
        repeat(index + 1) { pending.removeFirst() }
    }

    fun reset() {
        synchronized(lock) {
            pending.clear()
            underWay = 0L
            started = 0L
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
