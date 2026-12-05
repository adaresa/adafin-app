package expo.modules.mpvplayer.playback

/**
 * A player's state for the media session and notification, and the commands coming back from them,
 * headphones and audio focus. MpvPlayerView and the native player (PlayerViewModel) implement it.
 */
interface MediaPlaybackTarget {
    val isPlaying: Boolean
    val isBuffering: Boolean
    val positionSeconds: Double
    val durationSeconds: Double
    val playbackSpeed: Double
    val nowPlaying: NowPlayingInfo?

    /** A network stream also keeps the Wi-Fi radio awake; a downloaded file only the CPU. */
    val isNetworkSource: Boolean

    /** The user's skip settings, where the player has them. */
    val seekForwardSeconds: Double get() = 30.0
    val seekBackSeconds: Double get() = 10.0

    /** False for a live stream: no seek, fast forward, rewind or restart is offered. */
    val canSeek: Boolean get() = true

    val canSkipToNext: Boolean get() = false

    /** Previous restarts the item when solo, so it is offered by default. */
    val canSkipToPrevious: Boolean get() = true

    fun play()
    fun pause()

    /** A pause the user did not press: headphones unplugged, audio focus lost. */
    fun pauseForInterruption() = pause()

    /** A play refused the audio focus (a call holds it). */
    fun pauseForRefusedFocus() = pauseForInterruption()

    fun seekTo(seconds: Double)
    fun seekBy(seconds: Double)
    fun skipToNext() {}
    fun skipToPrevious() = seekTo(0.0)
    fun stop() {}

    /** Lower the volume for a transient duck; null restores it. */
    fun duck(percent: Int?) {}

    /** The user swiped the app away from recents. */
    fun onTaskRemoved() = pause()
}

data class NowPlayingInfo(
    val title: String,
    val subtitle: String? = null,
    val album: String? = null,
    val artworkUri: String? = null,
    val artworkHeaders: Map<String, String>? = null,
)
