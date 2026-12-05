package expo.modules.mpvplayer

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Surface
import android.view.SurfaceView
import android.view.View
import expo.modules.mpvplayer.nativeplayer.MpvOwnership
import expo.modules.mpvplayer.nativeplayer.OwnershipTokens
import expo.modules.mpvplayer.nativeplayer.engine.PlayerEngine
import expo.modules.mpvplayer.nativeplayer.engine.TransportEngine
import expo.modules.mpvplayer.nativeplayer.engine.VideoLoadConfig
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

internal fun normalizeVideoDimensions(width: Int, height: Int, rotation: Int): Pair<Int, Int> {
    val normalizedRotation = ((rotation % 360) + 360) % 360
    return if (normalizedRotation == 90 || normalizedRotation == 270) {
        height to width
    } else {
        width to height
    }
}

/** libmpv playback, the Android counterpart of the iOS MPVLayerRenderer (see mpv-on-android). */
class MPVLayerRenderer(
    private val context: Context,
    private val voDriver: String = "gpu-next",
) : PlayerEngine, MPVLib.EventObserver {

    companion object {
        private const val TAG = "MPVLayerRenderer"

        // One worker for every renderer: only one player is alive at a time.
        private val surfaceSizeExecutor = Executors.newSingleThreadExecutor { task ->
            Thread(task, "mpv-surface-size").apply { isDaemon = true }
        }
    }

    override var delegate: TransportEngine.Delegate? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    private val pendingSurfaceSize = AtomicReference<String?>(null)

    @Volatile private var isRunning = false
    private val ownership = OwnershipTokens()

    // One handle per player; stop() destroys it on its teardown thread (see MPVLib).
    @Volatile private var mpv: MPVLib? = null

    private var isMuted = false

    private var cachedPosition: Double = 0.0
    private var cachedDuration: Double = 0.0
    private var cachedCacheSeconds: Double = 0.0
    private var _isPaused: Boolean = true
    private var _isLoading: Boolean = false
    // Set by recoverVideoOutput's caller, so the reloaded item resumes if it was playing.
    override var playbackResumeIntent: Boolean = false
    private var _playbackSpeed: Double = 1.0
    private var isReadyToSeek: Boolean = false

    // time-pos fires every frame; reports are throttled to 1/s except while seeking.
    private var lastProgressUpdateTime: Long = 0
    private var _isSeeking: Boolean = false
    @Volatile private var seekReportGeneration = 0L
    @Volatile private var seekReportRequestId: Long? = null
    @Volatile private var activeSeekReportRequestId: Long? = null
    private val loadGenerations = MpvLoadGenerations()
    // Event thread: position updates dropped while a load waited for its file.
    private var skippedReplacedFileUpdates = 0
    // libmpv can announce one EOF through both the property and END_FILE.
    private var didNotifyPlaybackEnd: Boolean = false

    private var _videoWidth: Int = 0
    private var _videoHeight: Int = 0
    private var _videoRotation: Int = 0

    override val videoWidth: Int get() = _videoWidth
    override val videoHeight: Int get() = _videoHeight

    override val subtitleOverlay: View? = null

    private var currentUrl: String? = null
    private var currentHeaders: Map<String, String>? = null
    private var pendingExternalSubtitles: List<String> = emptyList()
    // Drained at FILE_LOADED, unlike activeExternalSubtitles, which a recovery reload reuses.
    private var activeExternalSubtitles: List<String> = emptyList()
    private var initialSubtitleId: Int? = null
    private var initialAudioId: Int? = null
    private var currentLoop: Boolean = false

    override val isPausedState: Boolean get() = _isPaused
    override val currentPosition: Double get() = cachedPosition
    override val duration: Double get() = cachedDuration

    override val isTv: Boolean = DeviceKind.isTelevision(context)

    override fun start(
        owner: PlayerEngine.Owner,
        onStarted: () -> Unit,
    ) {
        if (isRunning || ownership.pending != null) return
        ownership.claim(owner) { startOwned(owner, onStarted) }
    }

    private fun startOwned(
        owner: PlayerEngine.Owner,
        onStarted: () -> Unit,
    ) {
        try {
            val mpv = MPVLib.create(context)
            this.mpv = mpv
            mpv.addObserver(this)
            mpv.applyStartOptions(context, voDriver, isTv)
            mpv.initialize()

            // A fresh instance starts audible, which would contradict JS.
            if (isMuted) mpv.setPropertyBoolean("mute", true)
            mpv.observeRendererProperties()

            isRunning = true
            Log.i(TAG, "MPV renderer started (owner=$owner)")
            onStarted()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start MPV renderer: ${e.message}")
            delegate?.onError("Failed to start renderer: ${e.message}")
            if (mpv != null) {
                isRunning = true
                stop()
            } else {
                ownership.active?.let(MpvOwnership::release)
                ownership.active = null
            }
        }
    }

    override fun stop() {
        invalidateSeekReports()
        val sink = offscreenSink
        offscreenSink = null
        offscreenSinkUnavailable = false
        val activeToken = ownership.active
        if (!isRunning && ownership.pending == null && activeToken == null) return

        ownership.cancelPending()
        ownership.active = null

        val m = mpv
        mpv = null
        isRunning = false

        currentUrl = null
        currentHeaders = null
        pendingExternalSubtitles = emptyList()
        activeExternalSubtitles = emptyList()
        initialSubtitleId = null
        initialAudioId = null
        cachedPosition = 0.0
        cachedDuration = 0.0
        cachedCacheSeconds = 0.0
        loadGenerations.reset()

        if (m == null) {
            sink?.release()
            activeToken?.let(MpvOwnership::release)
            return
        }

        // Off main: "stop" can block for hundreds of ms on TV hardware. `mpv` is already null, so
        // only this thread reaches `m`, which it destroys last.
        Thread {
            // Before stop, so mpv does not re-init the VO after the surface is gone (see mpv-on-android).
            logFailure("clearing force-window") { m.setOptionString("force-window", "no") }
            logFailure("stopping mpv playback") { m.command(arrayOf("stop")) }
            logFailure("removing mpv observer") { m.removeObserver(this) }
            try {
                logFailure("detaching mpv surface") { m.detachSurface() }
            } finally {
                sink?.release()
                activeToken?.let(MpvOwnership::release)
            }
            // Last, after the ownership release: free the core (see mpv-on-android).
            logFailure("destroying mpv") { m.destroy() }
        }.also { it.isDaemon = true }.start()
    }

    private inline fun logFailure(what: String, block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            Log.e(TAG, "Error $what: ${e.message}")
        }
    }

    override fun attachSurfaceView(surfaceView: SurfaceView) {
        attachSurface(surfaceView.holder.surface)
    }

    fun attachSurface(surface: Surface) {
        Log.i(TAG, "[PiP] attachSurface — isRunning=$isRunning, vo=$voDriver, surface=${surface.hashCode()}")
        if (isRunning) {
            mpv?.attachSurface(surface)
            mpv?.setOptionString("force-window", "yes")
            val activeVo = try { mpv?.getPropertyString("vo") } catch (e: Exception) { null }
            Log.i(TAG, "[PiP] attachSurface — attached, activeVo=$activeVo")
        }
    }

    // Stands in while there is no surface (see OffscreenSurfaceSink). Kept when the surface
    // returns, since a frame may be in flight; stop() releases it.
    private var offscreenSink: OffscreenSurfaceSink? = null
    private var offscreenSinkUnavailable = false

    /** Keeps the VO alive: tearing it down on each surface swap left PiP black. */
    override fun detachSurface() {
        Log.i(TAG, "[PiP] detachSurface — isRunning=$isRunning, vo=$voDriver")
        if (isRunning) {
            // A surface nobody sees, not none: without one the VO fails and the video track drops.
            val sink = offscreenSink ?: if (offscreenSinkUnavailable) null else {
                OffscreenSurfaceSink.create().also {
                    offscreenSink = it
                    offscreenSinkUnavailable = it == null
                }
            }
            if (sink != null) {
                mpv?.attachSurface(sink.surface)
                updateSurfaceSize(OffscreenSurfaceSink.WIDTH, OffscreenSurfaceSink.HEIGHT)
                Log.i(TAG, "[PiP] detachSurface — rendering into the offscreen sink")
                return
            }
            mpv?.detachSurface()
            val activeVo = try { mpv?.getPropertyString("vo") } catch (e: Exception) { null }
            Log.i(TAG, "[PiP] detachSurface — detached, activeVo=$activeVo (should still be $voDriver)")
        }
    }
    
    override fun updateSurfaceSize(width: Int, height: Int) {
        if (!isRunning) {
            Log.w(TAG, "[PiP] updateSurfaceSize — called but renderer not running")
            return
        }
        // On a worker: a property set waits for the core, which can be busy for seconds, and this
        // runs in layout (an ANR). Only the latest size matters.
        pendingSurfaceSize.set("${width}x$height")
        surfaceSizeExecutor.execute {
            val size = pendingSurfaceSize.getAndSet(null) ?: return@execute
            try {
                mpv?.setPropertyString("android-surface-size", size)
                Log.i(TAG, "[PiP] updateSurfaceSize — $size")
            } catch (e: Exception) {
                Log.e(TAG, "Error updating surface size: ${e.message}")
            }
        }
    }

    // Zero-copy MediaCodec stays bound to a surface the system took (TV screensaver, background), and
    // only a fresh loadfile rebuilds it: reload at the cached position (see android-background-playback).
    override fun recoverVideoOutput(surface: Surface?) {
        if (!isRunning) {
            Log.w(TAG, "[Recover] recoverVideoOutput — renderer not running, skipping")
            return
        }
        val url = currentUrl ?: run {
            Log.w(TAG, "[Recover] recoverVideoOutput — no URL loaded, skipping")
            return
        }

        surface?.takeIf { it.isValid }?.let { mpv?.attachSurface(it) }

        Log.i(
            TAG,
            "[Recover] reload recovery — pos=$cachedPosition, aid=${getCurrentAudioTrack()}, sid=${getCurrentSubtitleTrack()}"
        )

        val savedAid = getCurrentAudioTrack()
        val savedSid = getCurrentSubtitleTrack()

        load(
            VideoLoadConfig(
                url = url,
                headers = currentHeaders,
                startPosition = cachedPosition,
                initialAudioId = savedAid,
                initialSubtitleId = savedSid,
                loop = currentLoop,
                externalSubtitles = activeExternalSubtitles,
            ),
        )

        if (playbackResumeIntent) play() else pause()
    }

    /** mpv sets vid=no when the decoder dies on a lost surface; audio plays on regardless. */
    override fun isVideoOutputBroken(): Boolean {
        if (!isRunning) return false
        return try {
            // Audio-only media has vid=no too.
            if (mpv?.hasVideoTrack() != true) {
                Log.i(TAG, "[Recover] isVideoOutputBroken — no video track (audio-only), healthy")
                return false
            }
            val vid = mpv?.getPropertyString("vid")
            val voConfigured = mpv?.getPropertyBoolean("vo-configured") ?: false
            val broken = vid == "no" || !voConfigured
            Log.i(TAG, "[Recover] isVideoOutputBroken — vid=$vid, vo-configured=$voConfigured, broken=$broken")
            broken
        } catch (e: Exception) {
            Log.w(TAG, "[Recover] isVideoOutputBroken — property read failed", e)
            false
        }
    }
    
    override fun load(config: VideoLoadConfig) {
        invalidateSeekReports()
        val generation = loadGenerations.begin()
        val url = config.url
        currentUrl = url
        currentHeaders = config.headers
        pendingExternalSubtitles = config.externalSubtitles ?: emptyList()
        activeExternalSubtitles = pendingExternalSubtitles
        this.initialSubtitleId = config.initialSubtitleId
        this.initialAudioId = config.initialAudioId
        this.currentLoop = config.loop
        _videoWidth = 0
        _videoHeight = 0
        _videoRotation = 0

        _isLoading = true
        isReadyToSeek = false
        mainHandler.post { delegate?.onLoadingChanged(true) }

        mpv?.command(arrayOf("stop"))
        updateHttpHeaders(config.headers)
        mpv?.setPropertyString("loop-file", if (config.loop) "inf" else "no")

        config.cacheEnabled?.let { mpv?.setOptionString("cache", it) }
        config.cacheSeconds?.let { mpv?.setOptionString("cache-secs", it.toString()) }
        config.demuxerMaxBytes?.let { mpv?.setOptionString("demuxer-max-bytes", "${it}MiB") }
        config.demuxerMaxBackBytes?.let { mpv?.setOptionString("demuxer-max-back-bytes", "${it}MiB") }

        val startPosition = config.startPosition
        mpv?.setPropertyString("start", mpvStartValue(startPosition))
        // The duration event reports this until time-pos arrives: 0 would clear a resume point.
        cachedPosition = if (startPosition != null && startPosition > 0) startPosition else 0.0

        val initialAudioId = config.initialAudioId
        if (initialAudioId != null && initialAudioId > 0) {
            setAudioTrack(initialAudioId)
        }

        val initialSubtitleId = config.initialSubtitleId
        if (pendingExternalSubtitles.isEmpty()) {
            if (initialSubtitleId != null) {
                setSubtitleTrack(initialSubtitleId)
            } else {
                disableSubtitles()
            }
        } else {
            disableSubtitles()
        }

        mpv?.let {
            it.command(arrayOf("loadfile", url, "replace"))
            // The playlist's only entry now; its START_FILE is matched by this id.
            val entryId = it.getPropertyInt("playlist/0/id")?.toLong()
            if (entryId == null) Log.w(TAG, "No playlist entry id after loadfile; its start is matched by order")
            loadGenerations.queue(generation, entryId)
        }
    }

    override fun reloadCurrentItem() {
        currentUrl?.let { url ->
            load(
                VideoLoadConfig(
                    url = url,
                    headers = currentHeaders,
                    loop = currentLoop,
                ),
            )
        }
    }
    
    private fun updateHttpHeaders(headers: Map<String, String>?) {
        // Properties survive a loadfile: the next item must not get these credentials.
        mpv?.setPropertyString("http-header-fields", "")
        if (headers.isNullOrEmpty()) return

        // Only the plain comma-separated form works through a property, so a value cannot hold a comma.
        val headerString = headers.entries.joinToString(",") { "${it.key}: ${it.value}" }
        mpv?.setPropertyString("http-header-fields", headerString)
    }
    
    override fun play() { mpv?.setPropertyBoolean("pause", false) }

    override fun pause() { mpv?.setPropertyBoolean("pause", true) }

    override fun togglePause() {
        if (_isPaused) play() else pause()
    }

    override fun seekTo(seconds: Double) {
        seekReportRequestId = null
        seekToInternal(seconds, exact = false)
    }

    private fun seekToInternal(seconds: Double, exact: Boolean) {
        val clamped = maxOf(0.0, seconds)
        cachedPosition = clamped
        mpv?.command(arrayOf("seek", clamped.toString(), if (exact) "absolute+exact" else "absolute"))
    }

    override fun seekToExact(seconds: Double) {
        seekReportRequestId = null
        // For SyncPlay: keyframe drift corrections can keep playback from ever reaching EOF.
        seekToInternal(seconds, exact = true)
    }

    override fun seekToTracked(seconds: Double, exact: Boolean, requestId: Long) {
        seekReportRequestId = requestId
        seekToInternal(seconds, exact)
    }

    private fun invalidateSeekReports() {
        seekReportGeneration++
        seekReportRequestId = null
        activeSeekReportRequestId = null
        _isSeeking = false
    }
    
    override fun seekBy(seconds: Double) {
        seekReportRequestId = null
        val newPosition = maxOf(0.0, cachedPosition + seconds)
        cachedPosition = newPosition
        mpv?.command(arrayOf("seek", seconds.toString(), "relative"))
    }
    
    override fun setSpeed(speed: Double) {
        _playbackSpeed = speed
        mpv?.setPropertyDouble("speed", speed)
    }

    override fun setMute(muted: Boolean) {
        isMuted = muted
        mpv?.setPropertyBoolean("mute", muted)
    }
    
    override fun getSpeed(): Double {
        return mpv?.getPropertyDouble("speed") ?: _playbackSpeed
    }

    override fun getChapters(): List<Map<String, Any>> = mpv?.readChapters() ?: emptyList()

    override fun getSubtitleTracks(): List<Map<String, Any>> = mpv?.readSubtitleTracks() ?: emptyList()

    override fun setSubtitleTrack(trackId: Int) {
        Log.i(TAG, "setSubtitleTrack: setting sid to $trackId")
        if (trackId < 0) {
            mpv?.setPropertyString("sid", "no")
        } else {
            mpv?.setPropertyInt("sid", trackId)
        }
        applyBidiModeFor(trackId)
    }

    private fun applyBidiModeFor(trackId: Int) {
        val isAss = trackId >= 0 && mpv?.subtitleCodec(trackId).let { it == "ass" || it == "ssa" }
        mpv?.setPropertyString("sub-ass-style-overrides", if (isAss) "Encoding=-1" else "")
    }

    override fun disableSubtitles() {
        mpv?.setPropertyString("sid", "no")
        applyBidiModeFor(-1)
    }
    
    override fun getCurrentSubtitleTrack(): Int = mpv?.getPropertyInt("sid") ?: 0

    override fun addSubtitleFile(url: String, select: Boolean) {
        val flag = if (select) "select" else "cached"
        mpv?.command(arrayOf("sub-add", url, flag))
        if (select) applyBidiModeFor(mpv?.getPropertyInt("sid") ?: -1)
        if (url.isNotEmpty() && url !in activeExternalSubtitles) {
            activeExternalSubtitles = activeExternalSubtitles + url
        }
    }

    override fun setSubtitlePosition(position: Int) { mpv?.setPropertyInt("sub-pos", position) }

    override fun setSubtitleScale(scale: Double) { mpv?.setPropertyDouble("sub-scale", scale) }

    override fun setSubtitleDelay(seconds: Double) { mpv?.setPropertyDouble("sub-delay", seconds) }

    override fun setSubtitleMarginY(margin: Int) { mpv?.setPropertyInt("sub-margin-y", margin) }

    override fun setSubtitleAlignX(alignment: String) { mpv?.setPropertyString("sub-align-x", alignment) }

    override fun setSubtitleAlignY(alignment: String) { mpv?.setPropertyString("sub-align-y", alignment) }

    override fun setSubtitleStyle(config: Map<String, Any>) { mpv?.applySubtitleStyle(config) }

    override fun setSubtitleFontSize(size: Int) { mpv?.setPropertyInt("sub-font-size", size) }

    override fun setSubtitleBorderStyle(style: String) { mpv?.setPropertyString("sub-border-style", style) }

    override fun setSubtitleBackgroundColor(color: String) { mpv?.setPropertyString("sub-back-color", color) }

    override fun setSubtitleAssOverride(mode: String) {
        mpv?.setPropertyString("sub-ass-override", if (mode == "no") "scale" else mode)
    }

    override fun getAudioTracks(): List<Map<String, Any>> = mpv?.readAudioTracks() ?: emptyList()

    override fun setAudioTrack(trackId: Int) {
        Log.i(TAG, "setAudioTrack: setting aid to $trackId")
        mpv?.setPropertyInt("aid", trackId)
    }

    override fun setAudioDelay(seconds: Double) { mpv?.setPropertyDouble("audio-delay", seconds) }

    override fun setVolumeBoost(percent: Int) {
        mpv?.setPropertyInt("volume-max", 200)
        mpv?.setPropertyInt("volume", percent)
    }

    override fun setDialogueBoost(enabled: Boolean) {
        if (enabled) {
            mpv?.setPropertyString(
                "af",
                "lavfi=[equalizer=f=100:t=q:w=1.2:g=-6,equalizer=f=2800:t=q:w=1.2:g=5]"
            )
        } else {
            mpv?.setPropertyString("af", "")
        }
    }

    override fun setMonoDownmix(enabled: Boolean) {
        mpv?.setPropertyString("audio-channels", if (enabled) "mono" else "auto-safe")
    }

    override fun getCurrentAudioTrack(): Int = mpv?.getPropertyInt("aid") ?: 0

    override fun setZoomedToFill(zoomed: Boolean) {
        val panscanValue = if (zoomed) 1.0 else 0.0
        Log.i(TAG, "setZoomedToFill: setting panscan to $panscanValue")
        mpv?.setPropertyDouble("panscan", panscanValue)
    }

    override fun getTechnicalInfo(): Map<String, Any> = mpv?.readTechnicalInfo() ?: emptyMap()

    override fun eventProperty(property: String) {}

    override fun eventProperty(property: String, value: Long) {
        when (property) {
            "track-list/count" -> {
                if (value > 0) {
                    Log.i(TAG, "Track list updated: $value tracks available")
                    mainHandler.post { delegate?.onTracksReady() }
                }
            }
            "chapter-list/count" -> {
                val chapters = getChapters()
                mainHandler.post { delegate?.onChaptersChanged(chapters) }
            }
            "video-params/w" -> {
                val width = value.toInt()
                if (width > 0 && width != _videoWidth) {
                    _videoWidth = width
                    notifyVideoDimensionsIfReady()
                }
            }
            "video-params/h" -> {
                val height = value.toInt()
                if (height > 0 && height != _videoHeight) {
                    _videoHeight = height
                    notifyVideoDimensionsIfReady()
                }
            }
            "video-params/rotate" -> {
                val rotation = value.toInt()
                if (rotation != _videoRotation) {
                    _videoRotation = rotation
                    notifyVideoDimensionsIfReady()
                }
            }
        }
    }
    
    private fun notifyVideoDimensionsIfReady() {
        if (_videoWidth <= 0 || _videoHeight <= 0) return
        val (width, height) = normalizeVideoDimensions(_videoWidth, _videoHeight, _videoRotation)
        Log.i(TAG, "Video dimensions: ${width}x${height} (rotation=$_videoRotation)")
        mainHandler.post { delegate?.onVideoDimensionsChanged(width, height) }
    }
    
    override fun eventProperty(property: String, value: Boolean) {
        when (property) {
            "pause" -> {
                if (value != _isPaused) {
                    _isPaused = value
                    val generation = loadGenerations.current
                    val report = MpvPauseReport(
                        paused = value,
                        position = if (value && generation != null) mpv?.getPropertyDouble("time-pos") else null,
                        duration = cachedDuration,
                        cacheSeconds = cachedCacheSeconds,
                    )
                    mainHandler.post {
                        report.deliver(
                            onProgress = { position, duration, cache ->
                                if (generation != null && loadGenerations.isLatest(generation)) {
                                    delegate?.onPositionChanged(position, duration, cache)
                                }
                            },
                            onPause = { paused -> delegate?.onPauseChanged(paused) },
                        )
                    }
                }
            }
            "paused-for-cache" -> {
                if (value != _isLoading) {
                    _isLoading = value
                    mainHandler.post { delegate?.onLoadingChanged(value) }
                }
            }
            "eof-reached" -> {
                if (value) {
                    Log.i(TAG, "EOF reached (property)")
                    notifyPlaybackEnd()
                } else {
                    didNotifyPlaybackEnd = false
                }
            }
        }
    }
    
    override fun eventProperty(property: String, value: String) {}

    override fun eventProperty(property: String, value: Double) {
        when (property) {
            "duration" -> {
                val generation = loadGenerations.ifCurrent { cachedDuration = value }
                if (generation == null) {
                    skippedReplacedFileUpdates++
                    return
                }
                postPosition(generation)
            }
            "time-pos" -> {
                val generation = loadGenerations.ifCurrent { cachedPosition = value }
                if (generation == null) {
                    skippedReplacedFileUpdates++
                    return
                }
                val now = System.currentTimeMillis()
                val shouldUpdate = _isSeeking || (now - lastProgressUpdateTime >= 1000)
                if (shouldUpdate) {
                    lastProgressUpdateTime = now
                    postPosition(generation)
                }
            }
            "demuxer-cache-duration" -> {
                cachedCacheSeconds = value
            }
        }
    }
    
    private fun postPosition(generation: Long) {
        mainHandler.post {
            if (loadGenerations.isLatest(generation)) {
                delegate?.onPositionChanged(cachedPosition, cachedDuration, cachedCacheSeconds)
            }
        }
    }

    override fun event(eventId: Int) {
        when (eventId) {
            MPVLib.MPV_EVENT_START_FILE -> {
                if (!loadGenerations.onStartFile(mpv?.playingEntryId()) && loadGenerations.current == null) {
                    Log.i(TAG, "A file started that no pending load names")
                }
                if (loadGenerations.current != null && skippedReplacedFileUpdates > 0) {
                    Log.i(TAG, "Skipped $skippedReplacedFileUpdates position update(s) from the file being replaced")
                    skippedReplacedFileUpdates = 0
                }
            }
            MPVLib.MPV_EVENT_FILE_LOADED -> {
                didNotifyPlaybackEnd = false
                if (pendingExternalSubtitles.isNotEmpty()) {
                    pendingExternalSubtitles.forEachIndexed { index, subUrl ->
                        android.util.Log.d("MPVRenderer", "Adding external subtitle [$index]: ${redactCredentials(subUrl)}")
                        // "auto" adds without selecting; command is sync, so the order holds.
                        mpv?.command(arrayOf("sub-add", subUrl, "auto"))
                    }
                    pendingExternalSubtitles = emptyList()
                }

                // sid/aid set before loadfile do not stick for embedded tracks, so apply them again.
                initialAudioId?.let { if (it > 0) setAudioTrack(it) }
                initialSubtitleId?.let { setSubtitleTrack(it) } ?: disableSubtitles()

                // The disable above can race a JS selection; tracksReady makes JS re-apply after it.
                mainHandler.post { delegate?.onTracksReady() }

                if (!isReadyToSeek) {
                    isReadyToSeek = true
                    mainHandler.post { delegate?.onReadyToSeek() }
                }
                
                if (_isLoading) {
                    _isLoading = false
                    mainHandler.post { delegate?.onLoadingChanged(false) }
                }
            }
            MPVLib.MPV_EVENT_SEEK -> {
                _isSeeking = true
                activeSeekReportRequestId = seekReportRequestId
                if (!_isLoading) {
                    _isLoading = true
                    mainHandler.post { delegate?.onLoadingChanged(true) }
                }
            }
            MPVLib.MPV_EVENT_PLAYBACK_RESTART -> {
                val generation = seekReportGeneration
                val requestId = if (_isSeeking) activeSeekReportRequestId else null
                val currentRequestId = seekReportRequestId
                val clock = mpv?.getPropertyDouble("time-pos")?.takeIf { it.isFinite() && it >= 0 }
                // A restart of the outgoing file is not the new file's clock; ifCurrent writes the
                // cache under begin()'s lock.
                val position = if (clock != null && loadGenerations.ifCurrent { cachedPosition = clock } != null) clock else null
                val duration = cachedDuration
                val cache = cachedCacheSeconds
                val wasLoading = _isLoading
                _isSeeking = false
                activeSeekReportRequestId = null
                _isLoading = false
                mainHandler.post {
                    if (generation != seekReportGeneration || !isRunning) return@post
                    if (currentRequestId != seekReportRequestId) return@post
                    // An older seek cannot release the new seek's readiness.
                    if (requestId != null && requestId != currentRequestId) return@post
                    if (position != null && position.isFinite() && position >= 0) {
                        if (requestId != null && requestId == seekReportRequestId) {
                            delegate?.onSeekCompleted(requestId, position, duration, cache)
                        } else if (requestId == null) {
                            delegate?.onPositionChanged(position, duration, cache)
                        }
                    }
                    if (wasLoading) delegate?.onLoadingChanged(false)
                }
            }
            MPVLib.MPV_EVENT_END_FILE -> {
                Log.i(TAG, "Playback ended (MPV_EVENT_END_FILE)")
                val eof = mpv?.getPropertyBoolean("eof-reached") ?: false
                if (eof) {
                    notifyPlaybackEnd()
                }
            }
            MPVLib.MPV_EVENT_SHUTDOWN -> {
                Log.w(TAG, "MPV shutdown")
            }
        }
    }

    private fun notifyPlaybackEnd() {
        if (didNotifyPlaybackEnd) return
        didNotifyPlaybackEnd = true
        mainHandler.post { delegate?.onPlaybackEnded() }
    }
}
