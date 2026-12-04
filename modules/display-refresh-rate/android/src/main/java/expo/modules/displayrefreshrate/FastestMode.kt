package expo.modules.displayrefreshrate

/** A display mode, as far as choosing one needs. */
internal data class ModeInfo(
    val id: Int,
    val width: Int,
    val height: Int,
    val refreshRate: Float,
)

/** The fastest mode at the current resolution (another would resize the screen), or null when current is it. */
internal fun fastestModeAtSameResolution(current: ModeInfo, supported: List<ModeInfo>): ModeInfo? {
    val fastest = supported
        .filter { it.width == current.width && it.height == current.height }
        .maxByOrNull { it.refreshRate }
        ?: return null
    return if (fastest.refreshRate > current.refreshRate + 0.5f) fastest else null
}
