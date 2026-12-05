package expo.modules.exoplayerplayer

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.Tracks

// Stamped into a side-loaded subtitle's Format.id, the only field that reaches the track list,
// to tell it from embedded tracks and report its URL. Some extractors set their own Format.id.
internal const val SIDELOAD_ID_PREFIX = "sideload:"

internal data class TrackEntry(
    val id: Int,          // 1-based JS-facing ID
    val trackGroupIndex: Int,
    val trackIndex: Int,
    val format: Format,
)

/** ExoPlayerView's subtitle and audio tracks under 1-based ids, as mpv's; rebuilt on every tracks change. */
internal class ExoTrackLists {
    var subtitles: List<TrackEntry> = emptyList()
        private set
    var audios: List<TrackEntry> = emptyList()
        private set

    fun rebuild(tracks: Tracks?) {
        if (tracks == null) return

        val subtitleEntries = mutableListOf<TrackEntry>()
        val audioEntries = mutableListOf<TrackEntry>()

        tracks.groups.forEachIndexed { groupIndex, group ->
            val rendererType = group.type
            for (trackIdx in 0 until group.length) {
                if (!group.isTrackSupported(trackIdx)) continue
                val format = group.getTrackFormat(trackIdx)
                val entry = TrackEntry(
                    id = 0, // assigned per-list below
                    trackGroupIndex = groupIndex,
                    trackIndex = trackIdx,
                    format = format
                )
                when (rendererType) {
                    C.TRACK_TYPE_TEXT -> subtitleEntries.add(entry)
                    C.TRACK_TYPE_AUDIO -> audioEntries.add(entry)
                    else -> { /* video / metadata ignored */ }
                }
            }
        }

        subtitleEntries.forEachIndexed { i, e -> subtitleEntries[i] = e.copy(id = i + 1) }
        audioEntries.forEachIndexed { i, e -> audioEntries[i] = e.copy(id = i + 1) }

        subtitles = subtitleEntries
        audios = audioEntries
    }

    fun clear() {
        subtitles = emptyList()
        audios = emptyList()
    }

    /** The selected text track's id, 0 when none; after [rebuild] for the same [tracks]. */
    fun selectedSubtitleId(tracks: Tracks): Int {
        val groups = tracks.groups
        val selected = subtitles.firstOrNull { entry ->
            groups[entry.trackGroupIndex].isTrackSelected(entry.trackIndex)
        }
        return selected?.id ?: 0
    }

    fun subtitleTrackMaps(): List<Map<String, Any>> {
        return subtitles.map { entry ->
            val map = mutableMapOf<String, Any>(
                "id" to entry.id,
                "title" to (entry.format.label ?: ""),
                "lang" to (entry.format.language ?: "")
            )
            // mpv's external / external-filename fields: without them JS resolves no external sub.
            val formatId = stripMergingSourcePrefix(entry.format.id)
            if (formatId?.startsWith(SIDELOAD_ID_PREFIX) == true) {
                map["external"] = true
                map["externalFilename"] = formatId.removePrefix(SIDELOAD_ID_PREFIX)
            }
            map
        }
    }

    fun audioTrackMaps(): List<Map<String, Any>> {
        return audios.map { entry ->
            val channels = if (entry.format.channelCount == Format.NO_VALUE) 0
                else entry.format.channelCount
            mapOf(
                "id" to entry.id,
                "title" to (entry.format.label ?: ""),
                "lang" to (entry.format.language ?: ""),
                "codec" to (entry.format.sampleMimeType ?: ""),
                "channels" to channels
            )
        }
    }

    /** Drops the source index Media3's MergingMediaPeriod puts before a merged Format.id ("1:sideload:<url>"). */
    private fun stripMergingSourcePrefix(id: String?): String? {
        if (id == null) return null
        val colon = id.indexOf(':')
        return if (colon > 0 && id.substring(0, colon).all { it.isDigit() }) {
            id.substring(colon + 1)
        } else {
            id
        }
    }
}
