@file:OptIn(androidx.media3.common.util.UnstableApi::class)

package expo.modules.mpvplayer.nativeplayer.engine

import android.util.Log
import androidx.media3.common.C
import androidx.media3.common.ColorInfo
import androidx.media3.common.Format
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.DecoderReuseEvaluation
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import expo.modules.mpvplayer.redactStreamUrls
import java.io.IOException

/** The ExoPlayer engine's technical info. Written on main; [latest] is read off-main. */
internal class ExoTechnicalInfo {
    @Volatile var latest: Map<String, Any> = emptyMap()
        private set

    private var videoDecoderName: String? = null
    private var cumulativeDroppedFrames: Int = 0
    private var lastVideoDecoderKey: String? = null

    fun onVideoDecoderInitialized(decoderName: String) {
        videoDecoderName = decoderName
    }

    /** A running total, like mpv's. */
    fun onDroppedFrames(droppedFrames: Int) {
        cumulativeDroppedFrames += droppedFrames
    }

    /**
     * Forgets the decoder name when the video codec changes. Not on every tracks change: a text
     * override keeps the decoder, and its name would not come again until the next init.
     */
    fun onTracksChanged(tracks: Tracks) {
        val videoKey = decoderKey(pickFormat(tracks, C.TRACK_TYPE_VIDEO))
        if (videoKey != lastVideoDecoderKey) {
            lastVideoDecoderKey = videoKey
            videoDecoderName = null
        }
    }

    fun refresh(p: ExoPlayer) {
        val tracks = p.currentTracks
        val videoFormat = pickFormat(tracks, C.TRACK_TYPE_VIDEO)
        val audioFormat = pickFormat(tracks, C.TRACK_TYPE_AUDIO)

        val info = LinkedHashMap<String, Any>()
        info["cacheSeconds"] = p.bufferedAheadSec()

        if (cumulativeDroppedFrames > 0) {
            info["droppedFrames"] = cumulativeDroppedFrames
        }

        // In place of mpv's voDriver and hwdec: FFmpeg decoders are software, the rest MediaCodec.
        videoDecoderName?.let { name ->
            info["decoderName"] = name
            info["decoderType"] = if (name.lowercase().startsWith("ffmpeg")) {
                "software"
            } else {
                "hardware"
            }
        }

        videoFormat?.let { f ->
            if (f.width != Format.NO_VALUE) info["videoWidth"] = f.width
            if (f.height != Format.NO_VALUE) info["videoHeight"] = f.height
            f.sampleMimeType?.let { info["videoCodec"] = it }
            if (f.frameRate > 0f) {
                info["fps"] = f.frameRate.toDouble()
            }
            val vBitrate = if (f.averageBitrate != Format.NO_VALUE) {
                f.averageBitrate
            } else {
                f.peakBitrate
            }
            if (vBitrate != Format.NO_VALUE && vBitrate > 0) {
                info["videoBitrate"] = vBitrate.toDouble()
            }
            f.codecs?.let { info["videoCodecs"] = it }

            f.colorInfo?.let { ci ->
                deriveHdrFormat(ci)?.let { info["hdrFormat"] = it }
                colorSpaceName(ci.colorSpace)?.let { info["colorSpace"] = it }
                colorRangeName(ci.colorRange)?.let { info["colorRange"] = it }
                colorTransferName(ci.colorTransfer)?.let { info["colorTransfer"] = it }
            }
            // SDR usually declares no colour info; say so, but not in hdrFormat (shown as a label).
            if (f.colorInfo == null) {
                info["colorTransfer"] = "SDR"
            }
        }

        audioFormat?.let { f ->
            f.sampleMimeType?.let { info["audioCodec"] = it }
            val aBitrate = if (f.averageBitrate != Format.NO_VALUE) {
                f.averageBitrate
            } else {
                f.peakBitrate
            }
            if (aBitrate != Format.NO_VALUE && aBitrate > 0) {
                info["audioBitrate"] = aBitrate.toDouble()
            }
            if (f.channelCount > 0) info["audioChannels"] = f.channelCount
            if (f.sampleRate > 0) info["audioSampleRate"] = f.sampleRate
        }

        latest = info
    }
}

/** Seconds buffered past the playhead. */
internal fun ExoPlayer.bufferedAheadSec(): Double =
    if (bufferedPosition > currentPosition) {
        (bufferedPosition - currentPosition) / 1000.0
    } else 0.0

/** Decoder and dropped frames for [info]; the input format and each failed load to the log. */
internal class ExoAnalyticsListener(private val info: ExoTechnicalInfo) : AnalyticsListener {
    override fun onVideoDecoderInitialized(
        eventTime: AnalyticsListener.EventTime,
        decoderName: String,
        initializedTimestampMs: Long,
    ) {
        info.onVideoDecoderInitialized(decoderName)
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
        info.onDroppedFrames(droppedFrames)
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

    private companion object {
        const val TAG = "ExoPlayerEngine"
    }
}

/** The selected track of [type], else the first supported one. */
private fun pickFormat(tracks: Tracks, type: Int): Format? {
    val group = tracks.groups.firstOrNull { it.type == type } ?: return null
    for (i in 0 until group.length) {
        if (group.isTrackSelected(i)) return group.getTrackFormat(i)
    }
    for (i in 0 until group.length) {
        if (group.isTrackSupported(i)) return group.getTrackFormat(i)
    }
    return null
}

/** What a decoder is initialized for: mime and codecs. */
private fun decoderKey(format: Format?): String? =
    format?.let { "${it.sampleMimeType}/${it.codecs}" }

/** HDR10+ reports as HDR10: Format cannot tell them apart. */
private fun deriveHdrFormat(ci: ColorInfo): String? {
    return when (ci.colorTransfer) {
        C.COLOR_TRANSFER_HLG -> "HLG"
        C.COLOR_TRANSFER_ST2084 -> "HDR10"
        else -> null
    }
}

private fun colorSpaceName(value: Int): String? = when (value) {
    Format.NO_VALUE -> null
    C.COLOR_SPACE_BT709 -> "BT.709"
    C.COLOR_SPACE_BT601 -> "BT.601"
    C.COLOR_SPACE_BT2020 -> "BT.2020"
    else -> "Unknown"
}

private fun colorRangeName(value: Int): String? = when (value) {
    Format.NO_VALUE -> null
    C.COLOR_RANGE_LIMITED -> "Limited"
    C.COLOR_RANGE_FULL -> "Full"
    else -> "Unknown"
}

private fun colorTransferName(value: Int): String? = when (value) {
    Format.NO_VALUE -> null
    C.COLOR_TRANSFER_SDR -> "SDR"
    C.COLOR_TRANSFER_ST2084 -> "ST2084 (PQ)"
    C.COLOR_TRANSFER_HLG -> "HLG"
    C.COLOR_TRANSFER_GAMMA_2_2 -> "Gamma 2.2"
    else -> "Unknown"
}
