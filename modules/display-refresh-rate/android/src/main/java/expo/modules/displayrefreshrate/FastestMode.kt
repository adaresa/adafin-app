package expo.modules.displayrefreshrate

/** A display mode, as far as choosing one needs. */
internal data class ModeInfo(
    val id: Int,
    val width: Int,
    val height: Int,
    val refreshRate: Float,
)

/**
 * The mode with the highest refresh rate at the current mode's resolution, or
 * null when the current mode already has it (or the list has no such mode). A
 * mode at another resolution is never picked: that would resize the screen.
 */
internal fun fastestModeAtSameResolution(current: ModeInfo, supported: List<ModeInfo>): ModeInfo? {
    val fastest = supported
        .filter { it.width == current.width && it.height == current.height }
        .maxByOrNull { it.refreshRate }
        ?: return null
    return if (fastest.refreshRate > current.refreshRate + 0.5f) fastest else null
}
