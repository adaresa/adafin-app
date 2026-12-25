package expo.modules.mpvplayer

private const val DEFAULT_MPV_TV_DECODER = "mediacodec-copy"

private val MPV_TV_DECODERS = setOf(DEFAULT_MPV_TV_DECODER, "mediacodec", "no")

/**
 * The `hwdec` mpv is started with on a TV. JavaScript can name another one, so that an update over
 * the air can try it on a box we don't have. Any other name starts on the default.
 */
internal fun resolveMpvTvDecoder(requested: String?): String =
    requested?.takeIf { it in MPV_TV_DECODERS } ?: DEFAULT_MPV_TV_DECODER
