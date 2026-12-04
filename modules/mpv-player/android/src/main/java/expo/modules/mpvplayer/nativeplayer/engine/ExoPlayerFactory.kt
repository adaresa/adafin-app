package expo.modules.mpvplayer.nativeplayer.engine

import android.content.Context
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.decoder.ffmpeg.FfmpegLibrary
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioCapabilities
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector

/**
 * Builds the chrome's ExoPlayer: LoadControl, renderers and audio attributes.
 *
 * TWIN: `ExoPlayerView.kt` (modules/exoplayer-player) carries the same LoadControl and DTS
 * selector. Change both (see exoplayer-buffering).
 */
internal object ExoPlayerFactory {
    private const val TAG = "ExoPlayerEngine"

    // A bound byte pool: the allocator shares the 256 MB heap with React Native, and a remux
    // OOM'd it (see exoplayer-buffering for the values and why).
    private const val MIN_BUFFER_MS = 5_000
    private const val MAX_BUFFER_MS = 30_000
    private const val BUFFER_FOR_PLAYBACK_MS = 2_500
    private const val BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS = 5_000
    // The byte target does not cap the back buffer, so it stays short.
    private const val BACK_BUFFER_MS = 3_000
    private const val TARGET_BUFFER_BYTES = 100663296

    // Platform DTS decoders out, for the DTS formats FFmpeg decodes (see amlogic-boxes).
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

    // Without the FFmpeg renderer in the binary, a DTS track would have no renderer at all.
    private val hasFfmpegAudioRenderer: Boolean by lazy {
        runCatching {
            Class.forName("androidx.media3.decoder.ffmpeg.FfmpegAudioRenderer")
        }.isSuccess
    }

    fun buildLoadControl(): DefaultLoadControl {
        // The mpv cache settings are not consulted: the settings UI hides them for ExoPlayer.
        // Time over size, or a reached byte target vetoes loading below the floor.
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

    fun build(context: Context): ExoPlayer {
        val loadControl = buildLoadControl()

        // On bitstream-capable output MediaCodec passes E-AC-3/JOC through untouched (the only
        // way to keep Atmos); on PCM-only output PREFER lets FFmpeg take what MediaCodec cannot.
        val audioCaps = AudioCapabilities.getCapabilities(context)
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
                "DTSHD=${audioCaps.supportsEncoding(C.ENCODING_DTS_HD)})",
        )
        val renderersFactory = DefaultRenderersFactory(context)
            .setExtensionRendererMode(
                if (bitstreamCapable) {
                    DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                } else {
                    DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
                }
            )
            .setEnableDecoderFallback(true)
            // Bitstream output puts MediaCodec first, and vendor DTS decoders output silence on
            // DTS-HD frames without an error. DTS passthrough never asks this selector.
            .setMediaCodecSelector(
                if (bitstreamCapable && hasFfmpegAudioRenderer) {
                    dtsExcludingMediaCodecSelector
                } else {
                    MediaCodecSelector.DEFAULT
                }
            )

        return ExoPlayer.Builder(context, renderersFactory)
            .setLoadControl(loadControl)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                    .build(),
                // MediaSessionController owns audio focus; a second owner would double-pause.
                /* handleAudioFocus = */ false,
            )
            .build()
    }
}
