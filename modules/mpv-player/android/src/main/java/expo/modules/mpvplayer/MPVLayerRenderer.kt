package expo.modules.mpvplayer

import android.content.Context
import android.content.res.AssetManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.system.Os
import android.util.Log
import android.view.Surface
import android.view.SurfaceView
import android.view.View
import expo.modules.mpvplayer.nativeplayer.MpvOwnership
import expo.modules.mpvplayer.nativeplayer.engine.PlayerEngine
import expo.modules.mpvplayer.nativeplayer.engine.TransportEngine
import expo.modules.mpvplayer.nativeplayer.engine.VideoLoadConfig
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONArray
import org.json.JSONException

internal fun normalizeVideoDimensions(width: Int, height: Int, rotation: Int): Pair<Int, Int> {
    val normalizedRotation = ((rotation % 360) + 360) % 360
    return if (normalizedRotation == 90 || normalizedRotation == 270) {
        height to width
    } else {
        width to height
    }
}

/** mpv `sub-font` for a font setting. "System" is mpv's default: an empty one leaves libass picking per glyph. */
internal fun mpvSubtitleFont(font: String): String = when (font) {
    "System" -> "sans-serif"
    "sans-serif" -> "Roboto"
    "serif" -> "Noto Serif"
    "monospace" -> "Droid Sans Mono"
    "opendyslexic" -> "OpenDyslexic"
    else -> font
}

