package expo.modules.mpvplayer

import expo.modules.mpvplayer.playback.shouldPauseOnPictureInPictureEnd
import expo.modules.mpvplayer.playback.shouldPauseOnActivityStop
import android.os.PowerManager
import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import expo.modules.mpvplayer.nativeplayer.EmbeddedSyncPlay
import expo.modules.mpvplayer.nativeplayer.SyncPlayCommandRecord
import expo.modules.mpvplayer.nativeplayer.SyncPlayStateRecord
import expo.modules.mpvplayer.nativeplayer.engine.PlayerEngine
import expo.modules.mpvplayer.nativeplayer.engine.VideoLoadConfig
import expo.modules.mpvplayer.playback.MediaPlaybackController
import expo.modules.mpvplayer.playback.MediaPlaybackTarget
import expo.modules.mpvplayer.playback.NowPlayingInfo
import expo.modules.mpvplayer.nativeplayer.shouldLeaveSyncPlayOnActivityStop
import expo.modules.mpvplayer.nativeplayer.shouldLeaveSyncPlayOnPictureInPictureEnd

/**
 * The embedded mpv player view. A SurfaceView, not a TextureView: mpv gets its own compositor
 * surface. PiP recreates that surface with stale dimensions, so sizes reach mpv from both
 * surfaceChanged and a layout listener.
 */
