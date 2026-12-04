@file:OptIn(androidx.media3.common.util.UnstableApi::class)

package expo.modules.mpvplayer.nativeplayer.engine

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import android.util.Log
import android.view.Gravity
import android.view.Surface
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.text.CueGroup
import androidx.media3.common.VideoSize
import androidx.media3.exoplayer.DecoderReuseEvaluation
import androidx.media3.exoplayer.ExoPlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import androidx.media3.datasource.DefaultDataSource
import java.io.File
import java.io.IOException
import java.lang.ref.WeakReference
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.ceil
import expo.modules.mpvplayer.DeviceKind
import expo.modules.mpvplayer.redactStreamUrls
import expo.modules.mpvplayer.MpvPauseReport
import expo.modules.mpvplayer.nativeplayer.MpvOwnership

/**
 * Media3/ExoPlayer [PlayerEngine] for the native chrome. It mirrors the JS route's ExoPlayerView
 * (modules/exoplayer-player); the session owns the SurfaceView (the engine sizes it for zoom),
 * and subtitles draw into the engine's [subtitleOverlay].
 *
 * Threading: the module layer reads tracks and technical info on a background thread and some
 * setters arrive off-main, but Media3 is main-only, so player calls post to main and the getters
 * return snapshots kept on main.
 *
 * Around it: [ExoPlayerFactory] builds the player, [ExoSubtitleStyle] draws subtitles,
 * [buildTrackLists] maps tracks to ids, [ExoTechnicalInfo] and [StallWatchdog].
 */
class ExoPlayerEngine(private val context: Context) : PlayerEngine {

