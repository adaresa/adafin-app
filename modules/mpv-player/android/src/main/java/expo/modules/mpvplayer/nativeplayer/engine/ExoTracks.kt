@file:OptIn(androidx.media3.common.util.UnstableApi::class)

package expo.modules.mpvplayer.nativeplayer.engine

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.Log
import androidx.media3.common.C
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.ExoPlayer
import java.io.File
import java.io.IOException
import java.lang.ref.WeakReference
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.ceil

/**
 * The ExoPlayer engine's tracks: Media3's groups and the runtime sidecars under bridge ids, their
 * selection, and the cue clock that draws an active sidecar. Selections arrive off-main; Media3 is
 * main-only, so they post, and the getters return main-thread snapshots.
 */
internal class ExoTracks(
    private val player: () -> ExoPlayer?,
    private val subtitles: ExoSubtitleStyle,
    private val playbackSpeed: () -> Float,
) {
    private companion object {
        const val TAG = "ExoPlayerEngine"

        // Off-main reader for local sidecar files added from the main thread.
        val sidecarReadExecutor: ExecutorService = Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "ExoSidecarSubReader").apply { isDaemon = true }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    // Sidecars added mid-play through addSubtitleFile; the media source is left alone.
    private val sidecarCallbackToken = Any()
    @Volatile private var sidecarLoadGeneration = 0L
    // Bumped when a selection call arrives, so a sidecar still being read can tell a later pick.
    private val subtitleSelectionGeneration = AtomicLong()
    private val runtimeSidecarTracks = mutableListOf<SidecarTrack>()
    private var activeSidecarUrl: String? = null

    // Rebuilt on onTracksChanged.
    private var subtitleTrackList: List<TrackEntry> = emptyList()
    private var audioTrackList: List<TrackEntry> = emptyList()

    // Written on main, read off-main by the module layer.
    @Volatile var currentSubtitleId: Int = 0
        private set
    @Volatile var currentAudioId: Int = 0
        private set

    @Volatile var cachedSubtitleTracks: List<Map<String, Any>> = emptyList()
        private set
    @Volatile var cachedAudioTracks: List<Map<String, Any>> = emptyList()
        private set

    val hasActiveSidecar: Boolean get() = activeSidecarUrl != null

    fun setSubtitleTrack(trackId: Int) {
        subtitleSelectionGeneration.incrementAndGet()
        post { applySubtitleTrack(trackId) }
    }

    private fun applySubtitleTrack(trackId: Int) {
        val p = player() ?: return
        val entry = subtitleTrackList.firstOrNull { it.id == trackId } ?: return
        val sidecar = entry.sidecar
        if (sidecar != null) {
            selectSidecarTrack(p, entry.id, sidecar)
            return
        }
        // The groups can shrink before the next onTracksChanged refreshes the index.
        val matchedGroup =
            p.currentTracks.groups.getOrNull(entry.trackGroupIndex)?.mediaTrackGroup ?: return

        deactivateSidecarTrack()
        val params = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
            .setOverrideForType(TrackSelectionOverride(matchedGroup, entry.trackIndex))
            .build()
        p.trackSelectionParameters = params
        currentSubtitleId = trackId
    }

    fun disableSubtitles() {
        subtitleSelectionGeneration.incrementAndGet()
        post {
            deactivateSidecarTrack()
            currentSubtitleId = 0
            val p = player() ?: return@post
            val params = p.trackSelectionParameters.buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
            p.trackSelectionParameters = params
        }
    }

    fun addSubtitleFile(url: String, select: Boolean) {
        val mime = mimeTypeForSubtitleUrl(url) ?: return
        val file = localFileForUrl(url) ?: return
        val generation = sidecarLoadGeneration
        // A selecting add is itself a pick: it supersedes any sidecar still being read.
        val selection =
            if (select) subtitleSelectionGeneration.incrementAndGet() else subtitleSelectionGeneration.get()

        if (Looper.myLooper() != Looper.getMainLooper()) {
            val track = readAndParseSidecar(file, mime) ?: return
            postSidecarCallback { registerSidecarTrack(generation, selection, url, track, select) }
            return
        }

        if (player() == null) return
        val existing = runtimeSidecarTracks.firstOrNull { it.url == url }
        if (existing != null) {
            if (select) {
                val entry = subtitleTrackList.firstOrNull { it.sidecar?.url == url }
                val p = player()
                if (entry != null && p != null) {
                    selectSidecarTrack(p, entry.id, existing)
                }
            }
            return
        }

        val tracksRef = WeakReference(this)
        sidecarReadExecutor.execute {
            val track = readAndParseSidecar(file, mime) ?: return@execute
            val tracks = tracksRef.get() ?: return@execute
            tracks.postSidecarCallback {
                tracks.registerSidecarTrack(generation, selection, url, track, select)
            }
        }
    }

    private fun localFileForUrl(url: String): File? {
        val uri = Uri.parse(url)
        val path = when (uri.scheme) {
            "file" -> uri.path
            null -> url.takeIf { it.startsWith("/") }
            else -> null
        } ?: return null
        return File(path).takeIf { path.isNotEmpty() }
    }

    private fun readAndParseSidecar(file: File, mime: String): SidecarCueTrack? {
        val bytes = try {
            file.readBytes()
        } catch (e: IOException) {
            Log.w(TAG, "Failed to read sidecar subtitle ${file.name}: ${e.message}")
            return null
        } catch (e: SecurityException) {
            Log.w(TAG, "Permission denied reading sidecar subtitle ${file.name}: ${e.message}")
            return null
        }
        return SidecarCueTrack.parse(bytes, mime)
    }

    private fun postSidecarCallback(block: () -> Unit) {
        val msg = Message.obtain(mainHandler, block)
        msg.obj = sidecarCallbackToken
        mainHandler.sendMessage(msg)
    }

    /** Drops sidecar reads still in flight: they belong to the item being replaced. */
    fun cancelSidecarReads() {
        sidecarLoadGeneration++
        mainHandler.removeCallbacksAndMessages(sidecarCallbackToken)
    }

    private fun registerSidecarTrack(
        generation: Long,
        selection: Long,
        url: String,
        cueTrack: SidecarCueTrack,
        select: Boolean,
    ) {
        if (generation != sidecarLoadGeneration) return
        val p = player() ?: return

        val sidecar = SidecarTrack(url, cueTrack)
        val existingIndex = runtimeSidecarTracks.indexOfFirst { it.url == url }
        if (existingIndex >= 0) {
            runtimeSidecarTracks[existingIndex] = sidecar
        } else {
            runtimeSidecarTracks.add(sidecar)
        }

        rebuild(p.currentTracks)
        // A pick made while this file was being read wins over its select flag.
        val stillWanted = select && selection == subtitleSelectionGeneration.get()
        if (stillWanted || activeSidecarUrl == url) {
            val entry = subtitleTrackList.firstOrNull { it.sidecar?.url == url } ?: return
            selectSidecarTrack(p, entry.id, sidecar)
        }
    }

    private fun selectSidecarTrack(p: ExoPlayer, trackId: Int, sidecar: SidecarTrack) {
        activeSidecarUrl = sidecar.url
        currentSubtitleId = trackId
        val params = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
            .build()
        p.trackSelectionParameters = params
        updateSidecarCueClock()
    }

    private fun deactivateSidecarTrack() {
        val wasActive = activeSidecarUrl != null
        activeSidecarUrl = null
        stopCueClock()
        if (wasActive) {
            subtitles.showCues(emptyList())
        }
    }

    fun clearSidecars() {
        stopCueClock()
        runtimeSidecarTracks.clear()
        activeSidecarUrl = null
        currentSubtitleId = 0
        subtitleTrackList = emptyList()
        cachedSubtitleTracks = emptyList()
    }

    // The rebuilt player has no tracks until onTracksChanged; the old lists stand till then.
    fun rebindSidecarAfterReload() {
        val p = player() ?: return
        val active = activeSidecarTrack() ?: return
        val entry = subtitleTrackList.firstOrNull { it.sidecar?.url == active.url } ?: return
        selectSidecarTrack(p, entry.id, active)
    }

    private fun activeSidecarTrack(): SidecarTrack? {
        val url = activeSidecarUrl ?: return null
        return runtimeSidecarTracks.firstOrNull { it.url == url }
    }

    private val sidecarCueRunnable = Runnable {
        updateSidecarCueClock()
    }

    /** After a play, pause, seek or speed change. */
    fun refreshCueClock() {
        if (activeSidecarUrl != null) {
            updateSidecarCueClock()
        }
    }

    private fun updateSidecarCueClock() {
        stopCueClock()
        val track = activeSidecarTrack() ?: return
        val p = player() ?: return
        val positionUs = p.currentPosition.coerceAtLeast(0L) * 1000L
        subtitles.showCues(track.cueTrack.cuesAt(positionUs))
        if (!p.isPlaying) return
        val nextBoundaryUs = track.cueTrack.nextBoundaryAfter(positionUs) ?: return
        val speed = p.playbackParameters.speed.takeIf { it > 0f }
            ?: playbackSpeed().takeIf { it > 0f }
            ?: 1f
        // At least 1 ms, or a sub-millisecond boundary spins on Media3's millisecond clock.
        val delayMs = ceil((nextBoundaryUs - positionUs) / (speed * 1000.0))
            .toLong()
            .coerceAtLeast(1L)
        mainHandler.postDelayed(sidecarCueRunnable, delayMs)
    }

    fun stopCueClock() {
        mainHandler.removeCallbacks(sidecarCueRunnable)
    }

    fun setAudioTrack(trackId: Int) = post {
        val p = player() ?: return@post
        val entry = audioTrackList.firstOrNull { it.id == trackId } ?: return@post
        val matchedGroup =
            p.currentTracks.groups.getOrNull(entry.trackGroupIndex)?.mediaTrackGroup ?: return@post

        val params = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
            .setOverrideForType(TrackSelectionOverride(matchedGroup, entry.trackIndex))
            .build()
        p.trackSelectionParameters = params
        currentAudioId = trackId
    }

    fun rebuild(tracks: Tracks?) {
        if (tracks == null) return
        val lists = buildTrackLists(tracks, runtimeSidecarTracks)
        subtitleTrackList = lists.subtitles
        audioTrackList = lists.audios
        cachedSubtitleTracks = lists.subtitleMaps
        cachedAudioTracks = lists.audioMaps
    }

    /** Re-derived from the real selection, before the load's initial picks apply. */
    fun onTracksChanged(tracks: Tracks) {
        rebuild(tracks)
        val sidecarUrl = activeSidecarUrl
        if (sidecarUrl != null) {
            val sidecarEntry = subtitleTrackList.firstOrNull { it.sidecar?.url == sidecarUrl }
            if (sidecarEntry != null) {
                currentSubtitleId = sidecarEntry.id
                return
            }
        }
        val groups = tracks.groups
        val selected = subtitleTrackList.firstOrNull { entry ->
            entry.sidecar == null &&
                groups.getOrNull(entry.trackGroupIndex)?.isTrackSelected(entry.trackIndex) == true
        }
        currentSubtitleId = selected?.id ?: 0
    }

    fun applyInitialSelections(cfg: VideoLoadConfig) {
        if (cfg.initialAudioId != null && cfg.initialAudioId > 0) {
            setAudioTrack(cfg.initialAudioId)
        }
        // No initial id means JS picks on onTracksReady, by URL.
        val initialSub = cfg.initialSubtitleId
        if (initialSub != null) {
            if (initialSub <= 0) disableSubtitles() else setSubtitleTrack(initialSub)
        }
    }

    /** Media3 is main-only: run here on main, else post. */
    private fun post(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }
}
