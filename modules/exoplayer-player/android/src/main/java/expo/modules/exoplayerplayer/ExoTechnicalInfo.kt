package expo.modules.exoplayerplayer

import androidx.media3.common.C
import androidx.media3.common.ColorInfo
import androidx.media3.common.Format
import androidx.media3.common.Player
import androidx.media3.common.Tracks

/** ExoPlayerView's getTechnicalInfo: the selected formats, the buffer and the decoder, in mpv's keys. */
internal fun exoTechnicalInfo(
    p: Player,
    videoDecoderName: String?,
    cumulativeDroppedFrames: Int,
): Map<String, Any> {
    val tracks = p.currentTracks

    val videoFormat = pickFormat(tracks, C.TRACK_TYPE_VIDEO)
    val audioFormat = pickFormat(tracks, C.TRACK_TYPE_AUDIO)

    val cacheSec = if (p.bufferedPosition > p.currentPosition) {
        (p.bufferedPosition - p.currentPosition) / 1000.0
    } else 0.0

    val info = LinkedHashMap<String, Any>()
    info["cacheSeconds"] = cacheSec

    if (cumulativeDroppedFrames > 0) {
        info["droppedFrames"] = cumulativeDroppedFrames
    }

    // The FFmpeg extension's decoder names begin with "FFmpeg" (software); the rest are MediaCodec.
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
        // Unknown values are left out, so the overlay skips the row instead of showing -1 or 0.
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

        // The container's codec tag (e.g. "hev1.2.4.L153.B0"): profile, tier and level, for the HEVC level cap.
        f.codecs?.let { info["videoCodecs"] = it }

        // The player's color info, not the file's claim, decides whether the path is HDR.
        f.colorInfo?.let { ci ->
            val hdr = deriveHdrFormat(ci)
            if (hdr != null) info["hdrFormat"] = hdr
            colorSpaceName(ci.colorSpace)?.let { info["colorSpace"] = it }
            colorRangeName(ci.colorRange)?.let { info["colorRange"] = it }
            colorTransferName(ci.colorTransfer)?.let { info["colorTransfer"] = it }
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

    return info
}

/** Null for SDR. HDR10+ rides SEI metadata Format does not expose, so it reports as HDR10. */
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

/** The selected track's format, else the first supported one. */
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