    companion object {
        private const val TAG = "ExoPlayerEngine"
        private const val PROGRESS_INTERVAL_MS = 1000L

        // See StallWatchdog and exoplayer-engine-loads.
        private const val STALL_RELOAD_AFTER_MS = 10_000L
        private const val MAX_STALL_RELOADS_PER_EPISODE = 5

        // Off-main reader for local sidecar files added from the main thread.
        private val sidecarReadExecutor: ExecutorService = Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "ExoSidecarSubReader").apply { isDaemon = true }
        }
    }

    override var delegate: TransportEngine.Delegate? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    /** From [updateSurfaceSize]; drives the zoom layout. */
    private var viewportWidth = 0
    private var viewportHeight = 0

    private var surfaceView: SurfaceView? = null

    private var player: ExoPlayer? = null

    private val subtitles = ExoSubtitleStyle(context)

    /** Stacked over the video surface, under the chrome. */
    override val subtitleOverlay: View = subtitles.view

    // From MpvOwnership.claim: a chrome and an embedded view never run at once.
    @Volatile private var pendingOwnershipToken: Any? = null
    @Volatile private var activeOwnershipToken: Any? = null
    @Volatile private var isRunning = false

    /** Retained across player re-creation. */
    private var isMuted = false
    private var volumeBoostPercent = 100

    /** Set by recovery callers so the post-reload state follows the play intent. */
    @Volatile override var playbackResumeIntent: Boolean = false

    private var currentUrl: String? = null
    // The item an audio renderer failure was already retried for.
    private var audioRecoveryAttemptedForUrl: String? = null
    private var currentHeaders: Map<String, String>? = null
    private var currentLoop: Boolean = false
    private var currentExternalSubtitles: List<String> = emptyList()
    // What the last load was given, without later addSubtitleFile adds: the same-stream guard uses it.
    private var suppliedExternalSubtitles: List<String> = emptyList()
    private var pendingConfig: VideoLoadConfig? = null
    private var tracksReadyFired: Boolean = false

    private val stallWatchdog = StallWatchdog(STALL_RELOAD_AFTER_MS, MAX_STALL_RELOADS_PER_EPISODE)

    /** Retained across player re-creation: a rebuilt ExoPlayer starts at 1x. */
    private var playbackSpeed = 1f

    // The resume position given to setMediaSource; seekTo drops the JS layer's matching re-seek.
    private var loadStartPositionMs: Long = 0L
    @Volatile private var seekReportGeneration = 0L
    private var seekReportRequestId: Long? = null

    private var sideLoadedSubs: List<MediaItem.SubtitleConfiguration> = emptyList()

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
    @Volatile private var currentSubtitleId: Int = 0
    @Volatile private var currentAudioId: Int = 0

    @Volatile private var cachedSubtitleTracks: List<Map<String, Any>> = emptyList()
    @Volatile private var cachedAudioTracks: List<Map<String, Any>> = emptyList()

    private var isZoomedToFill: Boolean = false
    private var currentVideoAspectRatio: Float? = null

    private val technicalInfo = ExoTechnicalInfo()

    // Main-thread snapshots for the getters, read off-main.
    @Volatile private var cachedPositionSec: Double = 0.0
    @Volatile private var cachedDurationSec: Double = 0.0
    @Volatile private var cachedCacheSeconds: Double = 0.0
    @Volatile private var cachedPlayWhenReady: Boolean = false
    @Volatile private var cachedVideoWidth: Int = 0
    @Volatile private var cachedVideoHeight: Int = 0

    override val isTv: Boolean = DeviceKind.isTelevision(context)

    // MARK: - Ownership / lifecycle

    override fun start(owner: PlayerEngine.Owner, onStarted: () -> Unit) {
        if (isRunning || pendingOwnershipToken != null) return
        val mpvOwner = when (owner) {
            PlayerEngine.Owner.EMBEDDED_VIEW -> MpvOwnership.Owner.EMBEDDED_VIEW
            PlayerEngine.Owner.NATIVE_SESSION -> MpvOwnership.Owner.NATIVE_SESSION
        }
        val ownershipToken = Any()
        pendingOwnershipToken = ownershipToken

        MpvOwnership.claim(mpvOwner, ownershipToken) {
            val startAction = Runnable {
                if (pendingOwnershipToken !== ownershipToken) {
                    MpvOwnership.release(ownershipToken)
                    return@Runnable
                }
                pendingOwnershipToken = null
                activeOwnershipToken = ownershipToken
                isRunning = true
                Log.i(TAG, "ExoPlayer engine started (owner=$owner)")
                onStarted()
            }
            if (Looper.myLooper() == Looper.getMainLooper()) {
                startAction.run()
            } else {
                mainHandler.post(startAction)
            }
        }
    }

    override fun stop() {
        invalidateSeekReports()
        sidecarLoadGeneration++
        mainHandler.removeCallbacksAndMessages(sidecarCallbackToken)
        stopSidecarCueClock()
        val pendingToken = pendingOwnershipToken
        val activeToken = activeOwnershipToken
        if (!isRunning && pendingToken == null && activeToken == null) return

        pendingOwnershipToken = null
        pendingToken?.let(MpvOwnership::cancel)
        activeOwnershipToken = null
        isRunning = false

        stopProgressLoop()
        mainHandler.post {
            clearSidecarTracks()
            releasePlayer()
            activeToken?.let(MpvOwnership::release)
        }
    }

    // MARK: - Surface

    override fun attachSurfaceView(surfaceView: SurfaceView) {
        this.surfaceView = surfaceView
        // A player created later picks the view up in ensurePlayer().
        player?.setVideoSurfaceView(surfaceView)
        updateVideoSurfaceLayout()
    }

    /** A no-op: with setVideoSurfaceView, Media3 re-attaches on surfaceCreated itself. */
    override fun detachSurface() {}

    override fun updateSurfaceSize(width: Int, height: Int) {
        viewportWidth = width
        viewportHeight = height
        updateVideoSurfaceLayout()
    }

    // MARK: - Loading

    override fun load(config: VideoLoadConfig) = load(config, force = false)

    /** [retry] is the stall watchdog's own reload; see [StallWatchdog.onReload]. */
    private fun load(config: VideoLoadConfig, force: Boolean, retry: Boolean = false) {
        // A replayed load of the running stream is skipped; recovery reloads the same URL on
        // purpose and passes force.
        if (!force && isRunning(config)) return

        Log.i(
            TAG,
            "load: url=" + redactStreamUrls(config.url) +
                " startPosition=" + config.startPosition +
                " force=" + force +
                " priorState=" + player?.playbackState,
        )

        invalidateSeekReports()
        // Every load gets a fresh player: reusing the ended one stalled a next-episode swap for
        // minutes (see exoplayer-engine-loads).
        releasePlayer()
        // releasePlayer drops the listener before media3's parting empty cues.
        subtitles.showCues(emptyList())
        if (!force) {
            sidecarLoadGeneration++
            mainHandler.removeCallbacksAndMessages(sidecarCallbackToken)
            clearSidecarTracks()
        }
        currentUrl = config.url
        currentHeaders = config.headers
        currentLoop = config.loop
        currentExternalSubtitles = config.externalSubtitles ?: emptyList()
        if (!force) suppliedExternalSubtitles = currentExternalSubtitles
        pendingConfig = config
        // Per load, unlike the JS route's view: the chrome re-applies its picks on each one.
        tracksReadyFired = false
        // Only a new load earns a fresh reload budget; the engine's own reloads keep counting.
        if (force) stallWatchdog.onReload(retry) else stallWatchdog.onNewLoad()
        cachedVideoWidth = 0
        cachedVideoHeight = 0
        currentVideoAspectRatio = null

        delegate?.onLoadingChanged(true)

        ensurePlayer()
        loadInternal(config)
        if (force) {
            rebindSidecarTrackAfterReload()
        }
        // A fresh player starts paused without an event, so the old "playing" would linger.
        // Not for the engine's own reloads, whose caller restores play at once.
        cachedPlayWhenReady = false
        if (force) return
        MpvPauseReport(
            paused = true,
            position = null,
            duration = cachedDurationSec,
            cacheSeconds = 0.0,
        ).deliver(
            onProgress = { position, duration, cache ->
                delegate?.onPositionChanged(position, duration, cache)
            },
            onPause = { isPaused -> delegate?.onPauseChanged(isPaused) },
        )
    }

    /**
     * Whether [config] is the load already running. The sidecars count: a remote-path source keeps
     * its URL across negotiations and may change only them.
     */
    private fun isRunning(config: VideoLoadConfig): Boolean =
        player != null &&
            currentUrl == config.url &&
            currentLoop == config.loop &&
            suppliedExternalSubtitles == (config.externalSubtitles ?: emptyList<String>())

    private fun releasePlayer() {
        stopSidecarCueClock()
        val p = player ?: return
        p.removeListener(playerListener)
        p.removeAnalyticsListener(analyticsListener)
        p.release()
        player = null
    }

    private fun ensurePlayer() {
        if (player != null) return

        val exo = ExoPlayerFactory.build(context)

        exo.addListener(playerListener)
        exo.addAnalyticsListener(analyticsListener)
        exo.repeatMode = Player.REPEAT_MODE_OFF
        exo.videoScalingMode = C.VIDEO_SCALING_MODE_SCALE_TO_FIT
        // A fresh player starts at full volume and 1x; nothing re-sends them for a reload.
        exo.volume = effectiveVolume()
        exo.playbackParameters = PlaybackParameters(playbackSpeed)
        surfaceView?.let { exo.setVideoSurfaceView(it) }
        player = exo

        subtitles.apply()
    }

    private fun loadInternal(config: VideoLoadConfig) {
        val p = player ?: return

        // The headers go only to the stream's host and port; an http to https redirect is followed.
        val httpFactory = UpgradeRedirectDataSource.Factory(config.headers ?: emptyMap(), config.url)
        val dataSourceFactory = DefaultDataSource.Factory(context, httpFactory)

        val mediaItem = buildMediaItem(config)
        val sourceFactory = DefaultMediaSourceFactory(dataSourceFactory)
        val mediaSource = sourceFactory.createMediaSource(mediaItem)

        // Prepared at the resume position: a seek after prepare() replays the opening seconds.
        val startMs = config.startPosition?.let { sp ->
            if (sp > 0) (sp * 1000).toLong() else C.TIME_UNSET
        } ?: C.TIME_UNSET
        loadStartPositionMs = if (startMs != C.TIME_UNSET) startMs else 0L

        p.setMediaSource(mediaSource, startMs)
        p.prepare()
        // Load only: the session calls play(), as for mpv.

        startProgressLoop()
    }

    private fun buildMediaItem(config: VideoLoadConfig): MediaItem {
        val builder = MediaItem.Builder().setUri(config.url)

        val subs = config.externalSubtitles
        if (!subs.isNullOrEmpty()) {
            val subtitleConfigs = subs.mapNotNull { subUrl ->
                val mime = mimeTypeForSubtitleUrl(subUrl) ?: return@mapNotNull null
                // No default flag: a fresh player would show a flagged sidecar on its own until
                // the session's pick lands.
                MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                    .setMimeType(mime)
                    .setId(SIDELOAD_ID_PREFIX + subUrl)
                    .build()
            }
            sideLoadedSubs = subtitleConfigs
            builder.setSubtitleConfigurations(subtitleConfigs)
        } else {
            sideLoadedSubs = emptyList()
        }

        return builder.build()
    }

    // MARK: - Transport

    override fun play() = post { player?.play() }

    override fun pause() = post { player?.pause() }

    override fun togglePause() = post {
        player?.let { it.playWhenReady = !it.playWhenReady }
    }

    override fun seekTo(seconds: Double) = post { seekToOnMain(seconds, null, exact = false) }

    override fun seekToTracked(seconds: Double, exact: Boolean, requestId: Long) {
        val generation = seekReportGeneration
        post {
            if (generation != seekReportGeneration) return@post
            seekToOnMain(seconds, requestId, exact)
        }
    }

    private fun seekToOnMain(seconds: Double, requestId: Long?, exact: Boolean) {
        val p = player ?: return
        seekReportRequestId = requestId
        val targetMs = (seconds * 1000).toLong()
        // Drops the first seek after a load when it repeats the resume position.
        if (!exact && loadStartPositionMs > 0 && Math.abs(targetMs - loadStartPositionMs) <= 100L) {
            loadStartPositionMs = 0L
            if (p.playbackState == Player.STATE_READY) reportSeekCompletion(p)
            return
        }
        loadStartPositionMs = 0L
        stallWatchdog.onSeek()
        p.seekTo(targetMs)
        // A buffered seek can stay READY without another state change.
        if (p.playbackState == Player.STATE_READY) reportSeekCompletion(p)
    }

    private fun invalidateSeekReports() {
        seekReportGeneration++
        seekReportRequestId = null
    }

    override fun seekBy(seconds: Double) = post {
        val p = player ?: return@post
        val target = (p.currentPosition + seconds * 1000).coerceAtLeast(0.0)
        stallWatchdog.onSeek()
        p.seekTo(target.toLong())
    }

    override fun setSpeed(speed: Double) = post {
        playbackSpeed = speed.toFloat()
        player?.playbackParameters = PlaybackParameters(playbackSpeed)
        if (activeSidecarUrl != null) {
            updateSidecarCueClock()
        }
    }

    override fun getSpeed(): Double {
        // playbackParameters is main-only, and the chrome keeps the speed in its view model.
        return 1.0
    }

    /** Mutes the engine, not the device. Retained across player re-creation. */
    override fun setMute(muted: Boolean) {
        isMuted = muted
        post { player?.volume = effectiveVolume() }
    }

    /** Media3's volume tops out at 1, so a boost above 100 % does nothing here. */
    override fun setVolumeBoost(percent: Int) {
        volumeBoostPercent = percent
        post { player?.volume = effectiveVolume() }
    }

    private fun effectiveVolume(): Float =
        if (isMuted) 0f else (volumeBoostPercent / 100f).coerceIn(0f, 1f)

    override fun getChapters(): List<Map<String, Any>> = emptyList()

    /**
     * Prepares the item again, once, after an audio renderer failed: a passthrough track stays
     * mapped to the bitstream renderer after the sink stops taking it (TV off, a headset
     * connects). Inferred from a crash report, not reproduced.
     */
    private fun recoverFromAudioRendererError(error: PlaybackException): Boolean {
        val p = player ?: return false
        val rendererError = error as? ExoPlaybackException ?: return false
        if (rendererError.type != ExoPlaybackException.TYPE_RENDERER) return false
        val mimeType = rendererError.rendererFormat?.sampleMimeType ?: return false
        if (!MimeTypes.isAudio(mimeType)) return false
        val url = currentUrl ?: return false
        if (audioRecoveryAttemptedForUrl == url) return false
        audioRecoveryAttemptedForUrl = url
        Log.w(TAG, "Audio renderer failed (${error.errorCodeName}), preparing again", error)
        p.prepare()
        return true
    }

    /** Message, error code name and cause class: the message alone hides which failure it was. */
    private fun describePlaybackError(error: PlaybackException): String {
        val message = error.message ?: "Unknown playback error"
        val cause = error.cause?.javaClass?.simpleName
        return listOfNotNull(message, error.errorCodeName, cause).joinToString(" | ")
    }

    override fun reloadCurrentItem() = reloadCurrent(retry = false)

    private fun reloadCurrent(retry: Boolean) {
        val url = currentUrl ?: return
        load(
            VideoLoadConfig(
                url = url,
                headers = currentHeaders,
                startPosition = cachedPositionSec,
                initialAudioId = currentAudioId,
                // An active sidecar rebinds in load(force = true); its id could name a Media3 track.
                initialSubtitleId = if (activeSidecarUrl != null) null else currentSubtitleId,
                loop = currentLoop,
                externalSubtitles = currentExternalSubtitles,
            ),
            force = true,
            retry = retry,
        )
    }

    // MARK: - Resume recovery

    override fun isVideoOutputBroken(): Boolean {
        val p = player ?: return false
        return p.playbackState == Player.STATE_IDLE || p.playerError != null
    }

    override fun recoverVideoOutput(surface: Surface?) {
        val url = currentUrl ?: return
        Log.w(TAG, "recoverVideoOutput: reloading current item at " + cachedPositionSec + "s")
        // The rebuilt player gets surfaceView in ensurePlayer().
        load(
            VideoLoadConfig(
                url = url,
                headers = currentHeaders,
                startPosition = cachedPositionSec,
                initialAudioId = currentAudioId,
                initialSubtitleId = if (activeSidecarUrl != null) null else currentSubtitleId,
                loop = currentLoop,
                externalSubtitles = currentExternalSubtitles,
            ),
            force = true,
        )
        if (playbackResumeIntent) play() else pause()
    }

    // MARK: - Tracks (bridge id scheme)

    override fun getSubtitleTracks(): List<Map<String, Any>> = cachedSubtitleTracks

    override fun setSubtitleTrack(trackId: Int) {
        subtitleSelectionGeneration.incrementAndGet()
        post { applySubtitleTrack(trackId) }
    }

    private fun applySubtitleTrack(trackId: Int) {
        val p = player ?: return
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

    override fun disableSubtitles() {
        subtitleSelectionGeneration.incrementAndGet()
        post {
            deactivateSidecarTrack()
            currentSubtitleId = 0
            val p = player ?: return@post
            val params = p.trackSelectionParameters.buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
            p.trackSelectionParameters = params
        }
    }

    override fun getCurrentSubtitleTrack(): Int = currentSubtitleId

    override fun addSubtitleFile(url: String, select: Boolean) {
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

        if (player == null) return
        val existing = runtimeSidecarTracks.firstOrNull { it.url == url }
        if (existing != null) {
            if (select) {
                val entry = subtitleTrackList.firstOrNull { it.sidecar?.url == url }
                val p = player
                if (entry != null && p != null) {
                    selectSidecarTrack(p, entry.id, existing)
                }
            }
            return
        }

        val engineRef = WeakReference(this)
        sidecarReadExecutor.execute {
            val track = readAndParseSidecar(file, mime) ?: return@execute
            val engine = engineRef.get() ?: return@execute
            engine.postSidecarCallback {
                engine.registerSidecarTrack(generation, selection, url, track, select)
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

    private fun registerSidecarTrack(
        generation: Long,
        selection: Long,
        url: String,
        cueTrack: SidecarCueTrack,
        select: Boolean,
    ) {
        if (generation != sidecarLoadGeneration) return
        val p = player ?: return

        val sidecar = SidecarTrack(url, cueTrack)
        val existingIndex = runtimeSidecarTracks.indexOfFirst { it.url == url }
        if (existingIndex >= 0) {
            runtimeSidecarTracks[existingIndex] = sidecar
        } else {
            runtimeSidecarTracks.add(sidecar)
        }

        rebuildTrackMaps(p.currentTracks)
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
        stopSidecarCueClock()
        if (wasActive) {
            subtitles.showCues(emptyList())
        }
    }

    private fun clearSidecarTracks() {
        stopSidecarCueClock()
        runtimeSidecarTracks.clear()
        activeSidecarUrl = null
        currentSubtitleId = 0
        subtitleTrackList = emptyList()
        cachedSubtitleTracks = emptyList()
    }

    // The rebuilt player has no tracks until onTracksChanged; the old lists stand till then.
    private fun rebindSidecarTrackAfterReload() {
        val p = player ?: return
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

    private fun updateSidecarCueClock() {
        stopSidecarCueClock()
        val track = activeSidecarTrack() ?: return
        val p = player ?: return
        val positionUs = p.currentPosition.coerceAtLeast(0L) * 1000L
        subtitles.showCues(track.cueTrack.cuesAt(positionUs))
        if (!p.isPlaying) return
        val nextBoundaryUs = track.cueTrack.nextBoundaryAfter(positionUs) ?: return
        val speed = p.playbackParameters.speed.takeIf { it > 0f }
            ?: playbackSpeed.takeIf { it > 0f }
            ?: 1f
        // At least 1 ms, or a sub-millisecond boundary spins on Media3's millisecond clock.
        val delayMs = ceil((nextBoundaryUs - positionUs) / (speed * 1000.0))
            .toLong()
            .coerceAtLeast(1L)
        mainHandler.postDelayed(sidecarCueRunnable, delayMs)
    }

    private fun stopSidecarCueClock() {
        mainHandler.removeCallbacks(sidecarCueRunnable)
    }

    override fun getAudioTracks(): List<Map<String, Any>> = cachedAudioTracks

    override fun setAudioTrack(trackId: Int) = post {
        val p = player ?: return@post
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

    override fun getCurrentAudioTrack(): Int = currentAudioId

    private fun rebuildTrackMaps(tracks: Tracks?) {
        if (tracks == null) return
        val lists = buildTrackLists(tracks, runtimeSidecarTracks)
        subtitleTrackList = lists.subtitles
        audioTrackList = lists.audios
        cachedSubtitleTracks = lists.subtitleMaps
        cachedAudioTracks = lists.audioMaps
    }

    private fun syncCurrentSubtitleIdFromSelection(tracks: Tracks) {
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

    private fun applyInitialTrackSelections() {
        val cfg = pendingConfig ?: return

        if (cfg.initialAudioId != null && cfg.initialAudioId > 0) {
            setAudioTrack(cfg.initialAudioId)
        }
        // No initial id means JS picks on onTracksReady, by URL.
        val initialSub = cfg.initialSubtitleId
        if (initialSub != null) {
            if (initialSub <= 0) disableSubtitles() else setSubtitleTrack(initialSub)
        }

        // Once per source load.
        pendingConfig = null
    }

    // MARK: - Subtitle rendering (ExoSubtitleStyle)

    override fun setSubtitlePosition(position: Int) = subtitles.setPosition(position)

    override fun setSubtitleScale(scale: Double) = subtitles.setScale(scale)

    override fun setSubtitleMarginY(margin: Int) = subtitles.setMarginY(margin)

    override fun setSubtitleAlignX(alignment: String) {
        // Media3 cues follow their authored alignment; no override exists.
    }

    override fun setSubtitleAlignY(alignment: String) = subtitles.setAlignY(alignment)

    override fun setSubtitleStyle(config: Map<String, Any>) = subtitles.setStyle(config)

    override fun setSubtitleFontSize(size: Int) = subtitles.setFontSize(size)

    override fun setSubtitleBorderStyle(style: String) = subtitles.setBorderStyle(style)

    override fun setSubtitleBackgroundColor(color: String) = subtitles.setBackgroundColor(color)

    // mpv-only settings, also unsupported on the JS route's ExoPlayer.
    override fun setSubtitleAssOverride(mode: String) {}

    override fun setSubtitleDelay(seconds: Double) {}

    override fun setAudioDelay(seconds: Double) {}

    override fun setDialogueBoost(enabled: Boolean) {}

    override fun setMonoDownmix(enabled: Boolean) {}

    // MARK: - Video scaling

    override fun setZoomedToFill(zoomed: Boolean) {
        isZoomedToFill = zoomed
        updateVideoSurfaceLayout()
    }

    /** Sizes the session's SurfaceView: zoom crops the overflow, fit letterboxes. */
    private fun updateVideoSurfaceLayout() {
        val surface = surfaceView ?: return
        val aspectRatio = currentVideoAspectRatio ?: return
        val viewWidth = viewportWidth
        val viewHeight = viewportHeight
        if (viewWidth <= 0 || viewHeight <= 0 || !aspectRatio.isFinite()) return

        val viewAspectRatio = viewWidth.toFloat() / viewHeight

        val surfaceWidth: Int
        val surfaceHeight: Int
        if (isZoomedToFill) {
            if (aspectRatio > viewAspectRatio) {
                surfaceHeight = viewHeight
                surfaceWidth = (viewHeight * aspectRatio).toInt()
            } else {
                surfaceWidth = viewWidth
                surfaceHeight = (viewWidth / aspectRatio).toInt()
            }
        } else {
            if (aspectRatio > viewAspectRatio) {
                surfaceWidth = viewWidth
                surfaceHeight = (viewWidth / aspectRatio).toInt()
            } else {
                surfaceHeight = viewHeight
                surfaceWidth = (viewHeight * aspectRatio).toInt()
            }
        }

        val lp = surface.layoutParams
        if (
            lp is FrameLayout.LayoutParams &&
            lp.width == surfaceWidth &&
            lp.height == surfaceHeight &&
            lp.gravity == Gravity.CENTER
        ) {
            return
        }
        surface.layoutParams = FrameLayout.LayoutParams(surfaceWidth, surfaceHeight).apply {
            gravity = Gravity.CENTER
        }
    }

    // MARK: - Technical info

    override fun getTechnicalInfo(): Map<String, Any> = technicalInfo.latest

    // MARK: - Listeners

    private val analyticsListener = object : AnalyticsListener {
        override fun onVideoDecoderInitialized(
            eventTime: AnalyticsListener.EventTime,
            decoderName: String,
            initializedTimestampMs: Long,
        ) {
            technicalInfo.onVideoDecoderInitialized(decoderName)
        }

        override fun onVideoInputFormatChanged(
            eventTime: AnalyticsListener.EventTime,
            format: Format,
            decoderReuseEvaluation: DecoderReuseEvaluation?,
        ) {
            // The rate the codec is configured with, which the HDMI frame-rate switch follows.
            Log.i(
                TAG,
                "Video input format: " + format.width + "x" + format.height +
                    " frameRate=" + format.frameRate,
            )
        }

        override fun onDroppedVideoFrames(
            eventTime: AnalyticsListener.EventTime,
            droppedFrames: Int,
            elapsedMs: Long,
        ) {
            technicalInfo.onDroppedFrames(droppedFrames)
        }

        override fun onLoadError(
            eventTime: AnalyticsListener.EventTime,
            loadEventInfo: LoadEventInfo,
            mediaLoadData: MediaLoadData,
            error: IOException,
            wasCanceled: Boolean,
        ) {
            // Per failed attempt, before the retry policy; a read timeout is a dead idle connection.
            Log.w(
                TAG,
                "Load error (" + (if (wasCanceled) "canceled" else "retrying") + ")" +
                    " @ " + redactStreamUrls(loadEventInfo.uri.toString()) + ": " +
                        redactStreamUrls(error.message ?: "unknown"),
            )
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onCues(cueGroup: CueGroup) {
            if (activeSidecarUrl != null) return
            subtitles.showCues(cueGroup.cues)
        }

        override fun onVideoSizeChanged(videoSize: VideoSize) {
            if (videoSize.width <= 0 || videoSize.height <= 0) return
            cachedVideoWidth = videoSize.width
            cachedVideoHeight = videoSize.height
            currentVideoAspectRatio =
                videoSize.width * videoSize.pixelWidthHeightRatio / videoSize.height
            delegate?.onVideoDimensionsChanged(videoSize.width, videoSize.height)
            updateVideoSurfaceLayout()
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            when (playbackState) {
                Player.STATE_BUFFERING -> {
                    // buffered near 0 is the source; a healthy buffer points at the decoder.
                    val p = player
                    if (p != null) {
                        val bufferedSec =
                            if (p.bufferedPosition > p.currentPosition) {
                                (p.bufferedPosition - p.currentPosition) / 1000.0
                            } else 0.0
                        Log.w(
                            TAG,
                            "Rebuffer: pos=" + (p.currentPosition / 1000) + "s" +
                                " buffered=" + bufferedSec + "s" +
                                " speed=" + p.playbackParameters.speed +
                                " playWhenReady=" + p.playWhenReady,
                        )
                    }
                    delegate?.onLoadingChanged(true)
                }
                Player.STATE_READY -> {
                    player?.let { reportSeekCompletion(it) }
                    delegate?.onLoadingChanged(false)
                    delegate?.onReadyToSeek()
                    // Arms the watchdog; READY never re-arms its budget.
                    stallWatchdog.onReady()
                    if (!tracksReadyFired) {
                        tracksReadyFired = true
                        rebuildTrackMaps(player?.currentTracks)
                        delegate?.onTracksReady()
                    }
                }
                Player.STATE_ENDED -> delegate?.onPlaybackEnded()
                else -> {}
            }
        }

        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            // The pause intent, even while buffering: mpv's `pause` property.
            cachedPlayWhenReady = playWhenReady
            val paused = !playWhenReady
            val currentPlayer = player
            if (paused && currentPlayer != null) cachePosition(currentPlayer)
            // The pause report persists the position, so it reads Media3's clock, not the 1 Hz cache.
            MpvPauseReport(
                paused,
                if (paused && currentPlayer != null) cachedPositionSec else null,
                cachedDurationSec,
                cachedCacheSeconds,
            ).deliver(
                onProgress = { position, duration, cache ->
                    delegate?.onPositionChanged(position, duration, cache)
                },
                onPause = { isPaused -> delegate?.onPauseChanged(isPaused) },
            )
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (activeSidecarUrl != null) {
                updateSidecarCueClock()
            }
        }

        override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
            if (activeSidecarUrl != null) {
                updateSidecarCueClock()
            }
        }

        override fun onPositionDiscontinuity(
            oldPosition: Player.PositionInfo,
            newPosition: Player.PositionInfo,
            reason: Int,
        ) {
            if (reason == Player.DISCONTINUITY_REASON_SEEK) {
                player?.takeIf { it.playbackState == Player.STATE_READY }?.let { reportSeekCompletion(it) }
            }
            if (activeSidecarUrl != null) {
                updateSidecarCueClock()
            }
        }

        override fun onPlayerErrorChanged(error: PlaybackException?) {
            // Null = a previous error was cleared (recovering), not a failure.
            if (error == null) return
            if (recoverFromAudioRendererError(error)) return
            val message = describePlaybackError(error)
            Log.e(TAG, "Player error: $message", error)
            delegate?.onError(message)
        }

        override fun onTracksChanged(tracks: Tracks) {
            rebuildTrackMaps(tracks)
            // Re-derived from the real selection first, so an explicit initial pick still wins.
            syncCurrentSubtitleIdFromSelection(tracks)
            applyInitialTrackSelections()
            technicalInfo.onTracksChanged(tracks)
        }
    }

    // MARK: - Progress loop

    private val progressRunnable = object : Runnable {
        override fun run() {
            val p = player ?: return
            technicalInfo.refresh(p)

            // No ticks while paused, like mpv; the chrome's clock interpolates.
            if (p.playWhenReady) {
                reportPosition(p)
            } else {
                cachePosition(p)
            }

            // Before the watchdog: its reload's stopProgressLoop must catch this posting.
            mainHandler.postDelayed(this, PROGRESS_INTERVAL_MS)

            checkStallWatchdog(p)
        }
    }

    /**
     * Reloads at the cached position, with fresh sockets, when playing has buffered against an
     * empty buffer for too long (see exoplayer-engine-loads).
     */
    private fun checkStallWatchdog(p: ExoPlayer) {
        val buffering = p.playbackState == Player.STATE_BUFFERING
        val bufferedSec =
            if (p.bufferedPosition > p.currentPosition) {
                (p.bufferedPosition - p.currentPosition) / 1000.0
            } else 0.0
        val starved = buffering && p.playWhenReady && bufferedSec < 0.5
        if (!stallWatchdog.shouldReload(starved, SystemClock.elapsedRealtime())) return

        Log.w(
            TAG,
            "Stall watchdog: buffering with an empty buffer while playing for " +
                (STALL_RELOAD_AFTER_MS / 1000) + "s — reloading at " +
                cachedPositionSec + "s (attempt " + stallWatchdog.reloads + "/" +
                MAX_STALL_RELOADS_PER_EPISODE + ")",
        )
        playbackResumeIntent = true
        reloadCurrent(retry = true)
        play()
    }

    private fun cachePosition(p: ExoPlayer) {
        val positionMs = p.currentPosition
        val durationMs = p.duration
        val bufferedMs = p.bufferedPosition
        cachedPositionSec = positionMs / 1000.0
        cachedDurationSec = if (durationMs > 0) durationMs / 1000.0 else 0.0
        cachedCacheSeconds =
            if (bufferedMs > positionMs) (bufferedMs - positionMs) / 1000.0 else 0.0
    }

    private fun reportPosition(p: ExoPlayer) {
        cachePosition(p)
        delegate?.onPositionChanged(cachedPositionSec, cachedDurationSec, cachedCacheSeconds)
    }

    private fun reportSeekCompletion(p: ExoPlayer) {
        cachePosition(p)
        val requestId = seekReportRequestId
        seekReportRequestId = null
        val position = cachedPositionSec
        val duration = cachedDurationSec
        val cache = cachedCacheSeconds
        if (requestId != null) delegate?.onSeekCompleted(requestId, position, duration, cache)
        else delegate?.onPositionChanged(position, duration, cache)
    }

    private fun startProgressLoop() {
        stopProgressLoop()
        mainHandler.postDelayed(progressRunnable, PROGRESS_INTERVAL_MS)
    }

    private fun stopProgressLoop() {
        mainHandler.removeCallbacks(progressRunnable)
    }

    // MARK: - State snapshots

    override val videoWidth: Int get() = cachedVideoWidth
    override val videoHeight: Int get() = cachedVideoHeight
    override val isPausedState: Boolean get() = !cachedPlayWhenReady
    override val currentPosition: Double get() = cachedPositionSec
    override val duration: Double get() = cachedDurationSec

    /** Media3 is main-only: run here on main, else post. */
    private fun post(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }
}
