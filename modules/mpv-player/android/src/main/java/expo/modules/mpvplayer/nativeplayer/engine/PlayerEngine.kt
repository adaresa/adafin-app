package expo.modules.mpvplayer.nativeplayer.engine

/** A load for any engine; `voDriver` and `tvDecoder` are mpv-only. */
data class VideoLoadConfig(
    val url: String,
    val headers: Map<String, String>? = null,
    val externalSubtitles: List<String>? = null,
    val startPosition: Double? = null,
    val autoplay: Boolean = true,
    val initialSubtitleId: Int? = null,
    val initialAudioId: Int? = null,
    val loop: Boolean = false,
    val voDriver: String? = null,
    val tvDecoder: String? = null,
    val cacheEnabled: String? = null,
    val cacheSeconds: Int? = null,
    val demuxerMaxBytes: Int? = null,
    val demuxerMaxBackBytes: Int? = null,
    /** MediaStreams.RealFrameRate, for the display mode: direct-played MKV gives the demuxer none. */
    val contentFrameRate: Double? = null,
)

/**
 * A local engine: all three faces, [TransportEngine], [RenderingEngine] and [QueueEngine]. A remote
 * engine has transport and queue only, a [ChromeEngine], which is what the chrome holds.
 */
interface PlayerEngine : ChromeEngine, RenderingEngine {

    /** Process-level player slot; mapped onto the shared single-player gate. */
    enum class Owner { EMBEDDED_VIEW, NATIVE_SESSION }

    /** [TransportEngine.Delegate] under the name its implementers use. */
    interface Delegate : TransportEngine.Delegate
}
