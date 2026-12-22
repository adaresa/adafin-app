@file:OptIn(androidx.media3.common.util.UnstableApi::class)

package expo.modules.mpvplayer.nativeplayer.engine

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Surface
import android.view.SurfaceView
import android.view.View
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.text.CueGroup
import androidx.media3.common.VideoSize
import androidx.media3.exoplayer.ExoPlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.datasource.DefaultDataSource
import expo.modules.mpvplayer.DeviceKind
import expo.modules.mpvplayer.redactStreamUrls
import expo.modules.mpvplayer.MpvPauseReport
import expo.modules.mpvplayer.nativeplayer.MpvOwnership
import expo.modules.mpvplayer.nativeplayer.OwnershipTokens

/**
 * Media3/ExoPlayer [PlayerEngine] for the native chrome. It mirrors the JS route's ExoPlayerView
 * (modules/exoplayer-player); the session owns the SurfaceView (the engine sizes it for zoom),
 * and subtitles draw into the engine's [subtitleOverlay].
 *
 * Threading: the module layer reads tracks and technical info on a background thread and some
 * setters arrive off-main, but Media3 is main-only, so player calls post to main and the getters
 * return snapshots kept on main.
 */
class ExoPlayerEngine(private val context: Context) : PlayerEngine {

    companion object {
        private const val TAG = "ExoPlayerEngine"
        private const val PROGRESS_INTERVAL_MS = 1000L

        // See StallWatchdog and exoplayer-engine-loads.
        private const val STALL_RELOAD_AFTER_MS = 10_000L
        private const val MAX_STALL_RELOADS_PER_EPISODE = 5
    }

    override var delegate: TransportEngine.Delegate? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    private var viewportWidth = 0
    private var viewportHeight = 0

    private var surfaceView: SurfaceView? = null

    private var player: ExoPlayer? = null

    private val subtitles = ExoSubtitleStyle(context)

    override val subtitleOverlay: View = subtitles.view

    // A chrome and an embedded view never run at once.
    private val ownership = OwnershipTokens()
    @Volatile private var isRunning = false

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

    private var playbackSpeed = 1f

    // The resume position given to setMediaSource; seekTo drops the JS layer's matching re-seek.
    private var loadStartPositionMs: Long = 0L
    @Volatile private var seekReportGeneration = 0L
    private var seekReportRequestId: Long? = null

    private var sideLoadedSubs: List<MediaItem.SubtitleConfiguration> = emptyList()

    private val tracks = ExoTracks(player = { player }, subtitles = subtitles, playbackSpeed = { playbackSpeed })

    private var isZoomedToFill: Boolean = false
    private var currentVideoAspectRatio: Float? = null

    private val technicalInfo = ExoTechnicalInfo()
    private val analyticsListener = ExoAnalyticsListener(technicalInfo)

    // Main-thread snapshots for the getters, read off-main.
    @Volatile private var cachedPositionSec: Double = 0.0
    @Volatile private var cachedDurationSec: Double = 0.0
    @Volatile private var cachedCacheSeconds: Double = 0.0
    @Volatile private var cachedPlayWhenReady: Boolean = false
    @Volatile private var cachedVideoWidth: Int = 0
    @Volatile private var cachedVideoHeight: Int = 0

    override val isTv: Boolean = DeviceKind.isTelevision(context)

    override fun start(owner: PlayerEngine.Owner, onStarted: () -> Unit) {
        if (isRunning || ownership.pending != null) return
        ownership.claim(owner) {
            isRunning = true
            Log.i(TAG, "ExoPlayer engine started (owner=$owner)")
            onStarted()
        }
    }

    override fun stop() {
        invalidateSeekReports()
        tracks.cancelSidecarReads()
        tracks.stopCueClock()
        val activeToken = ownership.active
        if (!isRunning && ownership.pending == null && activeToken == null) return

        ownership.cancelPending()
        ownership.active = null
        isRunning = false

        stopProgressLoop()
        mainHandler.post {
            tracks.clearSidecars()
            releasePlayer()
            activeToken?.let(MpvOwnership::release)
        }
    }

    override fun attachSurfaceView(surfaceView: SurfaceView) {
        this.surfaceView = surfaceView
        player?.setVideoSurfaceView(surfaceView)
        updateVideoSurfaceLayout()
    }

    override fun detachSurface() {}