class MpvPlayerView(context: Context, appContext: AppContext) : ExpoView(context, appContext),
    PlayerEngine.Delegate, SurfaceHolder.Callback {

    companion object {
        private const val TAG = "MpvPlayerView"

        // After onActivityResumed, so surfaceCreated has given the holder a valid surface.
        private const val RESUME_RECOVERY_DELAY_MS = 300L
    }

    val onLoad by EventDispatcher()
    val onPlaybackStateChange by EventDispatcher()
    val onProgress by EventDispatcher()
    val onError by EventDispatcher()
    val onTracksReady by EventDispatcher()
    val onPictureInPictureChange by EventDispatcher()
    val onSyncPlayAction by EventDispatcher()

    private var surfaceView: SurfaceView
    private var renderer: MPVLayerRenderer? = null
    private var rendererVoDriver: String? = null
    private var rendererTvDecoder: String? = null
    private var pipController: PiPController? = null

    private var currentUrl: String? = null
    private var currentLoop: Boolean = false
    private var cachedPosition: Double = 0.0
    private var cachedDuration: Double = 0.0
    private var intendedPlayState: Boolean = false
    private var surfaceReady: Boolean = false
    private var pendingConfig: VideoLoadConfig? = null
    private var rendererStarted: Boolean = false

    private val pipHandler = Handler(Looper.getMainLooper())
    private var isInPictureInPicture = false

    // A resume reloads a decoder left on a dead surface (see MPVLayerRenderer.recoverAfterResume).
    private var hostActivity: Activity? = null
    private var lifecycleCallbacks: Application.ActivityLifecycleCallbacks? = null
    private var lifecycleRegistered = false
    private val recoverResumeRunnable = Runnable { runResumeRecovery() }

    // Media session, notification and foreground service: made on the first load, kept across
    // destroy() (the JS stop), released when the view leaves the window.
    private var mediaPlayback: MediaPlaybackController? = null
    // The player screen only: a clip view (the Settings subtitle preview) took the audio focus.
    private var backgroundPlaybackEnabled = false
    private var hostStopped = false
    private var nowPlaying: NowPlayingInfo? = null
    private var isLoadingMedia = false
    // mpv keeps its last pause state after a failed load or stream.
    private var playbackFailed = false
    private var playbackSpeedValue = 1.0

    private var sessionSkipForward = 30.0
    private var sessionSkipBack = 10.0
    private var liveStream = false

    private val syncHandler = Handler(Looper.getMainLooper())
    private val syncPlay = EmbeddedSyncPlay(
        player = object : EmbeddedSyncPlay.Player {
            override val positionSeconds get() = renderer?.currentPosition ?: cachedPosition
            override val durationSeconds get() = cachedDuration
            override fun play() = this@MpvPlayerView.play()
            override fun pause() = this@MpvPlayerView.pause()
            override fun seekToExact(seconds: Double) = this@MpvPlayerView.seekToExact(seconds)
            override fun setNormalSpeed() = setSpeed(1.0)
        },
        emit = { onSyncPlayAction(it) },
        nowMs = System::currentTimeMillis,
        schedule = { delay, task ->
            val runnable = Runnable { task() }
            syncHandler.postDelayed(runnable, delay)
            val cancel: () -> Unit = { syncHandler.removeCallbacks(runnable) }
            cancel
        }
    )

    private val mediaPlaybackTarget = object : MediaPlaybackTarget {
        override val isPlaying get() = rendererStarted && !playbackFailed && !isPaused()
        override val isBuffering get() = isLoadingMedia
        override val positionSeconds get() = cachedPosition
        override val durationSeconds get() = cachedDuration
        override val playbackSpeed get() = playbackSpeedValue
        override val isNetworkSource get() = currentUrl?.startsWith("http", ignoreCase = true) == true
        override val nowPlaying get() = this@MpvPlayerView.nowPlaying
        override val seekForwardSeconds get() = sessionSkipForward
        override val seekBackSeconds get() = sessionSkipBack
        override val canSeek get() = !liveStream

        // In a group Next and Previous go to its queue, and only there.
        override val canSkipToNext get() = syncPlay.hasNext
        override val canSkipToPrevious get() = !syncPlay.active || syncPlay.hasPrevious

        override fun play() = playByUser()
        override fun pause() = pauseByUser()

        // In a group a pause only asks the server: the sound would play on until it answers.
        override fun pauseForInterruption() {
            this@MpvPlayerView.pause()
            syncPlay.request("pause")
        }

        // Only this member stops: pausing the group re-paused everyone for as long as a call lasted.
        override fun pauseForRefusedFocus() = this@MpvPlayerView.pause()

        override fun seekTo(seconds: Double) {
            if (!syncPlay.requestSeek(seconds)) this@MpvPlayerView.seekTo(seconds)
        }
        override fun seekBy(seconds: Double) = seekByUser(seconds)
        override fun skipToNext() { syncPlay.request("next") }
        override fun skipToPrevious() {
            if (!syncPlay.request("previous")) this@MpvPlayerView.seekTo(0.0)
        }
        override fun stop() { syncPlay.request("stop") }
    }

    private fun playByUser() { if (!syncPlay.request("play")) play() }
    private fun pauseByUser() { if (!syncPlay.request("pause")) pause() }
    private fun seekByUser(seconds: Double) {
        if (!syncPlay.requestSeek(cachedPosition + seconds)) seekBy(seconds)
    }

    init {
        setBackgroundColor(Color.BLACK)

        surfaceView = SurfaceView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        surfaceView.holder.addCallback(this@MpvPlayerView)
        addView(surfaceView)

        // The PiP black-screen fix: mpv resizes its swapchain before rendering at the new size.
        surfaceView.addOnLayoutChangeListener { _, left, top, right, bottom,
                                                  oldLeft, oldTop, oldRight, oldBottom ->
            val w = right - left
            val h = bottom - top
            val oldW = oldRight - oldLeft
            val oldH = oldBottom - oldTop
            if (w > 0 && h > 0 && (w != oldW || h != oldH)) {
                updateSurfaceGeometry(w, h)
            }
        }

        pipController = PiPController(context, appContext)
        pipController?.autoEnterAllowed = backgroundPlaybackEnabled
        pipController?.setPlayerView(surfaceView)
        pipController?.delegate = object : PiPController.Delegate {
            override fun onPlay() = playByUser()

            override fun onPause() = pauseByUser()

            override fun onSeekBy(seconds: Double) = seekByUser(seconds)

            override fun onPictureInPictureModeChanged(isInPiP: Boolean) {
                isInPictureInPicture = isInPiP
                // Closed, the window leaves its activity stopped and the video playing unseen.
                if (shouldLeaveSyncPlayOnPictureInPictureEnd(
                        inPictureInPicture = isInPiP,
                        activityStopped = hostStopped,
                        syncPlayActive = syncPlay.active,
                        dismissing = false
                    )) {
                    Log.i(TAG, "Picture in picture closed: leaving the group")
                    syncPlay.suspend()
                } else if (backgroundPlaybackEnabled && shouldPauseOnPictureInPictureEnd(
                        inPictureInPicture = isInPiP,
                        activityStopped = hostStopped,
                        dismissing = false
                    )) {
                    Log.i(TAG, "Picture in picture closed: pausing")
                    pause()
                }
                if (isInPiP) {
                    pipHandler.removeCallbacksAndMessages(null)
                    pipHandler.postDelayed({ syncSurfaceSizeToView() }, 100)
                    pipHandler.postDelayed({ syncSurfaceSizeToView() }, 500)
                } else {
                    pipHandler.removeCallbacksAndMessages(null)
                    pipHandler.postDelayed({ syncSurfaceSizeToView() }, 100)
                }
                onPictureInPictureChange(mapOf("isActive" to isInPiP))
            }
        }

        registerLifecycleCallbacks()
    }

    /** Lazily, on the first load: the drivers are fixed at construction and come with the source. */
    private fun ensureRendererStarted(config: VideoLoadConfig) {
        if (rendererStarted) {
            loadPendingVideo()
            return
        }

        try {
            val wantedVoDriver = config.voDriver ?: "gpu-next"
            val wantedTvDecoder = resolveMpvTvDecoder(config.tvDecoder)
            if (renderer == null || rendererVoDriver != wantedVoDriver || rendererTvDecoder != wantedTvDecoder) {
                renderer?.stop()
                renderer = MPVLayerRenderer(context, voDriver = wantedVoDriver, tvDecoder = wantedTvDecoder)
                rendererVoDriver = wantedVoDriver
                rendererTvDecoder = wantedTvDecoder
            }
            // On every start: cleanup() nulls the delegate but keeps the renderer.
            renderer?.delegate = this
            renderer?.start(PlayerEngine.Owner.EMBEDDED_VIEW) {
                rendererStarted = true

                surfaceView.holder.surface?.takeIf { it.isValid }?.let { surface ->
                    renderer?.attachSurface(surface)
                    syncSurfaceSizeToView()
                }
                loadPendingVideo()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start renderer: ${e.message}")
            onError(mapOf("error" to "Failed to start renderer: ${e.message}"))
        }
    }

    private fun loadPendingVideo() {
        if (!rendererStarted || !surfaceReady) return
        pendingConfig?.let(::loadVideoInternal)
        pendingConfig = null
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        val surface = holder.surface
        surfaceReady = true

        if (rendererStarted) {
            renderer?.attachSurface(surface)
            syncSurfaceSizeToView()
        }

        pendingConfig?.let(::ensureRendererStarted)
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        if (width > 0 && height > 0) {
            updateSurfaceGeometry(width, height)
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        surfaceReady = false
        renderer?.detachSurface()
        // No mpv "stop": playback goes on and the next surfaceCreated re-attaches.
    }

    private fun syncSurfaceSizeToView() {
        if (!surfaceReady) return
        val w = surfaceView.width
        val h = surfaceView.height
        if (w > 0 && h > 0) {
            updateSurfaceGeometry(w, h)
        }
    }

    private fun updateSurfaceGeometry(width: Int, height: Int) {
        renderer?.updateSurfaceSize(width, height)
    }

    private val sourcesAhead = SourcesAhead()

    fun loadVideoFromProp(config: VideoLoadConfig) {
        if (!sourcesAhead.caughtUp(config.url)) loadVideo(config)
    }

    /** What the props would say; React holds those back until the app is in front again. */
    fun updateInPictureInPicture(
        config: VideoLoadConfig?,
        metadata: Map<String, Any?>?,
        syncPlay: SyncPlayStateRecord?
    ) {
        // First: the next video's commands are for its entry in the queue.
        updateSyncPlay(syncPlay)
        metadata?.let(::setNowPlayingMetadata)
        if (config == null || config.url == currentUrl) return
        sourcesAhead.add(config.url)
        loadVideo(config)
    }

    fun loadVideo(config: VideoLoadConfig) {
        if (currentUrl == config.url && currentLoop == config.loop) {
            return
        }

        pendingConfig = config
        if (surfaceReady) {
            ensureRendererStarted(config)
        }
    }

    private fun loadVideoInternal(config: VideoLoadConfig) {
        currentUrl = config.url
        currentLoop = config.loop
        playbackFailed = false
        ensureMediaPlayback()

        renderer?.load(config)

        // Said either way: the view is reused, and a group's item opens paused.
        if (config.autoplay) play() else pause()

        onLoad(mapOf("url" to config.url))
    }

    fun loadVideo(url: String, headers: Map<String, String>? = null) {
        loadVideo(VideoLoadConfig(url = url, headers = headers))
    }

    fun setLiveStream(live: Boolean) {
        if (liveStream == live) return
        liveStream = live
        mediaPlayback?.updatePlaybackState()
    }

    fun setSessionSkipSeconds(forward: Double?, backward: Double?) {
        forward?.takeIf { it > 0 }?.let { sessionSkipForward = it }
        backward?.takeIf { it > 0 }?.let { sessionSkipBack = it }
    }

    fun setBackgroundPlayback(enabled: Boolean) {
        if (backgroundPlaybackEnabled == enabled) return
        backgroundPlaybackEnabled = enabled
        pipController?.autoEnterAllowed = enabled
        if (!enabled) releaseMediaPlayback() else if (currentUrl != null) ensureMediaPlayback()
    }

    private fun ensureMediaPlayback() {
        if (!backgroundPlaybackEnabled || mediaPlayback != null) return
        mediaPlayback = MediaPlaybackController(context, mediaPlaybackTarget, "AdafinPlayer").also {
            it.start()
        }
    }

    fun setNowPlayingMetadata(metadata: Map<String, Any?>?) {
        nowPlaying = metadata?.let {
            @Suppress("UNCHECKED_CAST")
            NowPlayingInfo(
                title = (it["title"] as? String)?.takeIf { t -> t.isNotBlank() } ?: "Adafin",
                subtitle = (it["artist"] as? String)?.takeIf { a -> a.isNotBlank() },
                album = (it["albumTitle"] as? String)?.takeIf { a -> a.isNotBlank() },
                artworkUri = (it["artworkUri"] as? String)?.takeIf { a -> a.isNotBlank() },
                artworkHeaders = (it["artworkHeaders"] as? Map<String, Any?>)
                    ?.mapNotNull { (k, v) -> (v as? String)?.let { value -> k to value } }
                    ?.toMap(),
            )
        }
        mediaPlayback?.updateMetadata()
    }

    private fun releaseMediaPlayback() {
        mediaPlayback?.release()
        mediaPlayback = null
        isLoadingMedia = false
    }

    fun play() {
        intendedPlayState = true
        renderer?.play()
        pipController?.setPlaybackRate(1.0)
    }

    fun pause() {
        intendedPlayState = false
        renderer?.pause()
        pipController?.setPlaybackRate(0.0)
    }

    /**
     * Stops mpv and releases the decoder off main ([MPVLayerRenderer.stop]). Call before leaving
     * the player screen: ownership holds a replacement renderer until this teardown ends.
     */
    fun destroy() {
        syncPlay.cancelCommands()
        renderer?.stop()
        isLoadingMedia = false
        // The next mpv handle starts at 1x; JS sets the speed again if needed.
        playbackSpeedValue = 1.0

        // Expo Router reuses this view for the next item (direct-player's destroy() then replace),
        // so the next load must start a new mpv handle, not load into the stopped one.
        rendererStarted = false
        pendingConfig = null
        currentUrl = null
        // After rendererStarted: the renderer keeps its last pause state, and the session would
        // go on saying "playing" and hold the wake lock.
        mediaPlayback?.updatePlaybackState()
    }

    fun seekTo(position: Double) {
        renderer?.seekTo(position)
    }

    /** To the frame asked for, not a keyframe near it: slower, for a group's shared position. */
    private fun seekToExact(position: Double) {
        renderer?.seekToExact(position)
    }

    fun updateSyncPlay(state: SyncPlayStateRecord?) {
        syncPlay.update(state)
        mediaPlayback?.updatePlaybackState()
    }

    fun applySyncPlayCommand(command: SyncPlayCommandRecord, completion: (Boolean) -> Unit) =
        syncPlay.apply(command, completion)

    fun cancelSyncPlayCommands() = syncPlay.cancelCommands()

    fun setAudioDelay(seconds: Double) {
        renderer?.setAudioDelay(seconds)
    }

    fun seekBy(offset: Double) {
        renderer?.seekBy(offset)
    }

    fun setSpeed(speed: Double) {
        renderer?.setSpeed(speed)
        playbackSpeedValue = speed
        mediaPlayback?.updatePlaybackState()
    }

    fun setMute(muted: Boolean) {
        renderer?.setMute(muted)
    }

    /** For the getters that ask mpv: on main they would wait for it (see MpvCommandQueue). */
    fun whenSettled(read: () -> Unit) {
        renderer?.whenSettled(read) ?: read()
    }

    fun getSpeed(): Double {
        return renderer?.getSpeed() ?: 1.0
    }

    fun isPaused(): Boolean {
        return renderer?.isPausedState ?: true
    }

    fun getCurrentPosition(): Double {
        return cachedPosition
    }

    fun getDuration(): Double {
        return cachedDuration
    }

    fun startPictureInPicture() {
        pipController?.startPictureInPicture()
    }

    fun stopPictureInPicture() {
        pipHandler.removeCallbacksAndMessages(null)
        pipController?.stopPictureInPicture()
    }

    fun isPictureInPictureSupported(): Boolean {
        return pipController?.isPictureInPictureSupported() ?: false
    }

    fun isPictureInPictureActive(): Boolean {
        return pipController?.isPictureInPictureActive() ?: false
    }

    fun getSubtitleTracks(): List<Map<String, Any>> {
        return renderer?.getSubtitleTracks() ?: emptyList()
    }

    fun setSubtitleTrack(trackId: Int) {
        renderer?.setSubtitleTrack(trackId)
    }

    fun disableSubtitles() {
        renderer?.disableSubtitles()
    }

    fun getCurrentSubtitleTrack(): Int {
        return renderer?.getCurrentSubtitleTrack() ?: 0
    }

    fun addSubtitleFile(url: String, select: Boolean = true) {
        renderer?.addSubtitleFile(url, select)
    }

    fun setSubtitlePosition(position: Int) {
        renderer?.setSubtitlePosition(position)
    }

    fun setSubtitleScale(scale: Double) {
        renderer?.setSubtitleScale(scale)
    }

    fun setSubtitleDelay(seconds: Double) {
        renderer?.setSubtitleDelay(seconds)
    }

    fun setSubtitleMarginY(margin: Int) {
        renderer?.setSubtitleMarginY(margin)
    }

    fun setSubtitleAlignX(alignment: String) {
        renderer?.setSubtitleAlignX(alignment)
    }

    fun setSubtitleAlignY(alignment: String) {
        renderer?.setSubtitleAlignY(alignment)
    }

    fun setSubtitleStyle(config: Map<String, Any>) {
        renderer?.setSubtitleStyle(config)
    }

    fun setSubtitleFontSize(size: Int) {
        renderer?.setSubtitleFontSize(size)
    }

    fun setSubtitleBorderStyle(style: String) {
        renderer?.setSubtitleBorderStyle(style)
    }

    fun setSubtitleBackgroundColor(color: String) {
        renderer?.setSubtitleBackgroundColor(color)
    }

    fun setSubtitleAssOverride(mode: String) {
        renderer?.setSubtitleAssOverride(mode)
    }

    fun getAudioTracks(): List<Map<String, Any>> {
        return renderer?.getAudioTracks() ?: emptyList()
    }

    fun setAudioTrack(trackId: Int) {
        renderer?.setAudioTrack(trackId)
    }

    fun getCurrentAudioTrack(): Int {
        return renderer?.getCurrentAudioTrack() ?: 0
    }

    private var _isZoomedToFill: Boolean = false

    fun setZoomedToFill(zoomed: Boolean) {
        _isZoomedToFill = zoomed
        renderer?.setZoomedToFill(zoomed)
    }

    fun isZoomedToFill(): Boolean {
        return _isZoomedToFill
    }

    fun getTechnicalInfo(): Map<String, Any> {
        return renderer?.getTechnicalInfo() ?: emptyMap()
    }

    override fun onPositionChanged(position: Double, duration: Double, cacheSeconds: Double) {
        cachedPosition = position
        cachedDuration = duration

        if (pipController?.isPictureInPictureActive() == true) {
            pipController?.setCurrentTime(position, duration)
        }

        onProgress(mapOf(
            "position" to position,
            "duration" to duration,
            "progress" to if (duration > 0) position / duration else 0.0,
            "cacheSeconds" to cacheSeconds
        ))
        mediaPlayback?.onPositionTick()
    }

    override fun onPauseChanged(isPaused: Boolean) {
        pipController?.setPlaybackRate(if (isPaused) 0.0 else 1.0)
        mediaPlayback?.updatePlaybackState()

        onPlaybackStateChange(mapOf(
            "isPaused" to isPaused,
            "isPlaying" to !isPaused
        ))
    }

    override fun onLoadingChanged(isLoading: Boolean) {
        isLoadingMedia = isLoading
        mediaPlayback?.updatePlaybackState()
        onPlaybackStateChange(mapOf(
            "isLoading" to isLoading
        ))
    }

    override fun onReadyToSeek() {
        onPlaybackStateChange(mapOf(
            "isReadyToSeek" to true
        ))
    }

    override fun onTracksReady() {
        onTracksReady(emptyMap<String, Any>())
    }

    override fun onPlaybackEnded() {
        syncPlay.request("ended")
    }

    override fun onVideoDimensionsChanged(width: Int, height: Int) {
        pipController?.setVideoDimensions(width, height)
    }

    override fun onError(message: String) {
        isLoadingMedia = false
        playbackFailed = true
        mediaPlayback?.updatePlaybackState()
        onError(mapOf("error" to message))
    }

    /** PiP owns its own surface and is skipped. */
    private fun runResumeRecovery() {
        if (!rendererStarted) return
        if (pipController?.isPictureInPictureActive() == true) return
        val surface = surfaceView.holder.surface?.takeIf { it.isValid }
        Log.i(TAG, "[Recover] onResume recovery — paused=${!intendedPlayState}, surfaceValid=${surface != null}")
        renderer?.playbackResumeIntent = intendedPlayState
        renderer?.recoverAfterResume(surface)
    }

    private fun registerLifecycleCallbacks() {
        if (lifecycleRegistered) return
        Log.i(TAG, "[Recover] registering lifecycle recovery (isTv=${renderer?.isTv})")
        val app = context.applicationContext as? Application ?: run {
            Log.w(TAG, "Cannot register lifecycle callbacks: no Application")
            return
        }
        // Now, and not at its next resume: the first time the app is left would go unnoticed.
        if (hostActivity == null) hostActivity = findActivity()
        lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {
                if (activity === hostActivity) hostStopped = false
            }
            override fun onActivityResumed(activity: Activity) {
                val host = hostActivity ?: findActivity().also { hostActivity = it }
                if (activity !== host) {
                    if (host == null) {
                        Log.i(TAG, "[Recover] onActivityResumed — host unresolved, activity=${activity.javaClass.simpleName}; skipping")
                    }
                    return
                }
                Log.i(
                    TAG,
                    "[Recover] onActivityResumed — host resumed, hasMedia=${currentUrl != null}, pip=${pipController?.isPictureInPictureActive()}, paused=${!intendedPlayState}"
                )
                if (currentUrl == null) return
                if (pipController?.isPictureInPictureActive() == true) return
                pipHandler.removeCallbacks(recoverResumeRunnable)
                pipHandler.postDelayed(recoverResumeRunnable, RESUME_RECOVERY_DELAY_MS)
            }
            override fun onActivityPaused(activity: Activity) {
                if (activity === hostActivity) {
                    Log.i(TAG, "[Recover] onActivityPaused — host paused")
                }
            }
            override fun onActivityStopped(activity: Activity) {
                if (activity !== hostActivity) return
                Log.i(TAG, "[Recover] onActivityStopped — host stopped")
                hostStopped = true
                if (shouldLeaveSyncPlayOnActivityStop(
                        ownsActivity = true,
                        syncPlayActive = syncPlay.active,
                        inPictureInPicture = isInPictureInPicture,
                        changingConfigurations = activity.isChangingConfigurations,
                        dismissing = false
                    )) {
                    Log.i(TAG, "Player left with no picture in picture: leaving the group")
                    syncPlay.suspend()
                    return
                }
                // Only the player screen plays on with the screen off; leaving the app is leaving the video.
                if (shouldPauseOnActivityStop(
                        isTelevision = DeviceKind.isTelevision(activity),
                        backgroundPlayback = backgroundPlaybackEnabled,
                        screenInteractive = (activity.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true,
                        inPictureInPicture = isInPictureInPicture,
                        changingConfigurations = activity.isChangingConfigurations,
                        dismissing = false
                    )) {
                    Log.i(TAG, "Player left with no picture in picture: pausing")
                    pause()
                }
            }
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {}
        }
        app.registerActivityLifecycleCallbacks(lifecycleCallbacks)
        lifecycleRegistered = true
    }

    private fun unregisterLifecycleCallbacks() {
        pipHandler.removeCallbacks(recoverResumeRunnable)
        if (!lifecycleRegistered) return
        val app = context.applicationContext as? Application
        lifecycleCallbacks?.let { app?.unregisterActivityLifecycleCallbacks(it) }
        lifecycleCallbacks = null
        lifecycleRegistered = false
    }

    private fun findActivity(): Activity? {
        appContext.currentActivity?.let { return it }
        var ctx: Context = context
        while (ctx is ContextWrapper) {
            if (ctx is Activity) return ctx
            ctx = ctx.baseContext
        }
        return null
    }

    /** The full teardown, when the view leaves the window; the JS destroy() only stops mpv. */
    fun cleanup() {
        syncPlay.cancelCommands()
        pipHandler.removeCallbacksAndMessages(null)
        releaseMediaPlayback()
        unregisterLifecycleCallbacks()
        pipController?.stopPictureInPicture()
        renderer?.stop()
        renderer?.delegate = null

        surfaceReady = false
        pendingConfig = null
        currentUrl = null
        rendererStarted = false
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        cleanup()
    }
}
