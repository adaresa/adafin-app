package expo.modules.mpvplayer.nativeplayer.engine

/**
 * What every chrome mode talks to, local decoder or remote target; what needs a screen is in
 * [RenderingEngine]. Track ids are the bridge's, 1-based per kind.
 */
interface TransportEngine {

    /** Engine → chrome callbacks, after the mpv property observations. */
    interface Delegate {
        fun onPositionChanged(position: Double, duration: Double, cacheSeconds: Double)
        fun onSeekCompleted(requestId: Long, position: Double, duration: Double, cacheSeconds: Double) {
            onPositionChanged(position, duration, cacheSeconds)
        }
        fun onPauseChanged(isPaused: Boolean)
        fun onLoadingChanged(isLoading: Boolean)
        fun onReadyToSeek()
        fun onTracksReady()
        fun onError(message: String)
        fun onVideoDimensionsChanged(width: Int, height: Int)
        fun onPlaybackEnded() {}
        fun onChaptersChanged(chapters: List<Map<String, Any>>) {}
        // Dead on Android (no HDR detection); kept for iOS parity.
        fun onHDRModeDetected(isHdr: Boolean, fps: Double) {}
    }

    var delegate: Delegate?

    fun start(owner: PlayerEngine.Owner, onStarted: () -> Unit)
    fun stop()
    var playbackResumeIntent: Boolean

    fun load(config: VideoLoadConfig)
    fun reloadCurrentItem()

    fun play()
    fun pause()
    fun togglePause()
    fun seekTo(seconds: Double)
    /** Shared playback deadlines require the target frame, not a nearby keyframe. */
    fun seekToExact(seconds: Double) = seekTo(seconds)
    fun seekToTracked(seconds: Double, exact: Boolean, requestId: Long) {
        if (exact) seekToExact(seconds) else seekTo(seconds)
    }
    fun seekBy(seconds: Double)
    fun setSpeed(speed: Double)
    /** False when the engine's target cannot change the playback rate: the chrome then offers none. */
    val canChangeSpeed: Boolean get() = true
    fun getSpeed(): Double
    /** Engine mute, retained across reloads (volume left untouched). */
    fun setMute(muted: Boolean)
    fun getChapters(): List<Map<String, Any>>

    /**
     * Runs [read] once the calls made before it have taken effect, off the main thread where those
     * wait for the engine. For the getters below that ask the engine itself.
     */
    fun whenSettled(read: () -> Unit) = read()

    fun getSubtitleTracks(): List<Map<String, Any>>
    fun setSubtitleTrack(trackId: Int)
    fun disableSubtitles()
    fun getCurrentSubtitleTrack(): Int
    fun addSubtitleFile(url: String, select: Boolean)
    fun getAudioTracks(): List<Map<String, Any>>
    fun setAudioTrack(trackId: Int)
    fun getCurrentAudioTrack(): Int

    fun setAudioDelay(seconds: Double)                // mpv-only; no-op elsewhere
    fun setVolumeBoost(percent: Int)                  // exo: maps to player volume
    fun setDialogueBoost(enabled: Boolean)            // mpv-only; no-op elsewhere
    fun setMonoDownmix(enabled: Boolean)              // mpv-only; no-op elsewhere

    // MARK: - State snapshots (safe to read off-main; engines cache them)
    val isPausedState: Boolean
    val currentPosition: Double
    val duration: Double
    val isTv: Boolean
}
