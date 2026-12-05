package expo.modules.mpvplayer

// The renderer's read-only queries: tracks, chapters and the technical info overlay's values.

internal fun MPVLib.readChapters(): List<Map<String, Any>> {
    val chapters = mutableListOf<Map<String, Any>>()
    val count = getPropertyInt("chapter-list/count") ?: 0
    for (i in 0 until count) {
        val title = getPropertyString("chapter-list/$i/title") ?: ""
        val time = getPropertyDouble("chapter-list/$i/time") ?: 0.0
        chapters.add(mapOf("name" to title, "startSec" to time))
    }
    return chapters
}

internal fun MPVLib.readSubtitleTracks(): List<Map<String, Any>> {
    val tracks = mutableListOf<Map<String, Any>>()
    val trackCount = getPropertyInt("track-list/count") ?: 0
    for (i in 0 until trackCount) {
        val trackType = getPropertyString("track-list/$i/type") ?: continue
        if (trackType != "sub") continue

        val trackId = getPropertyInt("track-list/$i/id") ?: continue
        val track = mutableMapOf<String, Any>("id" to trackId)

        getPropertyString("track-list/$i/title")?.let { track["title"] = it }
        getPropertyString("track-list/$i/lang")?.let { track["lang"] = it }
        getPropertyString("track-list/$i/codec")?.let { track["codec"] = it }

        // Identity for the JS resolver (see track-selection); ff-index is diagnostic only.
        val external = getPropertyBoolean("track-list/$i/external") ?: false
        track["external"] = external
        getPropertyString("track-list/$i/external-filename")?.let {
            track["externalFilename"] = it
        }
        getPropertyInt("track-list/$i/ff-index")?.let { track["ffIndex"] = it }

        val selected = getPropertyBoolean("track-list/$i/selected") ?: false
        track["selected"] = selected

        tracks.add(track)
    }
    return tracks
}

internal fun MPVLib.readAudioTracks(): List<Map<String, Any>> {
    val tracks = mutableListOf<Map<String, Any>>()
    val trackCount = getPropertyInt("track-list/count") ?: 0
    for (i in 0 until trackCount) {
        val trackType = getPropertyString("track-list/$i/type") ?: continue
        if (trackType != "audio") continue

        val trackId = getPropertyInt("track-list/$i/id") ?: continue
        val track = mutableMapOf<String, Any>("id" to trackId)

        getPropertyString("track-list/$i/title")?.let { track["title"] = it }
        getPropertyString("track-list/$i/lang")?.let { track["lang"] = it }
        getPropertyString("track-list/$i/codec")?.let { track["codec"] = it }

        val channels = getPropertyInt("track-list/$i/audio-channels")
        if (channels != null && channels > 0) {
            track["channels"] = channels
        }

        val selected = getPropertyBoolean("track-list/$i/selected") ?: false
        track["selected"] = selected

        tracks.add(track)
    }
    return tracks
}

internal fun MPVLib.subtitleCodec(trackId: Int): String? {
    val trackCount = getPropertyInt("track-list/count") ?: 0
    for (i in 0 until trackCount) {
        if (getPropertyString("track-list/$i/type") != "sub") continue
        if (getPropertyInt("track-list/$i/id") != trackId) continue
        return getPropertyString("track-list/$i/codec")
    }
    return null
}

internal fun MPVLib.hasVideoTrack(): Boolean {
    val trackCount = getPropertyInt("track-list/count") ?: 0
    return (0 until trackCount).any {
        getPropertyString("track-list/$it/type") == "video"
    }
}

internal fun MPVLib.readTechnicalInfo(): Map<String, Any> {
    val info = mutableMapOf<String, Any>()

    getPropertyInt("video-params/w")?.takeIf { it > 0 }?.let { info["videoWidth"] = it }
    getPropertyInt("video-params/h")?.takeIf { it > 0 }?.let { info["videoHeight"] = it }
    getPropertyString("video-format")?.let { info["videoCodec"] = it }
    getPropertyString("audio-codec-name")?.let { info["audioCodec"] = it }
    getPropertyDouble("container-fps")?.takeIf { it > 0 }?.let { info["fps"] = it }
    // Bits per second.
    getPropertyInt("video-bitrate")?.takeIf { it > 0 }?.let { info["videoBitrate"] = it }
    getPropertyInt("audio-bitrate")?.takeIf { it > 0 }?.let { info["audioBitrate"] = it }
    getPropertyDouble("demuxer-cache-duration")?.let { info["cacheSeconds"] = it }

    // The configured limits, read back to confirm they took; bytes to MiB.
    getPropertyInt("demuxer-max-bytes")?.let { bytes ->
        info["demuxerMaxBytes"] = bytes / (1024 * 1024)
    }
    getPropertyInt("demuxer-max-back-bytes")?.let { bytes ->
        info["demuxerMaxBackBytes"] = bytes / (1024 * 1024)
    }
    getPropertyDouble("cache-secs")?.let { secs -> info["cacheSecsLimit"] = secs }

    getPropertyInt("frame-drop-count")?.let { info["droppedFrames"] = it }
    getPropertyString("vo")?.let { info["voDriver"] = it }
    // Empty when decoding in software.
    getPropertyString("hwdec-current")?.let { info["hwdec"] = it }
    // After filtering: drops in the pipeline show against container-fps.
    getPropertyDouble("estimated-vf-fps")?.takeIf { it > 0 }?.let { info["estimatedVfFps"] = it }

    getPropertyString("video-params/gamma")?.let { info["gamma"] = it }
    getPropertyString("video-params/primaries")?.let { info["primaries"] = it }
    getPropertyString("video-params/colormatrix")?.let { info["colormatrix"] = it }
    getPropertyString("video-params/colorlevels")?.let { info["colorlevels"] = it }
    getPropertyString("video-params/pixelformat")?.let { info["pixelformat"] = it }

    return info
}
