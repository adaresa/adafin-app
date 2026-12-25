package expo.modules.mpvplayer.nativeplayer.engine

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.Tracks

/** Stamped into a side-loaded subtitle's Format.id: the JS resolver matches its URL (mpv's external-filename). */
internal const val SIDELOAD_ID_PREFIX = "sideload:"

/** A sidecar parsed by the app and drawn through the engine's caption layer, outside the media source. */
internal data class SidecarTrack(
    val url: String,
    val cueTrack: SidecarCueTrack,
)

internal data class TrackEntry(
    val id: Int,          // 1-based JS-facing ID
    val trackGroupIndex: Int,
    val trackIndex: Int,
    val format: Format,
    val sidecar: SidecarTrack? = null,
)

/** The engine's track lists, 1-based per kind like mpv's ids, and their bridge-map form. */
internal class ExoTrackLists(
    val subtitles: List<TrackEntry>,
    val audios: List<TrackEntry>,
    val subtitleMaps: List<Map<String, Any>>,
    val audioMaps: List<Map<String, Any>>,
)

internal fun buildTrackLists(tracks: Tracks, sidecars: List<SidecarTrack>): ExoTrackLists {
    val subtitles = mutableListOf<TrackEntry>()
    val audios = mutableListOf<TrackEntry>()

    tracks.groups.forEachIndexed { groupIndex, group ->
        for (trackIdx in 0 until group.length) {
            if (!group.isTrackSupported(trackIdx)) continue
            val format = group.getTrackFormat(trackIdx)
            val entry = TrackEntry(
                id = 0, // assigned per-list below
                trackGroupIndex = groupIndex,
                trackIndex = trackIdx,
                format = format,
            )
            when (group.type) {
                C.TRACK_TYPE_TEXT -> subtitles.add(entry)
                C.TRACK_TYPE_AUDIO -> audios.add(entry)
                else -> { /* video / metadata ignored */ }
            }
        }
    }

    for (sidecar in sidecars) {
        subtitles.add(
            TrackEntry(
                id = 0, // assigned per-list below
                trackGroupIndex = -1,
                trackIndex = -1,
                format = Format.Builder().build(),
                sidecar = sidecar,
            ),
        )
    }

    subtitles.forEachIndexed { i, e -> subtitles[i] = e.copy(id = i + 1) }
    audios.forEachIndexed { i, e -> audios[i] = e.copy(id = i + 1) }

    val subtitleMaps = subtitles.map { entry ->
        val sidecar = entry.sidecar
        if (sidecar != null) {
            mapOf(
                "id" to entry.id,
                "title" to "",
                "lang" to "",
                "external" to true,
                "externalFilename" to sidecar.url,
            )
        } else {
            val map = mutableMapOf<String, Any>(
                "id" to entry.id,
                "title" to (entry.format.label ?: ""),
                "lang" to (entry.format.language ?: ""),
                // Media3 turns text and image tracks into cues and moves the file's own MIME type to codecs.
                "codec" to (entry.format.codecs ?: entry.format.sampleMimeType ?: ""),
            )
            val formatId = stripMergingSourcePrefix(entry.format.id)
            if (formatId?.startsWith(SIDELOAD_ID_PREFIX) == true) {
                map["external"] = true
                map["externalFilename"] = formatId.removePrefix(SIDELOAD_ID_PREFIX)
            }
            map
        }
    }
    val audioMaps = audios.map { entry ->
        val channels = if (entry.format.channelCount == Format.NO_VALUE) 0
        else entry.format.channelCount
        mapOf(
            "id" to entry.id,
            "title" to (entry.format.label ?: ""),
            "lang" to (entry.format.language ?: ""),
            "codec" to (entry.format.sampleMimeType ?: ""),
            "channels" to channels,
        )
    }
    return ExoTrackLists(subtitles, audios, subtitleMaps, audioMaps)
}

/** Media3's MergingMediaPeriod prefixes a merged Format.id with its source index. */
private fun stripMergingSourcePrefix(id: String?): String? {
    if (id == null) return null
    val colon = id.indexOf(':')
    return if (colon > 0 && id.substring(0, colon).all { it.isDigit() }) {
        id.substring(colon + 1)
    } else {
        id
    }
}

internal fun mimeTypeForSubtitleUrl(url: String): String? {
    val lower = url.substringBeforeLast('?').lowercase()
    return when {
        lower.endsWith(".vtt") || lower.endsWith(".webvtt") -> "text/vtt"
        lower.endsWith(".srt") -> "application/x-subrip"
        lower.endsWith(".ssa") || lower.endsWith(".ass") -> "text/x-ssa"
        lower.endsWith(".ttml") || lower.endsWith(".xml") -> "application/ttml+xml"
        else -> null
    }
}