/** libmpv playback, the Android counterpart of the iOS MPVLayerRenderer (see mpv-on-android). */
class MPVLayerRenderer(
    private val context: Context,
    private val voDriver: String = "gpu-next",
) : PlayerEngine, MPVLib.EventObserver {
    
    companion object {
        private const val TAG = "MPVLayerRenderer"
        
        const val MPV_FORMAT_NONE = 0
        const val MPV_FORMAT_STRING = 1
        const val MPV_FORMAT_OSD_STRING = 2
        const val MPV_FORMAT_FLAG = 3
        const val MPV_FORMAT_INT64 = 4
        const val MPV_FORMAT_DOUBLE = 5
        const val MPV_FORMAT_NODE = 6

        // Options that keep mpv's built-in scripts from loading (see startOwned).
        private val BUILTIN_SCRIPTS_OFF = listOf(
            "ytdl" to "no",
            "load-stats-overlay" to "no",
            "load-console" to "no",
            "load-commands" to "no",
            "load-select" to "no",
            "load-context-menu" to "no",
            "load-positioning" to "no",
        )

        // One worker for every renderer: only one player is alive at a time,
        // and a daemon thread never keeps the process from exiting.
        private val surfaceSizeExecutor = Executors.newSingleThreadExecutor { task ->
            Thread(task, "mpv-surface-size").apply { isDaemon = true }
        }
    }

    private fun isTvDevice(): Boolean {
        return DeviceKind.isTelevision(context)
    }

    /**
     * The emulator's MediaCodec cannot bind an output surface, and H.264 then wedges the core
     * (an ANR on the next command), so it decodes in software. Only emulator-only signals count.
     */
    private fun isEmulator(): Boolean {
        val hardware = Build.HARDWARE.lowercase()
        if (hardware == "goldfish" || hardware == "ranchu") return true

        val product = Build.PRODUCT
        if (product == "sdk" || product.startsWith("sdk_")) return true

        val fingerprint = Build.FINGERPRINT
        return fingerprint.startsWith("generic") ||
            fingerprint.contains("emulator", ignoreCase = true)
    }

    override var delegate: TransportEngine.Delegate? = null
    
    private val mainHandler = Handler(Looper.getMainLooper())

    // The latest surface size not yet handed to mpv; see updateSurfaceSize.
    private val pendingSurfaceSize = AtomicReference<String?>(null)
    
    private var surface: Surface? = null
    @Volatile private var isRunning = false
    @Volatile private var pendingOwnershipToken: Any? = null
    @Volatile private var activeOwnershipToken: Any? = null

    // One handle per player; stop() destroys it on its teardown thread (see MPVLib).
    @Volatile private var mpv: MPVLib? = null

    /** Retained across mpv re-creation; see setMute. */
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

    // time-pos fires every frame; reports are throttled to 1/s except while seeking. Keep it.
    private var lastProgressUpdateTime: Long = 0
    private var _isSeeking: Boolean = false
    @Volatile private var seekReportGeneration = 0L
    @Volatile private var seekReportRequestId: Long? = null
    @Volatile private var activeSeekReportRequestId: Long? = null
    // Which file the position values belong to; see MpvLoadGenerations.
    private val loadGenerations = MpvLoadGenerations()
    // Event thread: position updates dropped while a load waited for its file.
    private var skippedReplacedFileUpdates = 0
    // libmpv can announce one EOF through both the property and END_FILE.
    private var didNotifyPlaybackEnd: Boolean = false
    
    private var _videoWidth: Int = 0
    private var _videoHeight: Int = 0
    private var _videoRotation: Int = 0
    
    override val videoWidth: Int
        get() = _videoWidth

    override val videoHeight: Int
        get() = _videoHeight

    /** mpv renders subtitles into the video surface — no separate overlay view. */
    override val subtitleOverlay: View? = null
    
    private var currentUrl: String? = null
    private var currentHeaders: Map<String, String>? = null
    private var pendingExternalSubtitles: List<String> = emptyList()
    // The item's sidecars; pendingExternalSubtitles is drained at FILE_LOADED, this survives
    // for a recovery reload.
    private var activeExternalSubtitles: List<String> = emptyList()
    private var initialSubtitleId: Int? = null
    private var initialAudioId: Int? = null
    private var currentLoop: Boolean = false
    
    override val isPausedState: Boolean
        get() = _isPaused

    override val currentPosition: Double
        get() = cachedPosition

    override val duration: Double
        get() = cachedDuration
    
    /** Drives the hwdec choice and the TV-only resume recovery. */
    override val isTv: Boolean = isTvDevice()

    override fun start(
        owner: PlayerEngine.Owner,
        onStarted: () -> Unit,
    ) {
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
                startOwned(mpvOwner, onStarted)
            }
            if (Looper.myLooper() == Looper.getMainLooper()) {
                startAction.run()
            } else {
                mainHandler.post(startAction)
            }
        }
    }

    private fun startOwned(
        owner: MpvOwnership.Owner,
        onStarted: () -> Unit,
    ) {
        try {
            val mpv = MPVLib.create(context)
            this.mpv = mpv
            mpv.addObserver(this)

            val mpvDir = File(context.getExternalFilesDir(null) ?: context.filesDir, "mpv")
            if (!mpvDir.exists()) mpvDir.mkdirs()

            // Writable dirs let fontconfig keep its index instead of re-walking /system/fonts
            // (1-2 s and 10-30 MB) on every re-init.
            try {
                val cacheDir = context.cacheDir.absolutePath
                val configDir = (context.getExternalFilesDir(null) ?: context.filesDir).absolutePath
                Os.setenv("XDG_CACHE_HOME", cacheDir, true)
                Os.setenv("XDG_CONFIG_HOME", configDir, true)
                Os.setenv("HOME", configDir, true)
            } catch (e: Exception) {
                Log.w(TAG, "Could not set XDG/HOME env for fontconfig: ${e.message}")
            }

            copyFontsToConfigDir(mpvDir)

            mpv?.setOptionString("config", "yes")
            mpv?.setOptionString("config-dir", mpvDir.path)
            
            mpv?.setOptionString("vo", voDriver)
            mpv?.setOptionString("gpu-context", "android")
            mpv?.setOptionString("opengl-es", "yes")
            
            mpv?.setOptionString("hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1")

            // No cache-pause-initial (see video-start); the cache settings come in load().
            // TV: zero-copy mediacodec and the fast profile; phone: mediacodec-copy.
            when {
                isEmulator() -> mpv?.setOptionString("hwdec", "no")
                isTv -> {
                    mpv?.setOptionString("hwdec", "mediacodec")
                    mpv?.setOptionString("profile", "fast")
                    // Backward seeks re-fetch; saves up to ~30 MiB on a low-memory box.
                    mpv?.setOptionString("demuxer-seekable-cache", "no")
                    // Absorbs page-fault stalls (default ~0.2 s) under swap pressure.
                    mpv?.setOptionString("audio-buffer", "0.5")
                }
                else -> mpv?.setOptionString("hwdec", "mediacodec-copy")
            }
            
            // Keyframe seeks: much faster on network streams.
            mpv?.setOptionString("hr-seek", "no")
            mpv?.setOptionString("hr-seek-framedrop", "yes")
            
            // Subtitles anchored to the viewport's fit rectangle, for text and ASS alike.
            mpv?.setOptionString("sub-scale-with-window", "no")
            mpv?.setOptionString("sub-use-margins", "yes")
            mpv?.setOptionString("sub-ass-force-margins", "yes")
            // The app applies the scale itself.
            mpv?.setOptionString("sub-ass-scale-with-window", "no")
            mpv?.setOptionString("subs-match-os-language", "yes")
            mpv?.setOptionString("subs-fallback", "yes")
            mpv?.setOptionString("sub-vsfilter-bidi-compat", "yes")
            
            // Set to yes when a surface is attached.
            mpv?.setOptionString("force-window", "no")
            mpv?.setOptionString("keep-open", "always")

            // Each built-in script costs a thread and a Lua state per play (see mpv-on-android).
            for ((option, value) in BUILTIN_SCRIPTS_OFF) {
                mpv?.setOptionString(option, value)
            }

            mpv.initialize()

            // A fresh instance starts audible, which would contradict JS.
            if (isMuted) mpv.setPropertyBoolean("mute", true)

            observeProperties()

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
                activeOwnershipToken?.let(MpvOwnership::release)
                activeOwnershipToken = null
            }
        }
    }
    
    /** libass reads the system fonts, but bundled assets only from a file path. */
    private fun copyFontsToConfigDir(mpvDir: File) {
        val fontsDir = File(mpvDir, "fonts")
        if (!fontsDir.exists()) fontsDir.mkdirs()

        val customFonts = arrayOf(
            "OpenDyslexic-Regular.otf",
            "OpenDyslexic-Bold.otf",
            "OpenDyslexic-Italic.otf",
            "OpenDyslexic-BoldItalic.otf"
        )
        customFonts.forEach { fileName ->
            val file = File(fontsDir, fileName)
            if (file.exists() && file.length() > 0) return@forEach

            val tempFile = File(fontsDir, "$fileName.tmp")
            try {
                if (file.exists()) file.delete()
                if (tempFile.exists()) tempFile.delete()

                context.assets.open("fonts/$fileName", AssetManager.ACCESS_STREAMING).use { input ->
                    FileOutputStream(tempFile).use { output ->
                        input.copyTo(output)
                    }
                }

                if (!tempFile.renameTo(file)) {
                    throw IllegalStateException("Failed to rename ${tempFile.name} to ${file.name}")
                }
            } catch (e: Exception) {
                tempFile.delete()
                Log.w(TAG, "Failed to copy custom font $fileName: ${e.message}")
            }
        }
    }

    override fun stop() {
        invalidateSeekReports()
        // Released by the teardown below, once mpv no longer renders into it.
        val sink = offscreenSink
        offscreenSink = null
        // A failed sink is retried by the next session, not by every detach.
        offscreenSinkUnavailable = false
        val pendingToken = pendingOwnershipToken
        val activeToken = activeOwnershipToken
        if (!isRunning && pendingToken == null && activeToken == null) return

        pendingOwnershipToken = null
        pendingToken?.let(MpvOwnership::cancel)
        activeOwnershipToken = null

        val m = mpv
        mpv = null
        isRunning = false

        // Cleared here, so the next player never sees this one's values during the teardown.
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
            try {
                m.setOptionString("force-window", "no")
            } catch (e: Exception) {
                Log.e(TAG, "Error clearing force-window: ${e.message}")
            }
            try {
                // Releases the hardware decoders.
                m.command(arrayOf("stop"))
            } catch (e: Exception) {
                Log.e(TAG, "Error stopping mpv playback: ${e.message}")
            }
            try {
                m.removeObserver(this)
            } catch (e: Exception) {
                Log.e(TAG, "Error removing mpv observer: ${e.message}")
            }
            try {
                m.detachSurface()
            } catch (e: Exception) {
                Log.e(TAG, "Error detaching mpv surface: ${e.message}")
            } finally {
                sink?.release()
                activeToken?.let(MpvOwnership::release)
            }
            // Last, after the ownership release: free the core (see mpv-on-android).
            try {
                m.destroy()
            } catch (e: Exception) {
                Log.e(TAG, "Error destroying mpv: ${e.message}")
            }
        }.also { it.isDaemon = true }.start()
    }
    
    override fun attachSurfaceView(surfaceView: SurfaceView) {
        attachSurface(surfaceView.holder.surface)
    }

    /** The VO stays alive across picture-in-picture surface swaps, so rendering resumes at once. */
    fun attachSurface(surface: Surface) {
        this.surface = surface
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
    // A device that cannot make one is not asked again on every detach.
    private var offscreenSinkUnavailable = false

    /** Keeps the VO alive: tearing it down on each surface swap left PiP black. */
    override fun detachSurface() {
        this.surface = null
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
    
    /** From surfaceChanged. */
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

    /**
     * Restores video after the system took the surface (TV screensaver, background). Zero-copy
     * MediaCodec stays bound to the dead surface, and only a fresh loadfile rebuilds it, so this
     * reloads at the cached position (see android-background-playback).
     */
    override fun recoverVideoOutput(surface: Surface?) {
        if (!isRunning) {
            Log.w(TAG, "[Recover] recoverVideoOutput — renderer not running, skipping")
            return
        }
        val url = currentUrl ?: run {
            Log.w(TAG, "[Recover] recoverVideoOutput — no URL loaded, skipping")
            return
        }

        // For a surface that survived, so surfaceCreated never fired.
        surface?.takeIf { it.isValid }?.let { mpv?.attachSurface(it) }

        Log.i(
            TAG,
            "[Recover] reload recovery — pos=$cachedPosition, aid=${getCurrentAudioTrack()}, sid=${getCurrentSubtitleTrack()}"
        )

        // Passed into load(), which sets the initial ids from its config; applied at FILE_LOADED.
        val savedAid = getCurrentAudioTrack()
        val savedSid = getCurrentSubtitleTrack()

        // mpv shows the first frame even while paused.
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

        // load() leaves pause alone, and recovery can run while playing.
        if (playbackResumeIntent) play() else pause()
    }

    /** mpv sets vid=no when the decoder dies on a lost surface; audio plays on regardless. */
    override fun isVideoOutputBroken(): Boolean {
        if (!isRunning) return false
        return try {
            // Audio-only media has vid=no too.
            val hasVideoTrack = run {
                val trackCount = mpv?.getPropertyInt("track-list/count") ?: 0
                (0 until trackCount).any {
                    mpv?.getPropertyString("track-list/$it/type") == "video"
                }
            }
            if (!hasVideoTrack) {
                Log.i(TAG, "[Recover] isVideoOutputBroken — no video track (audio-only), healthy")
                return false
            }
            val vid = mpv?.getPropertyString("vid")
            val voConfigured = mpv?.getPropertyBoolean("vo-configured") ?: false
            val broken = vid == "no" || !voConfigured
            Log.i(TAG, "[Recover] isVideoOutputBroken — vid=$vid, vo-configured=$voConfigured, broken=$broken")
            broken
        } catch (e: Exception) {
            // Healthy, rather than a reload on every resume.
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
        // The duration event reports this until time-pos arrives; left at 0 it once cleared a
        // resumed item's resume point.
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

    /**
     * The playlist entry mpv is playing, or null once a newer load took it out. Read at the start
     * event, as this binding passes no event data, so a late read can name a replacement.
     */
    private fun playingEntryId(): Long? {
        val playlist = mpv?.getPropertyString("playlist") ?: return null
        return try {
            val entries = JSONArray(playlist)
            (0 until entries.length())
                .map { entries.getJSONObject(it) }
                .firstOrNull { it.optBoolean("playing") }
                ?.optLong("id")
        } catch (e: JSONException) {
            Log.w(TAG, "Unreadable playlist at start of file: ${e.message}")
            null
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
    
    private fun observeProperties() {
        mpv?.observeProperty("duration", MPV_FORMAT_DOUBLE)
        mpv?.observeProperty("time-pos", MPV_FORMAT_DOUBLE)
        mpv?.observeProperty("pause", MPV_FORMAT_FLAG)
        mpv?.observeProperty("track-list/count", MPV_FORMAT_INT64)
        mpv?.observeProperty("chapter-list/count", MPV_FORMAT_INT64)
        mpv?.observeProperty("paused-for-cache", MPV_FORMAT_FLAG)
        mpv?.observeProperty("demuxer-cache-duration", MPV_FORMAT_DOUBLE)
        mpv?.observeProperty("eof-reached", MPV_FORMAT_FLAG)
        // For the PiP aspect ratio.
        mpv?.observeProperty("video-params/w", MPV_FORMAT_INT64)
        mpv?.observeProperty("video-params/h", MPV_FORMAT_INT64)
        mpv?.observeProperty("video-params/rotate", MPV_FORMAT_INT64)
    }

    // MARK: - Playback Controls
    
    override fun play() {
        mpv?.setPropertyBoolean("pause", false)
    }
    
    override fun pause() {
        mpv?.setPropertyBoolean("pause", true)
    }
    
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

    /** Mutes the player, not the device. Retained across mpv re-creation. */
    override fun setMute(muted: Boolean) {
        isMuted = muted
        mpv?.setPropertyBoolean("mute", muted)
    }
    
    override fun getSpeed(): Double {
        return mpv?.getPropertyDouble("speed") ?: _playbackSpeed
    }

    override fun getChapters(): List<Map<String, Any>> {
        val chapters = mutableListOf<Map<String, Any>>()
        val count = mpv?.getPropertyInt("chapter-list/count") ?: 0
        for (i in 0 until count) {
            val title = mpv?.getPropertyString("chapter-list/$i/title") ?: ""
            val time = mpv?.getPropertyDouble("chapter-list/$i/time") ?: 0.0
            chapters.add(mapOf("name" to title, "startSec" to time))
        }
        return chapters
    }
    
    // MARK: - Subtitle Controls
    
    override fun getSubtitleTracks(): List<Map<String, Any>> {
        val tracks = mutableListOf<Map<String, Any>>()
        
        val trackCount = mpv?.getPropertyInt("track-list/count") ?: 0
        
        for (i in 0 until trackCount) {
            val trackType = mpv?.getPropertyString("track-list/$i/type") ?: continue
            if (trackType != "sub") continue
            
            val trackId = mpv?.getPropertyInt("track-list/$i/id") ?: continue
            val track = mutableMapOf<String, Any>("id" to trackId)

            mpv?.getPropertyString("track-list/$i/title")?.let { track["title"] = it }
            mpv?.getPropertyString("track-list/$i/lang")?.let { track["lang"] = it }
            mpv?.getPropertyString("track-list/$i/codec")?.let { track["codec"] = it }

            // Identity for the JS resolver (see track-selection); ff-index is diagnostic only.
            val external = mpv?.getPropertyBoolean("track-list/$i/external") ?: false
            track["external"] = external
            mpv?.getPropertyString("track-list/$i/external-filename")?.let {
                track["externalFilename"] = it
            }
            mpv?.getPropertyInt("track-list/$i/ff-index")?.let { track["ffIndex"] = it }

            val selected = mpv?.getPropertyBoolean("track-list/$i/selected") ?: false
            track["selected"] = selected

            tracks.add(track)
        }

        return tracks
    }
    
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
        val isAss = trackId >= 0 && subtitleCodecFor(trackId).let { it == "ass" || it == "ssa" }
        mpv?.setPropertyString("sub-ass-style-overrides", if (isAss) "Encoding=-1" else "")
    }

    private fun subtitleCodecFor(trackId: Int): String? {
        val trackCount = mpv?.getPropertyInt("track-list/count") ?: 0
        for (i in 0 until trackCount) {
            if (mpv?.getPropertyString("track-list/$i/type") != "sub") continue
            if (mpv?.getPropertyInt("track-list/$i/id") != trackId) continue
            return mpv?.getPropertyString("track-list/$i/codec")
        }
        return null
    }
    
    override fun disableSubtitles() {
        mpv?.setPropertyString("sid", "no")
        applyBidiModeFor(-1)
    }
    
    override fun getCurrentSubtitleTrack(): Int {
        return mpv?.getPropertyInt("sid") ?: 0
    }
    
    override fun addSubtitleFile(url: String, select: Boolean) {
        val flag = if (select) "select" else "cached"
        mpv?.command(arrayOf("sub-add", url, flag))
        if (select) applyBidiModeFor(mpv?.getPropertyInt("sid") ?: -1)
        // Kept for a recovery reload, like the sidecars given to load().
        if (url.isNotEmpty() && url !in activeExternalSubtitles) {
            activeExternalSubtitles = activeExternalSubtitles + url
        }
    }
    
    // MARK: - Subtitle Positioning
    
    override fun setSubtitlePosition(position: Int) {
        mpv?.setPropertyInt("sub-pos", position)
    }
    
    override fun setSubtitleScale(scale: Double) {
        mpv?.setPropertyDouble("sub-scale", scale)
    }

    override fun setSubtitleDelay(seconds: Double) {
        mpv?.setPropertyDouble("sub-delay", seconds)
    }
    
    override fun setSubtitleMarginY(margin: Int) {
        mpv?.setPropertyInt("sub-margin-y", margin)
    }

    override fun setSubtitleAlignX(alignment: String) {
        mpv?.setPropertyString("sub-align-x", alignment)
    }
    
    override fun setSubtitleAlignY(alignment: String) {
        mpv?.setPropertyString("sub-align-y", alignment)
    }

    override fun setSubtitleStyle(config: Map<String, Any>) {
        val isDyslexic = (config["font"] as? String) == "opendyslexic"

        (config["fontSize"] as? Number)?.let {
            val size = if (isDyslexic) it.toInt() + 20 else it.toInt()
            mpv?.setPropertyInt("sub-font-size", size)
        }

        (config["color"] as? String)?.let {
            mpv?.setPropertyString("sub-color", it)
        }

        (config["font"] as? String)?.let { font ->
            mpv?.setPropertyString("sub-font", mpvSubtitleFont(font))
        }

        (config["background"] as? String)?.let { background ->
            if (background.isEmpty()) {
                mpv?.setPropertyString("sub-border-style", "outline-and-shadow")
                mpv?.setPropertyString("sub-shadow-offset", "1")
                mpv?.setPropertyString("sub-border-size", "3")
            } else {
                mpv?.setPropertyString("sub-back-color", background)
                mpv?.setPropertyString("sub-border-style", "background-box")
                val padding = (config["backgroundPadding"] as? Number)?.toInt() ?: 12
                val finalPadding = if (isDyslexic) padding / 2 else padding
                mpv?.setPropertyString("sub-shadow-offset", finalPadding.toString())
                mpv?.setPropertyString("sub-border-size", "0")
            }
        }
    }

    override fun setSubtitleFontSize(size: Int) {
        mpv?.setPropertyInt("sub-font-size", size)
    }

    override fun setSubtitleBorderStyle(style: String) {
        mpv?.setPropertyString("sub-border-style", style)
    }

    override fun setSubtitleBackgroundColor(color: String) {
        mpv?.setPropertyString("sub-back-color", color)
    }

    override fun setSubtitleAssOverride(mode: String) {
        mpv?.setPropertyString("sub-ass-override", if (mode == "no") "scale" else mode)
    }

    // MARK: - Audio Track Controls
    
    override fun getAudioTracks(): List<Map<String, Any>> {
        val tracks = mutableListOf<Map<String, Any>>()
        
        val trackCount = mpv?.getPropertyInt("track-list/count") ?: 0
        
        for (i in 0 until trackCount) {
            val trackType = mpv?.getPropertyString("track-list/$i/type") ?: continue
            if (trackType != "audio") continue
            
            val trackId = mpv?.getPropertyInt("track-list/$i/id") ?: continue
            val track = mutableMapOf<String, Any>("id" to trackId)
            
            mpv?.getPropertyString("track-list/$i/title")?.let { track["title"] = it }
            mpv?.getPropertyString("track-list/$i/lang")?.let { track["lang"] = it }
            mpv?.getPropertyString("track-list/$i/codec")?.let { track["codec"] = it }
            
            val channels = mpv?.getPropertyInt("track-list/$i/audio-channels")
            if (channels != null && channels > 0) {
                track["channels"] = channels
            }
            
            val selected = mpv?.getPropertyBoolean("track-list/$i/selected") ?: false
            track["selected"] = selected
            
            tracks.add(track)
        }
        
        return tracks
    }
    
    override fun setAudioTrack(trackId: Int) {
        Log.i(TAG, "setAudioTrack: setting aid to $trackId")
        mpv?.setPropertyInt("aid", trackId)
    }

    override fun setAudioDelay(seconds: Double) {
        mpv?.setPropertyDouble("audio-delay", seconds)
    }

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
    
    override fun getCurrentAudioTrack(): Int {
        return mpv?.getPropertyInt("aid") ?: 0
    }

    // MARK: - Video Scaling

    override fun setZoomedToFill(zoomed: Boolean) {
        val panscanValue = if (zoomed) 1.0 else 0.0
        Log.i(TAG, "setZoomedToFill: setting panscan to $panscanValue")
        mpv?.setPropertyDouble("panscan", panscanValue)
    }

    // MARK: - Technical Info

    override fun getTechnicalInfo(): Map<String, Any> {
        val info = mutableMapOf<String, Any>()

        // Video dimensions
        mpv?.getPropertyInt("video-params/w")?.takeIf { it > 0 }?.let {
            info["videoWidth"] = it
        }
        mpv?.getPropertyInt("video-params/h")?.takeIf { it > 0 }?.let {
            info["videoHeight"] = it
        }

        // Video codec
        mpv?.getPropertyString("video-format")?.let {
            info["videoCodec"] = it
        }

        // Audio codec
        mpv?.getPropertyString("audio-codec-name")?.let {
            info["audioCodec"] = it
        }

        // FPS (container fps)
        mpv?.getPropertyDouble("container-fps")?.takeIf { it > 0 }?.let {
            info["fps"] = it
        }

        // Video bitrate (bits per second)
        mpv?.getPropertyInt("video-bitrate")?.takeIf { it > 0 }?.let {
            info["videoBitrate"] = it
        }

        // Audio bitrate (bits per second)
        mpv?.getPropertyInt("audio-bitrate")?.takeIf { it > 0 }?.let {
            info["audioBitrate"] = it
        }

        // Demuxer cache duration (seconds of video buffered)
        mpv?.getPropertyDouble("demuxer-cache-duration")?.let {
            info["cacheSeconds"] = it
        }

        // The configured limits, read back to confirm they took; bytes to MiB.
        mpv?.getPropertyInt("demuxer-max-bytes")?.let { bytes ->
            info["demuxerMaxBytes"] = bytes / (1024 * 1024)
        }
        mpv?.getPropertyInt("demuxer-max-back-bytes")?.let { bytes ->
            info["demuxerMaxBackBytes"] = bytes / (1024 * 1024)
        }
        mpv?.getPropertyDouble("cache-secs")?.let { secs ->
            info["cacheSecsLimit"] = secs
        }

        // Dropped frames
        mpv?.getPropertyInt("frame-drop-count")?.let {
            info["droppedFrames"] = it
        }

        mpv?.getPropertyString("vo")?.let {
            info["voDriver"] = it
        }

        // Empty when decoding in software.
        mpv?.getPropertyString("hwdec-current")?.let {
            info["hwdec"] = it
        }

        // After filtering: drops in the pipeline show against container-fps.
        mpv?.getPropertyDouble("estimated-vf-fps")?.takeIf { it > 0 }?.let {
            info["estimatedVfFps"] = it
        }

        mpv?.getPropertyString("video-params/gamma")?.let { info["gamma"] = it }
        mpv?.getPropertyString("video-params/primaries")?.let { info["primaries"] = it }
        mpv?.getPropertyString("video-params/colormatrix")?.let { info["colormatrix"] = it }
        mpv?.getPropertyString("video-params/colorlevels")?.let { info["colorlevels"] = it }
        mpv?.getPropertyString("video-params/pixelformat")?.let { info["pixelformat"] = it }

        return info
    }

    // MARK: - MPVLib.EventObserver
    
    override fun eventProperty(property: String) {
        // Property changed but no value provided
    }
    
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
                    // The cache may be up to 1 s old or a seek target: report mpv's clock.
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
    
    override fun eventProperty(property: String, value: String) {
        // Handle string properties if needed
    }
    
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
                // Throttled to 1/s, except while seeking.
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
    
    /** Reports the cached position, unless a load() landed since [generation] was current. */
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
                if (!loadGenerations.onStartFile(playingEntryId()) && loadGenerations.current == null) {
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
                // A paused seek may get no further time-pos: report the clock before readiness.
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
