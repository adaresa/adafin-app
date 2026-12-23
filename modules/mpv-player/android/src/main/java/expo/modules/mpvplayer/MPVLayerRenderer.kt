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
    private val tvDecoder: String = resolveMpvTvDecoder(null),
) : PlayerEngine, MPVLib.EventObserver {

    companion object {
        private const val TAG = "MPVLayerRenderer"

        // Well under the 5 s after which Android calls the app hung.
        private const val SURFACE_RELEASE_TIMEOUT_MS = 2000L

        private const val LOAD_FAILED_ERROR = "mpv could not open the video"
    }

    override var delegate: TransportEngine.Delegate? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    private val pendingSurfaceSize = AtomicReference<String?>(null)

    @Volatile private var isRunning = false
    private val ownership = OwnershipTokens()

    // One handle per player; stop() destroys it as the last command of its queue (see MPVLib).
    @Volatile private var mpv: MPVLib? = null
    // Both made and dropped with the handle.
    @Volatile private var commands: MpvCommandQueue? = null
    private var videoSurface: MpvVideoSurface<Surface>? = null

    private var isMuted = false

    @Volatile private var cachedPosition: Double = 0.0
    private var cachedDuration: Double = 0.0
    private var cachedCacheSeconds: Double = 0.0
    private var _isPaused: Boolean = true
    private var _isLoading: Boolean = false
    // Set by recoverAfterResume's caller: a video that was playing is reloaded only when broken.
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
    @Volatile private var pendingExternalSubtitles: List<String> = emptyList()
    // Drained at FILE_LOADED, unlike activeExternalSubtitles, which a recovery reload reuses.
    @Volatile private var activeExternalSubtitles: List<String> = emptyList()
    @Volatile private var initialSubtitleId: Int? = null
    @Volatile private var initialAudioId: Int? = null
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
            loadGenerations.reset()
            pendingSurfaceSize.set(null)
            val queue = MpvCommandQueue()
            commands = queue
            videoSurface = MpvVideoSurface(
                queue,
                attachNow = { attachOnQueue(mpv, it) },
                detachNow = { detachOnQueue(mpv) },
            )
            mpv.addObserver(this)
            mpv.applyStartOptions(context, voDriver, tvDecoder, isTv)
            checkMpvCertificates(mpv::setOptionString) { Log.w(TAG, it) }
            val caExport = MpvTrustAnchors.export(context)
            mpv.initialize()
            // First on the queue, so before any load.
            queue.run {
                val caFile = MpvTrustAnchors.await(caExport) { Log.w(TAG, it) }
                trustMpvCas(caFile?.path, mpv::setOptionString) { Log.w(TAG, it) }
            }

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
        val activeToken = ownership.active
        if (!isRunning && ownership.pending == null && activeToken == null) return

        ownership.cancelPending()
        ownership.active = null

        val m = mpv
        val queue = commands
        mpv = null
        commands = null
        videoSurface = null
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

        if (m == null || queue == null) {
            activeToken?.let(MpvOwnership::release)
            return
        }

        // Off main: "stop" can block for hundreds of ms on TV hardware. After the command in
        // progress, and the last one to reach `m`, which it destroys.
        queue.close {
            // Before stop, so mpv does not re-init the VO after the surface is gone (see mpv-on-android).
            logFailure("clearing force-window") { m.setOptionString("force-window", "no") }
            logFailure("stopping mpv playback") { m.command(arrayOf("stop")) }
            logFailure("removing mpv observer") { m.removeObserver(this) }
            try {
                logFailure("detaching mpv surface") { m.detachSurface() }
            } finally {
                offscreenSink?.release()
                offscreenSink = null
                offscreenSinkUnavailable = false
                activeToken?.let(MpvOwnership::release)
            }
            // Last, after the ownership release: free the core (see mpv-on-android).
            logFailure("destroying mpv") { m.destroy() }
        }
    }

    private inline fun logFailure(what: String, block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            Log.e(TAG, "Error $what: ${e.message}")
        }
    }

    /** Runs [command] in turn on the handle of now; not at all once that is stopped. */
    private fun send(command: (MPVLib) -> Unit) {
        val m = mpv ?: return
        commands?.run { command(m) }
    }

    override fun whenSettled(read: () -> Unit) {
        commands?.runAlways(read) ?: read()
    }

    override fun attachSurfaceView(surfaceView: SurfaceView) {
        attachSurface(surfaceView.holder.surface)
    }

    fun attachSurface(surface: Surface) {
        Log.i(TAG, "[PiP] attachSurface — isRunning=$isRunning, vo=$voDriver, surface=${surface.hashCode()}")
        if (isRunning) videoSurface?.attach(surface)
    }

    private fun attachOnQueue(m: MPVLib, surface: Surface) {
        m.attachSurface(surface)
        m.setOptionString("force-window", "yes")
        Log.i(TAG, "[PiP] attachSurface — attached")
    }

    // Stands in while there is no surface (see OffscreenSurfaceSink). Kept when the surface
    // returns, since a frame may be in flight; the teardown releases it. Command queue only.
    private var offscreenSink: OffscreenSurfaceSink? = null
    private var offscreenSinkUnavailable = false

    /** Keeps the VO alive: tearing it down on each surface swap left PiP black. */
    override fun detachSurface() {
        Log.i(TAG, "[PiP] detachSurface — isRunning=$isRunning, vo=$voDriver")
        if (!isRunning) return
        if (videoSurface?.detach(SURFACE_RELEASE_TIMEOUT_MS) == false) {
            Log.w(TAG, "[PiP] detachSurface — mpv still busy, the surface goes without it")
        }
    }

    private fun detachOnQueue(m: MPVLib) {
        // A surface nobody sees, not none: without one the VO fails and the video track drops.
        val sink = offscreenSink ?: if (offscreenSinkUnavailable) null else {
            OffscreenSurfaceSink.create().also {
                offscreenSink = it
                offscreenSinkUnavailable = it == null
            }
        }
        if (sink == null) {
            m.detachSurface()
            Log.i(TAG, "[PiP] detachSurface — detached")
            return
        }
        m.attachSurface(sink.surface)
        m.setPropertyString("android-surface-size", "${OffscreenSurfaceSink.WIDTH}x${OffscreenSurfaceSink.HEIGHT}")
        Log.i(TAG, "[PiP] detachSurface — rendering into the offscreen sink")
    }

    override fun updateSurfaceSize(width: Int, height: Int) {
        if (!isRunning) {
            Log.w(TAG, "[PiP] updateSurfaceSize — called but renderer not running")
            return
        }
        // Layout calls this for every step of an animation; only the latest size matters.
        pendingSurfaceSize.set("${width}x$height")
        send { m ->
            val size = pendingSurfaceSize.getAndSet(null) ?: return@send
            m.setPropertyString("android-surface-size", size)
            Log.i(TAG, "[PiP] updateSurfaceSize — $size")
        }
    }

    // Zero-copy MediaCodec stays bound to a surface the system took (TV screensaver, background), and
    // only a fresh loadfile rebuilds it: reload at the cached position (see android-background-playback).
    override fun recoverAfterResume(surface: Surface?) {
        val m = mpv
        val url = currentUrl
        if (!isRunning || m == null || url == null) {
            Log.w(TAG, "[Recover] nothing to recover — isRunning=$isRunning, hasUrl=${url != null}")
            return
        }
        val wasPlaying = playbackResumeIntent
        val replacedLoad = loadGenerations.latest
        val seekReport = seekReportRequestId
        val headers = currentHeaders
        val loop = currentLoop

        videoSurface?.recover(surface?.takeIf { it.isValid }) { reattach ->
            val broken = isVideoOutputBroken(m)
            if (wasPlaying && !broken) {
                Log.i(TAG, "[Recover] playing and healthy, skipping")
                return@recover
            }
            val generation = loadGenerations.beginAfter(replacedLoad) ?: run {
                Log.i(TAG, "[Recover] another video was loaded meanwhile, skipping")
                return@recover
            }
            // A seek asked for since then still waits its turn behind this reload.
            if (seekReportRequestId == seekReport) invalidateSeekReports()
            reattach(broken)

            val position = cachedPosition
            val aid = m.getPropertyInt("aid") ?: 0
            val sid = m.getPropertyInt("sid") ?: 0
            Log.i(TAG, "[Recover] reload — pos=$position, aid=$aid, sid=$sid, broken=$broken")
            mainHandler.post { delegate?.onLoadingChanged(true) }
            // mpv's pause outlives the reload, so it stays as the last play or pause left it.
            loadOnQueue(
                m,
                generation,
                VideoLoadConfig(
                    url = url,
                    headers = headers,
                    startPosition = position,
                    initialAudioId = aid,
                    initialSubtitleId = sid,
                    loop = loop,
                    externalSubtitles = activeExternalSubtitles,
                ),
            )
        }
    }

    /** mpv sets vid=no when the decoder dies on a lost surface; audio plays on regardless. */
    private fun isVideoOutputBroken(m: MPVLib): Boolean {
        // Audio-only media has vid=no too.
        if (!m.hasVideoTrack()) {
            Log.i(TAG, "[Recover] no video track (audio-only), healthy")
            return false
        }
        val vid = m.getPropertyString("vid")
        val voConfigured = m.getPropertyBoolean("vo-configured") ?: false
        val broken = vid == "no" || !voConfigured
        Log.i(TAG, "[Recover] vid=$vid, vo-configured=$voConfigured, broken=$broken")
        return broken
    }

    override fun load(config: VideoLoadConfig) {
        invalidateSeekReports()
        val generation = loadGenerations.begin()
        currentUrl = config.url
        currentHeaders = config.headers
        currentLoop = config.loop
        // The duration event reports this until time-pos arrives: 0 would clear a resume point.
        cachedPosition = config.startPosition?.takeIf { it > 0 } ?: 0.0
        mainHandler.post { delegate?.onLoadingChanged(true) }
        send { m -> loadOnQueue(m, generation, config) }
    }

    private fun loadOnQueue(m: MPVLib, generation: Long, config: VideoLoadConfig) {
        if (!loadGenerations.isLatest(generation)) return
        // Before what the file's own events apply, so the file being replaced cannot take it.
        m.command(arrayOf("stop"))
        pendingExternalSubtitles = config.externalSubtitles ?: emptyList()
        activeExternalSubtitles = pendingExternalSubtitles
        synchronized(trackChoice) {
            initialSubtitleId = config.initialSubtitleId
            initialAudioId = config.initialAudioId
        }
        _videoWidth = 0
        _videoHeight = 0
        _videoRotation = 0
        _isLoading = true
        isReadyToSeek = false

        m.applyHttpHeaders(config.headers)
        m.setPropertyString("loop-file", if (config.loop) "inf" else "no")

        config.cacheEnabled?.let { m.setOptionString("cache", it) }
        config.cacheSeconds?.let { m.setOptionString("cache-secs", it.toString()) }
        config.demuxerMaxBytes?.let { m.setOptionString("demuxer-max-bytes", "${it}MiB") }
        config.demuxerMaxBackBytes?.let { m.setOptionString("demuxer-max-back-bytes", "${it}MiB") }
        m.setPropertyString("start", mpvStartValue(config.startPosition))

        config.initialAudioId?.takeIf { it > 0 }?.let { m.applyAudioTrack(it) }
        m.applySubtitleTrack(if (config.externalSubtitles.isNullOrEmpty()) config.initialSubtitleId else null)

        loadGenerations.loading(generation)
        m.command(arrayOf("loadfile", config.url, "replace"))
        // The playlist's only entry now; its START_FILE is matched by this id.
        val entryId = m.getPropertyInt("playlist/0/id")?.toLong()
        if (entryId == null) Log.w(TAG, "No playlist entry id after loadfile; its start is matched by order")
        loadGenerations.queue(generation, entryId)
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
    
    private fun MPVLib.applyHttpHeaders(headers: Map<String, String>?) {
        // Properties survive a loadfile: the next item must not get these credentials.
        setPropertyString("http-header-fields", "")
        if (headers.isNullOrEmpty()) return

        // Only the plain comma-separated form works through a property, so a value cannot hold a comma.
        val headerString = headers.entries.joinToString(",") { "${it.key}: ${it.value}" }
        setPropertyString("http-header-fields", headerString)
    }
    
    override fun play() = send { it.setPropertyBoolean("pause", false) }

    override fun pause() = send { it.setPropertyBoolean("pause", true) }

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
        send { it.command(arrayOf("seek", clamped.toString(), if (exact) "absolute+exact" else "absolute")) }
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
        send { it.command(arrayOf("seek", seconds.toString(), "relative")) }
    }
    
    override fun setSpeed(speed: Double) {
        _playbackSpeed = speed
        send { it.setPropertyDouble("speed", speed) }
    }

    override fun setMute(muted: Boolean) {
        isMuted = muted
        send { it.setPropertyBoolean("mute", muted) }
    }
    
    override fun getSpeed(): Double {
        return mpv?.getPropertyDouble("speed") ?: _playbackSpeed
    }

    override fun getChapters(): List<Map<String, Any>> = mpv?.readChapters() ?: emptyList()

    override fun getSubtitleTracks(): List<Map<String, Any>> = mpv?.readSubtitleTracks() ?: emptyList()

    // FILE_LOADED applies the load's tracks again: a choice made while the file opened replaces
    // them, and must not land between that read and its use.
    private val trackChoice = Any()

    override fun setSubtitleTrack(trackId: Int) = send { m ->
        synchronized(trackChoice) {
            initialSubtitleId = trackId
            m.applySubtitleTrack(trackId)
        }
    }

    override fun disableSubtitles() = send { m ->
        synchronized(trackChoice) {
            initialSubtitleId = null
            m.applySubtitleTrack(null)
        }
    }

    private fun MPVLib.applySubtitleTrack(trackId: Int?) {
        Log.i(TAG, "setting sid to $trackId")
        if (trackId == null || trackId < 0) {
            setPropertyString("sid", "no")
        } else {
            setPropertyInt("sid", trackId)
        }
        applyBidiModeFor(trackId ?: -1)
    }

    private fun MPVLib.applyBidiModeFor(trackId: Int) {
        val isAss = trackId >= 0 && subtitleCodec(trackId).let { it == "ass" || it == "ssa" }
        setPropertyString("sub-ass-style-overrides", if (isAss) "Encoding=-1" else "")
    }

    private fun MPVLib.applyAudioTrack(trackId: Int) {
        Log.i(TAG, "setting aid to $trackId")
        setPropertyInt("aid", trackId)
    }

    override fun getCurrentSubtitleTrack(): Int = mpv?.getPropertyInt("sid") ?: 0

    override fun addSubtitleFile(url: String, select: Boolean) = send { m ->
        val flag = if (select) "select" else "cached"
        m.command(arrayOf("sub-add", url, flag))
        if (select) m.applyBidiModeFor(m.getPropertyInt("sid") ?: -1)
        if (url.isNotEmpty() && url !in activeExternalSubtitles) {
            activeExternalSubtitles = activeExternalSubtitles + url
        }
    }

    override fun setSubtitlePosition(position: Int) = send { it.setPropertyInt("sub-pos", position) }

    override fun setSubtitleScale(scale: Double) = send { it.setPropertyDouble("sub-scale", scale) }

    override fun setSubtitleDelay(seconds: Double) = send { it.setPropertyDouble("sub-delay", seconds) }

    override fun setSubtitleMarginY(margin: Int) = send { it.setPropertyInt("sub-margin-y", margin) }

    override fun setSubtitleAlignX(alignment: String) = send { it.setPropertyString("sub-align-x", alignment) }

    override fun setSubtitleAlignY(alignment: String) = send { it.setPropertyString("sub-align-y", alignment) }

    override fun setSubtitleStyle(config: Map<String, Any>) = send { it.applySubtitleStyle(config) }

    override fun setSubtitleFontSize(size: Int) = send { it.setPropertyInt("sub-font-size", size) }

    override fun setSubtitleBorderStyle(style: String) = send { it.setPropertyString("sub-border-style", style) }

    override fun setSubtitleBackgroundColor(color: String) = send { it.setPropertyString("sub-back-color", color) }

    override fun setSubtitleAssOverride(mode: String) {
        send { it.setPropertyString("sub-ass-override", if (mode == "no") "scale" else mode) }
    }

    override fun getAudioTracks(): List<Map<String, Any>> = mpv?.readAudioTracks() ?: emptyList()

    override fun setAudioTrack(trackId: Int) = send { m ->
        synchronized(trackChoice) {
            initialAudioId = trackId
            m.applyAudioTrack(trackId)
        }
    }

    override fun setAudioDelay(seconds: Double) = send { it.setPropertyDouble("audio-delay", seconds) }

    override fun setVolumeBoost(percent: Int) = send {
        it.setPropertyInt("volume-max", 200)
        it.setPropertyInt("volume", percent)
    }

    override fun setDialogueBoost(enabled: Boolean) = send {
        it.setPropertyString(
            "af",
            if (enabled) "lavfi=[equalizer=f=100:t=q:w=1.2:g=-6,equalizer=f=2800:t=q:w=1.2:g=5]" else "",
        )
    }

    override fun setMonoDownmix(enabled: Boolean) = send {
        it.setPropertyString("audio-channels", if (enabled) "mono" else "auto-safe")
    }

    override fun getCurrentAudioTrack(): Int = mpv?.getPropertyInt("aid") ?: 0

    override fun setZoomedToFill(zoomed: Boolean) {
        val panscanValue = if (zoomed) 1.0 else 0.0
        Log.i(TAG, "setZoomedToFill: setting panscan to $panscanValue")
        send { it.setPropertyDouble("panscan", panscanValue) }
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
                synchronized(trackChoice) {
                    initialAudioId?.let { if (it > 0) mpv?.applyAudioTrack(it) }
                    mpv?.applySubtitleTrack(initialSubtitleId)
                }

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
            MPVLib.MPV_EVENT_IDLE -> {
                // Without this a file that will not open leaves the player on its spinner.
                val idleNow = mpv?.getPropertyBoolean("idle-active") ?: false
                val generation = loadGenerations.onIdle(idleNow) ?: return
                Log.w(TAG, "mpv gave up the file it was loading")
                mainHandler.post {
                    if (!isRunning || !loadGenerations.isLatest(generation)) return@post
                    _isLoading = false
                    delegate?.onLoadingChanged(false)
                    delegate?.onError(LOAD_FAILED_ERROR)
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
