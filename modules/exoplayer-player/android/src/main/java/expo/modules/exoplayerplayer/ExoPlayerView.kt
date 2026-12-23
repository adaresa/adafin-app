@file:OptIn(androidx.media3.common.util.UnstableApi::class)

package expo.modules.exoplayerplayer

import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.SurfaceView
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.text.CueGroup
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.decoder.ffmpeg.FfmpegLibrary
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import androidx.media3.datasource.DefaultDataSource
import java.io.IOException
import kotlin.math.roundToInt
import androidx.media3.ui.PlayerView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/** The JS `source` prop, as MpvPlayerView's; mpv's cache settings are not read here (see buildLoadControl). */
data class VideoLoadConfig(
    val url: String,
    val headers: Map<String, String>? = null,
    val externalSubtitles: List<String>? = null,
    val startPosition: Double? = null,
    val autoplay: Boolean = true,
    val initialSubtitleId: Int? = null,
    val initialAudioId: Int? = null,
    val loop: Boolean = false,
)

/**
 * A Media3 ExoPlayer behind MpvPlayerView's JS contract (events, ref methods, 1-based track ids),
 * so the React layer can swap the two. PiP methods are no-ops: TV has no PiP.
 */
class ExoPlayerView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
    // React Native ignores a child's requestLayout(), so the size updateVideoSurfaceLayout() sets
    // would never apply and wide films would be stretched. A getter: requestLayout() already runs
    // in the superclass constructor, before this class's fields exist.
    override val shouldUseAndroidLayout: Boolean get() = true

    companion object {
        private const val TAG = "ExoPlayerView"
        private const val PROGRESS_INTERVAL_MS = 1000L

        // Hands the DTS formats FFmpeg decodes to FFmpeg (see ensurePlayer). Passthrough never asks it.
        private val dtsExcludingMediaCodecSelector =
            MediaCodecSelector { mimeType, requiresSecureDecoder, requiresTunnelingDecoder ->
                dtsAwareDecoderInfos(mimeType, FfmpegLibrary::supportsFormat) { mime ->
                    MediaCodecSelector.DEFAULT.getDecoderInfos(
                        mime,
                        requiresSecureDecoder,
                        requiresTunnelingDecoder,
                    )
                }
            }

        // Without the FFmpeg audio renderer in the binary a DTS track steered off MediaCodec has no
        // renderer at all. Same class lookup DefaultRenderersFactory uses.
        private val hasFfmpegAudioRenderer: Boolean by lazy {
            runCatching {
                Class.forName("androidx.media3.decoder.ffmpeg.FfmpegAudioRenderer")
            }.isSuccess
        }

        // LoadControl: a bound byte pool, well under the 256 MB heap it shares with React Native.
        // A ~100 Mbps Dolby Vision remux OOM'd it when the pool was about bitrate x 20s.
        // TWIN: mpv-player's nativeplayer/engine/ExoPlayerFactory.kt holds the same values for the
        // chrome's engine. Keep them in lockstep; the bug once survived in one copy.
        private const val MIN_BUFFER_MS = 5_000
        private const val MAX_BUFFER_MS = 30_000
        private const val BUFFER_FOR_PLAYBACK_MS = 2_500
        private const val BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS = 5_000
        // The byte target does not cap the back buffer, so each retained second costs bitrate/8 of
        // heap; 3s keeps a 150 Mbps file near 56 MB, and longer seeks back fetch again.
        private const val BACK_BUFFER_MS = 3_000
        // Stops loading in the (min, max) band once reached; the forced load below min ignores it.
        private const val TARGET_BUFFER_BYTES = 100663296
    }

    // Names must match the module's Events().
    val onLoad by EventDispatcher()
    val onPlaybackStateChange by EventDispatcher()
    val onProgress by EventDispatcher()
    val onError by EventDispatcher()
    val onTracksReady by EventDispatcher()
    val onPictureInPictureChange by EventDispatcher()

    private val mainHandler = Handler(Looper.getMainLooper())

    private var player: ExoPlayer? = null

    /** Kept across player re-creation; see setMute. */
    private var isMuted = false
    private val playerView: PlayerView
    internal val subtitleStyle: ExoSubtitleStyle

    private var currentUrl: String? = null
    // The item an audio renderer failure was already retried for.
    private var audioRecoveryAttemptedForUrl: String? = null
    private var currentLoop: Boolean = false
    private var pendingConfig: VideoLoadConfig? = null
    private var tracksReadyFired: Boolean = false

    // The resume position given to setMediaSource. seekTo drops JS's repeat of it once tracks are
    // ready: ExoPlayer rebuffers on every seek, a no-op one too, and the start would stutter.
    private var loadStartPositionMs: Long = 0L

    // Media3 does not expose a playing item's subtitle configurations, so addSubtitleFile keeps
    // the earlier side-loaded ones from this list when it rebuilds the item.
    private var sideLoadedSubs: List<MediaItem.SubtitleConfiguration> = emptyList()

    // The loaded stream's media source factory, for addSubtitleFile: the player's default one
    // would reload the stream with neither its headers nor the http to https redirect.
    private var mediaSourceFactory: DefaultMediaSourceFactory? = null

    private val trackLists = ExoTrackLists()
    private var currentSubtitleId: Int = 0
    private var currentAudioId: Int = 0

    private var isZoomedToFill: Boolean = false
    private var currentVideoAspectRatio: Float? = null

    private var videoDecoderName: String? = null
    private var cumulativeDroppedFrames: Int = 0

    private val analyticsListener = object : AnalyticsListener {
        override fun onVideoDecoderInitialized(
            eventTime: AnalyticsListener.EventTime,
            decoderName: String,
            initializedTimestampMs: Long,
        ) {
            videoDecoderName = decoderName
        }

        override fun onDroppedVideoFrames(
            eventTime: AnalyticsListener.EventTime,
            droppedFrames: Int,
            elapsedMs: Long,
        ) {
            // A running total, like mpv's.
            cumulativeDroppedFrames += droppedFrames
        }

        override fun onLoadError(
            eventTime: AnalyticsListener.EventTime,
            loadEventInfo: LoadEventInfo,
            mediaLoadData: MediaLoadData,
            error: IOException,
            wasCanceled: Boolean,
        ) {
            // Each failed attempt, before the retry policy. A read timeout is a dead idle connection
            // (a pause with a full buffer, a Wi-Fi roam); anything else points at the server or network.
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
            subtitleStyle.onCues(cueGroup.cues)
        }

        override fun onVideoSizeChanged(videoSize: VideoSize) {
            if (videoSize.width <= 0 || videoSize.height <= 0) return

            currentVideoAspectRatio =
                videoSize.width * videoSize.pixelWidthHeightRatio / videoSize.height
            playerView.post { updateVideoSurfaceLayout() }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            when (playbackState) {
                Player.STATE_BUFFERING -> {
                    // buffered near 0 means the source stopped delivering (throughput, a dead idle
                    // connection, speed above 1x); a healthy value points at decoder or track churn.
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
                    onPlaybackStateChange(mapOf("isLoading" to true))
                }
                Player.STATE_READY -> {
                    onPlaybackStateChange(mapOf(
                        "isLoading" to false,
                        "isReadyToSeek" to true
                    ))
                    if (!tracksReadyFired) {
                        tracksReadyFired = true
                        trackLists.rebuild(player?.currentTracks)
                        onTracksReady(emptyMap<String, Any>())
                    }
                }
                Player.STATE_ENDED -> {
                    onPlaybackStateChange(mapOf(
                        "isPlaying" to false,
                        "isPaused" to true
                    ))
                }
                Player.STATE_IDLE -> {
                    // no-op
                }
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            // isPlaying is false while buffering; isPaused follows playWhenReady (mpv's `pause`),
            // or every rebuffer would report a pause.
            onPlaybackStateChange(mapOf(
                "isPlaying" to isPlaying,
                "isPaused" to (player?.playWhenReady == false)
            ))
        }

        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            // Fires on pause and resume while buffering too, where onIsPlayingChanged does not.
            onPlaybackStateChange(mapOf("isPaused" to !playWhenReady))
        }

        override fun onPlayerErrorChanged(error: PlaybackException?) {
            // Null is an error cleared by a new prepare(), while playback recovers.
            if (error == null) return
            if (recoverFromAudioRendererError(error)) return
            val message = describePlaybackError(error)
            Log.e(TAG, "Player error: $message", error)
            onError(mapOf("error" to message))
        }

        override fun onTracksChanged(tracks: Tracks) {
            trackLists.rebuild(tracks)
            // ExoPlayer has no live "sid" to read, and addSubtitleFile(select=true) selects without
            // setSubtitleTrack. Before applyInitialTrackSelections, so an explicit initial pick wins.
            currentSubtitleId = trackLists.selectedSubtitleId(tracks)
            applyInitialTrackSelections()
            // A track change can bring a new codec; drop the old decoder name until the next init.
            videoDecoderName = null
        }
    }

    private val progressRunnable = object : Runnable {
        override fun run() {
            val p = player ?: return
            val positionMs = p.currentPosition
            val durationMs = p.duration
            val bufferedMs = p.bufferedPosition

            val positionSec = positionMs / 1000.0
            val durationSec = if (durationMs > 0) durationMs / 1000.0 else 0.0
            val cacheSec = if (bufferedMs > positionMs) (bufferedMs - positionMs) / 1000.0 else 0.0

            onProgress(mapOf(
                "position" to positionSec,
                "duration" to durationSec,
                "progress" to if (durationSec > 0) positionSec / durationSec else 0.0,
                "cacheSeconds" to cacheSec
            ))

            mainHandler.postDelayed(this, PROGRESS_INTERVAL_MS)
        }
    }

    init {
        setBackgroundColor(Color.BLACK)

        // SurfaceView, not TextureView: the codec's scaler applies the crop (no decoder padding bar)
        // and HDR/DV stays possible. The surface gets explicit pixel sizes, never MATCH_PARENT, so
        // neither Yoga nor the compositor can override its aspect (updateVideoSurfaceLayout).
        playerView = LayoutInflater.from(context).inflate(
            R.layout.exoplayer_player_view,
            this,
            false,
        ) as PlayerView
        playerView.layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        // Zoom-to-fill sizes the surface past the parent; let the overflow render.
        (playerView as? ViewGroup)?.clipChildren = false
        (playerView.videoSurfaceView?.parent as? ViewGroup)?.clipChildren = false
        subtitleStyle = ExoSubtitleStyle(context, playerView.subtitleView)
        addView(playerView)
        // Posted: a size set while the view is being laid out is lost, because Android clears the
        // layout request when that pass ends.
        playerView.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            playerView.post { updateVideoSurfaceLayout() }
        }
    }

    /**
     * Prepares the item again, once, after an audio renderer failed. A bitstream track (AC3, E-AC3)
     * stays on the passthrough renderer after the HDMI sink stops taking it (TV off, input switched,
     * a Bluetooth headset), and fails; preparing again maps it onto the software decoder. Once per
     * item, so a track nothing decodes still ends in its error. Inferred, not reproduced on a device.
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

    /** Message, error code name and cause class: the message alone reads the same for a lost sink and a missing decoder. */
    private fun describePlaybackError(error: PlaybackException): String {
        val message = error.message ?: "Unknown playback error"
        val cause = error.cause?.javaClass?.simpleName
        return listOfNotNull(message, error.errorCodeName, cause).joinToString(" | ")
    }

    // MARK: - Video Loading

    fun loadVideo(config: VideoLoadConfig) {
        if (currentUrl == config.url && currentLoop == config.loop) return
        // Unlike the chrome's ExoPlayerEngine, one player per view: episodes get a fresh mount, and
        // onTracksReady is once per view by contract (the subtitle resolver relies on it).
        currentUrl = config.url
        currentLoop = config.loop
        pendingConfig = config
        ensurePlayer()
        loadInternal(config)
    }

    private fun ensurePlayer() {
        if (player != null) return

        val loadControl = buildLoadControl()

        // Passthrough keeps Atmos; FFmpeg decodes to PCM and drops it. So on bitstream-capable
        // output the extensions go after the platform renderers (ON), and on PCM-only output before
        // them (PREFER). Formats only FFmpeg supports reach it either way.
        val audioCaps =
            androidx.media3.exoplayer.audio.AudioCapabilities.getCapabilities(context)
        val bitstreamCapable =
            audioCaps.supportsEncoding(C.ENCODING_E_AC3_JOC) ||
                audioCaps.supportsEncoding(C.ENCODING_AC3) ||
                audioCaps.supportsEncoding(C.ENCODING_E_AC3)
        Log.i(
            TAG,
            "Audio output bitstream-capable=$bitstreamCapable " +
                "(JOC=${audioCaps.supportsEncoding(C.ENCODING_E_AC3_JOC)}, " +
                "EAC3=${audioCaps.supportsEncoding(C.ENCODING_E_AC3)}, " +
                "AC3=${audioCaps.supportsEncoding(C.ENCODING_AC3)}, " +
                "DTS=${audioCaps.supportsEncoding(C.ENCODING_DTS)}, " +
                "DTSHD=${audioCaps.supportsEncoding(C.ENCODING_DTS_HD)})"
        )
        val renderersFactory = androidx.media3.exoplayer.DefaultRenderersFactory(context)
            .setExtensionRendererMode(
                if (bitstreamCapable) {
                    androidx.media3.exoplayer.DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                } else {
                    androidx.media3.exoplayer.DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
                }
            )
            .setEnableDecoderFallback(true)
            // Vendor DTS decoders (Amlogic's among them) output silence on DTS-HD without an error,
            // so with MediaCodec first on bitstream output DTS goes to FFmpeg. Passthrough is unaffected.
            .setMediaCodecSelector(
                if (bitstreamCapable && hasFfmpegAudioRenderer) {
                    dtsExcludingMediaCodecSelector
                } else {
                    MediaCodecSelector.DEFAULT
                }
            )

        val exo = ExoPlayer.Builder(context, renderersFactory)
            .setLoadControl(loadControl)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                    .build(),
                /* handleAudioFocus = */ true
            )
            .build()

        exo.addListener(playerListener)
        exo.addAnalyticsListener(analyticsListener)
        exo.repeatMode = Player.REPEAT_MODE_OFF
        exo.videoScalingMode = C.VIDEO_SCALING_MODE_SCALE_TO_FIT
        // A new ExoPlayer starts at full volume.
        exo.volume = if (isMuted) 0f else 1f
        player = exo
        playerView.player = exo

        subtitleStyle.apply()
    }

    private fun buildLoadControl(): DefaultLoadControl {
        // mpv's cache settings are not read: the settings UI hides them for ExoPlayer.
        // Prioritizing time is the fix that matters: with media3's default a reached byte target
        // vetoes loading even below minBufferMs, and fast streams sat at ~0s buffered.
        return DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                /* minBufferMs = */ MIN_BUFFER_MS,
                /* maxBufferMs = */ MAX_BUFFER_MS,
                /* bufferForPlaybackMs = */ BUFFER_FOR_PLAYBACK_MS,
                /* bufferForPlaybackAfterRebufferMs = */ BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS,
            )
            .setTargetBufferBytes(TARGET_BUFFER_BYTES)
            .setPrioritizeTimeOverSizeThresholds(true)
            .setBackBuffer(BACK_BUFFER_MS, /* retainBackBufferFromKeyframe = */ true)
            .build()
    }

    private fun loadInternal(config: VideoLoadConfig) {
        val p = player ?: return
        p.repeatMode = if (config.loop) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF

        // The headers go only to the stream's host and port; an http to https redirect is followed.
        val httpFactory = UpgradeRedirectDataSource.Factory(config.headers ?: emptyMap(), config.url)
        val dataSourceFactory = DefaultDataSource.Factory(context, httpFactory)

        val mediaItem = buildMediaItem(config)

        val sourceFactory = DefaultMediaSourceFactory(dataSourceFactory)
        mediaSourceFactory = sourceFactory
        val mediaSource = sourceFactory.createMediaSource(mediaItem)

        // Prepared from the resume position: prepare() then seekTo() replays the first seconds.
        val startMs = config.startPosition?.let { sp ->
            if (sp > 0) (sp * 1000).toLong() else C.TIME_UNSET
        } ?: C.TIME_UNSET

        loadStartPositionMs = if (startMs != C.TIME_UNSET) startMs else 0L

        p.setMediaSource(mediaSource, startMs)
        p.prepare()

        if (config.autoplay) {
            p.play()
        }

        onLoad(mapOf("url" to config.url))
        startProgressLoop()
    }

    private fun buildMediaItem(config: VideoLoadConfig): MediaItem {
        val builder = MediaItem.Builder().setUri(config.url)

        // The URL goes into the id so it reaches Format.id: JS matches external subtitles by it.
        val subs = config.externalSubtitles
        if (!subs.isNullOrEmpty()) {
            val subtitleConfigs = subs.mapNotNull { subUrl ->
                val mime = mimeTypeForSubtitleUrl(subUrl) ?: return@mapNotNull null
                MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                    .setMimeType(mime)
                    .setId(SIDELOAD_ID_PREFIX + subUrl)
                    .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                    .build()
            }
            if (subtitleConfigs.isNotEmpty()) {
                sideLoadedSubs = subtitleConfigs
                builder.setSubtitleConfigurations(subtitleConfigs)
            } else {
                sideLoadedSubs = emptyList()
            }
        } else {
            sideLoadedSubs = emptyList()
        }

        return builder.build()
    }

    private fun mimeTypeForSubtitleUrl(url: String): String? {
        val lower = url.substringBeforeLast('?').lowercase()
        return when {
            lower.endsWith(".vtt") || lower.endsWith(".webvtt") -> "text/vtt"
            lower.endsWith(".srt") -> "application/x-subrip"
            lower.endsWith(".ssa") || lower.endsWith(".ass") -> "text/x-ssa"
            lower.endsWith(".ttml") || lower.endsWith(".xml") -> "application/ttml+xml"
            else -> null
        }
    }

    // MARK: - Playback Controls

    fun play() {
        player?.play()
    }

    fun pause() {
        player?.pause()
    }

    fun destroy() {
        stopProgressLoop()
        player?.release()
        player = null
        playerView.player = null
        tracksReadyFired = false
        currentUrl = null
        currentLoop = false
        loadStartPositionMs = 0L
        sideLoadedSubs = emptyList()
        trackLists.clear()
        currentSubtitleId = 0
        currentAudioId = 0
        videoDecoderName = null
        cumulativeDroppedFrames = 0
    }

    fun seekTo(positionSec: Double) {
        val targetMs = (positionSec * 1000).toLong()
        // Only the first seek after a load is dropped, so a real seek near the start still works.
        if (loadStartPositionMs > 0 && Math.abs(targetMs - loadStartPositionMs) < 1000L) {
            loadStartPositionMs = 0L
            return
        }
        loadStartPositionMs = 0L
        player?.seekTo(targetMs)
    }

    fun seekBy(offsetSec: Double) {
        val p = player ?: return
        val target = (p.currentPosition + offsetSec * 1000).coerceAtLeast(0.0)
        p.seekTo(target.toLong())
    }

    fun setSpeed(speed: Double) {
        player?.playbackParameters = PlaybackParameters(speed.toFloat())
    }

    /** Mutes the player, not the device. Kept for the next player, which JS still believes muted. */
    fun setMute(muted: Boolean) {
        isMuted = muted
        player?.volume = if (muted) 0f else 1f
    }

    fun getSpeed(): Float {
        return player?.playbackParameters?.speed ?: 1f
    }

    fun isPaused(): Boolean {
        // The intent, as mpv's `pause`: isPlaying is false during every rebuffer.
        return player?.playWhenReady == false
    }

    fun getCurrentPosition(): Double {
        return (player?.currentPosition ?: 0L) / 1000.0
    }

    fun getDuration(): Double {
        val d = player?.duration ?: 0L
        return if (d > 0) d / 1000.0 else 0.0
    }

    private fun applyInitialTrackSelections() {
        val p = player ?: return
        val cfg = pendingConfig ?: return

        if (cfg.initialAudioId != null && cfg.initialAudioId > 0) {
            setAudioTrack(cfg.initialAudioId)
        }
        // No initialSubtitleId means JS picks by URL at onTracksReady; disabling text here would
        // kill Media3's auto-pick of the default sidecar before that, leaving subtitles off.
        if (cfg.initialSubtitleId != null) {
            if (cfg.initialSubtitleId <= 0) {
                disableSubtitles()
            } else {
                setSubtitleTrack(cfg.initialSubtitleId)
            }
        }

        // Only apply once per source load.
        pendingConfig = null
    }

    // MARK: - Subtitle Controls

    fun getSubtitleTracks(): List<Map<String, Any>> = trackLists.subtitleTrackMaps()

    fun setSubtitleTrack(trackId: Int) {
        val p = player ?: return
        val entry = trackLists.subtitles.firstOrNull { it.id == trackId } ?: return
        // The index is from the last tracks change; an item rebuild can shrink the groups first.
        val matchedGroup = p.currentTracks.groups.getOrNull(entry.trackGroupIndex)?.mediaTrackGroup ?: return

        val params = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
            .setOverrideForType(TrackSelectionOverride(matchedGroup, entry.trackIndex))
            .build()
        p.trackSelectionParameters = params
        currentSubtitleId = trackId
    }

    fun disableSubtitles() {
        val p = player ?: return
        val params = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
            .build()
        p.trackSelectionParameters = params
        currentSubtitleId = 0
    }

    fun getCurrentSubtitleTrack(): Int = currentSubtitleId

    fun addSubtitleFile(url: String, select: Boolean) {
        val p = player ?: return
        val sourceFactory = mediaSourceFactory ?: return
        val mime = mimeTypeForSubtitleUrl(url) ?: return
        val currentMediaItem = p.currentMediaItem ?: return
        val newSubConfig = MediaItem.SubtitleConfiguration.Builder(Uri.parse(url))
            .setMimeType(mime)
            .setId(SIDELOAD_ID_PREFIX + url)
            .setSelectionFlags(if (select) C.SELECTION_FLAG_DEFAULT else 0)
            .build()

        val combined = sideLoadedSubs + newSubConfig
        sideLoadedSubs = combined

        val rebuilt = currentMediaItem.buildUpon()
            .setSubtitleConfigurations(combined)
            .build()

        val wasPlaying = p.isPlaying
        val pos = p.currentPosition
        p.setMediaSource(sourceFactory.createMediaSource(rebuilt), pos)
        p.prepare()
        if (wasPlaying) p.play()

        // A text override from before the rebuild survives it and would win over the new sub's
        // default flag, so clear it.
        if (select) {
            val params = p.trackSelectionParameters.buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                .build()
            p.trackSelectionParameters = params
        }
    }

    // MARK: - Audio Track Controls

    fun getAudioTracks(): List<Map<String, Any>> = trackLists.audioTrackMaps()

    fun setAudioTrack(trackId: Int) {
        val p = player ?: return
        val entry = trackLists.audios.firstOrNull { it.id == trackId } ?: return
        // The index is from the last tracks change; an item rebuild can shrink the groups first.
        val matchedGroup = p.currentTracks.groups.getOrNull(entry.trackGroupIndex)?.mediaTrackGroup ?: return

        val params = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
            .setOverrideForType(TrackSelectionOverride(matchedGroup, entry.trackIndex))
            .build()
        p.trackSelectionParameters = params
        currentAudioId = trackId
    }

    fun getCurrentAudioTrack(): Int = currentAudioId

    // MARK: - Video Scaling

    private fun updateVideoSurfaceLayout() {
        val aspectRatio = currentVideoAspectRatio ?: return
        val surface = playerView.videoSurfaceView as? SurfaceView ?: return
        val viewWidth = playerView.width
        val viewHeight = playerView.height
        if (viewWidth <= 0 || viewHeight <= 0 || !aspectRatio.isFinite()) return

        val viewAspectRatio = viewWidth.toFloat() / viewHeight

        // CENTER gravity leaves the letterbox bands showing this view's black background.
        // Rounded: 1920 / 2.4f is 799.99994, and a 799 px surface resamples all 800 lines.
        val surfaceWidth: Int
        val surfaceHeight: Int

        if (isZoomedToFill) {
            // Fill the constraining dimension, crop the overflow.
            if (aspectRatio > viewAspectRatio) {
                surfaceHeight = viewHeight
                surfaceWidth = (viewHeight * aspectRatio).roundToInt()
            } else {
                surfaceWidth = viewWidth
                surfaceHeight = (viewWidth / aspectRatio).roundToInt()
            }
        } else {
            // Fit the constraining dimension, letterbox the rest.
            if (aspectRatio > viewAspectRatio) {
                surfaceWidth = viewWidth
                surfaceHeight = (viewWidth / aspectRatio).roundToInt()
            } else {
                surfaceHeight = viewHeight
                surfaceWidth = (viewHeight * aspectRatio).roundToInt()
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

    fun setZoomedToFill(zoomed: Boolean) {
        isZoomedToFill = zoomed
        updateVideoSurfaceLayout()
    }

    fun isZoomedToFill(): Boolean = isZoomedToFill

    fun getTechnicalInfo(): Map<String, Any> {
        val p = player ?: return emptyMap()
        return exoTechnicalInfo(p, videoDecoderName, cumulativeDroppedFrames)
    }

    // MARK: - Progress Loop

    private fun startProgressLoop() {
        stopProgressLoop()
        mainHandler.postDelayed(progressRunnable, PROGRESS_INTERVAL_MS)
    }

    private fun stopProgressLoop() {
        mainHandler.removeCallbacks(progressRunnable)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        destroy()
    }
}
