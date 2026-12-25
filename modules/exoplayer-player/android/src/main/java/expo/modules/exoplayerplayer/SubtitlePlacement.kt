package expo.modules.exoplayerplayer

/**
 * Where the subtitles sit, as the share of the height kept free below them. SubtitleView has that one number for
 * three settings: the place of the text (mpv's 0-100, lower while the controls show), the margin and the alignment.
 * They are kept apart, as each is set at its own time: the style is applied again after every subtitle pick.
 */
internal class SubtitlePlacement {
    var position: Int = RESTING_POSITION
    var marginY: Int? = null
    var alignY: String = "bottom"

    val bottomFraction: Float
        get() {
            val resting = when (alignY) {
                "top" -> 0.9f
                "center" -> 0.5f
                // mpv counts it in pixels of a picture 720 high.
                else -> marginY?.let { it / 720f } ?: RESTING_FRACTION
            }
            val raised = if (position < RESTING_POSITION) {
                0.95f - (position.coerceAtLeast(0) / 100f) * (0.95f - RESTING_FRACTION)
            } else {
                0f
            }
            return maxOf(resting, raised).coerceIn(0.02f, 0.95f)
        }

    private companion object {
        const val RESTING_POSITION = 100
        const val RESTING_FRACTION = 0.08f
    }
}