    override fun updateSurfaceSize(width: Int, height: Int) {
        viewportWidth = width
        viewportHeight = height
        updateVideoSurfaceLayout()
    }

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
        subtitles.showCues(emptyList())
        if (!force) {
            tracks.cancelSidecarReads()
            tracks.clearSidecars()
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
            tracks.rebindSidecarAfterReload()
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

    private fun isRunning(config: VideoLoadConfig): Boolean =
        player != null &&
            currentUrl == config.url &&
            currentLoop == config.loop &&
            suppliedExternalSubtitles == (config.externalSubtitles ?: emptyList<String>())

    private fun releasePlayer() {
        tracks.stopCueClock()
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
        if (!exact && loadStartPositionMs > 0 && Math.abs(targetMs - loadStartPositionMs) <= 100L) {
            loadStartPositionMs = 0L
            if (p.playbackState == Player.STATE_READY) reportSeekCompletion(p)
            return
        }
        loadStartPositionMs = 0L
        stallWatchdog.onSeek()
        p.seekTo(targetMs)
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
        tracks.refreshCueClock()
    }

    override fun getSpeed(): Double = 1.0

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
                initialAudioId = tracks.currentAudioId,
                // An active sidecar rebinds in load(force = true); its id could name a Media3 track.
                initialSubtitleId = if (tracks.hasActiveSidecar) null else tracks.currentSubtitleId,
                loop = currentLoop,
                externalSubtitles = currentExternalSubtitles,
            ),
            force = true,
            retry = retry,
        )
    }

    private fun isVideoOutputBroken(): Boolean {
        val p = player ?: return false
        return p.playbackState == Player.STATE_IDLE || p.playerError != null
    }

    override fun recoverAfterResume(surface: Surface?) {
        if (currentUrl == null) return
        if (playbackResumeIntent && !isVideoOutputBroken()) return
        Log.w(TAG, "recoverAfterResume: reloading current item at " + cachedPositionSec + "s")
        reloadCurrent(retry = false)
        if (playbackResumeIntent) play() else pause()
    }

    override fun getSubtitleTracks(): List<Map<String, Any>> = tracks.cachedSubtitleTracks

    override fun setSubtitleTrack(trackId: Int) = tracks.setSubtitleTrack(trackId)

    override fun disableSubtitles() = tracks.disableSubtitles()

    override fun getCurrentSubtitleTrack(): Int = tracks.currentSubtitleId

    override fun addSubtitleFile(url: String, select: Boolean) = tracks.addSubtitleFile(url, select)

    override fun getAudioTracks(): List<Map<String, Any>> = tracks.cachedAudioTracks

    override fun setAudioTrack(trackId: Int) = tracks.setAudioTrack(trackId)

    override fun getCurrentAudioTrack(): Int = tracks.currentAudioId

    override fun setSubtitlePosition(position: Int) = subtitles.setPosition(position)

    override fun setSubtitleScale(scale: Double) = subtitles.setScale(scale)

    override fun setSubtitleMarginY(margin: Int) = subtitles.setMarginY(margin)

    override fun setSubtitleAlignX(alignment: String) {}

    override fun setSubtitleAlignY(alignment: String) = subtitles.setAlignY(alignment)

    override fun setSubtitleStyle(config: Map<String, Any>) = subtitles.setStyle(config)

    override fun setSubtitleFontSize(size: Int) = subtitles.setFontSize(size)

    override fun setSubtitleBorderStyle(style: String) = subtitles.setBorderStyle(style)

    override fun setSubtitleBackgroundColor(color: String) = subtitles.setBackgroundColor(color)

    override fun setSubtitleAssOverride(mode: String) {}

    override fun setSubtitleDelay(seconds: Double) {}

    override fun setAudioDelay(seconds: Double) {}

    override fun setDialogueBoost(enabled: Boolean) {}

    override fun setMonoDownmix(enabled: Boolean) {}

    override fun setZoomedToFill(zoomed: Boolean) {
        isZoomedToFill = zoomed
        updateVideoSurfaceLayout()
    }

    private fun updateVideoSurfaceLayout() {
        val surface = surfaceView ?: return
        val aspectRatio = currentVideoAspectRatio ?: return
        fitSurfaceView(surface, aspectRatio, viewportWidth, viewportHeight, isZoomedToFill)
    }

    override fun getTechnicalInfo(): Map<String, Any> = technicalInfo.latest

    private val playerListener = object : Player.Listener {
        override fun onCues(cueGroup: CueGroup) {
            if (tracks.hasActiveSidecar) return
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
                        Log.w(
                            TAG,
                            "Rebuffer: pos=" + (p.currentPosition / 1000) + "s" +
                                " buffered=" + p.bufferedAheadSec() + "s" +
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
                    stallWatchdog.onReady()
                    if (!tracksReadyFired) {
                        tracksReadyFired = true
                        tracks.rebuild(player?.currentTracks)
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

        override fun onIsPlayingChanged(isPlaying: Boolean) = tracks.refreshCueClock()

        override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) =
            tracks.refreshCueClock()

        override fun onPositionDiscontinuity(
            oldPosition: Player.PositionInfo,
            newPosition: Player.PositionInfo,
            reason: Int,
        ) {
            if (reason == Player.DISCONTINUITY_REASON_SEEK) {
                player?.takeIf { it.playbackState == Player.STATE_READY }?.let { reportSeekCompletion(it) }
            }
            tracks.refreshCueClock()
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
            this@ExoPlayerEngine.tracks.onTracksChanged(tracks)
            // Once per source load, after the real selection: an explicit initial pick still wins.
            pendingConfig?.let { cfg ->
                this@ExoPlayerEngine.tracks.applyInitialSelections(cfg)
                pendingConfig = null
            }
            technicalInfo.onTracksChanged(tracks)
        }
    }

    private val progressRunnable = object : Runnable {
        override fun run() {
            val p = player ?: return
            technicalInfo.refresh(p)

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

    /** Reloads with fresh sockets when playing has buffered against an empty buffer for too long. */
    private fun checkStallWatchdog(p: ExoPlayer) {
        val buffering = p.playbackState == Player.STATE_BUFFERING
        val starved = buffering && p.playWhenReady && p.bufferedAheadSec() < 0.5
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

    override val videoWidth: Int get() = cachedVideoWidth
    override val videoHeight: Int get() = cachedVideoHeight
    override val isPausedState: Boolean get() = !cachedPlayWhenReady
    override val currentPosition: Double get() = cachedPositionSec
    override val duration: Double get() = cachedDurationSec

    private fun post(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }
}
