package expo.modules.pullrefresh

/**
 * The numbers behind the pull, kept free of Android so they can be unit tested.
 *
 * UIScrollView's rubber band: a finger travel `x` over a view `d` tall moves the
 * content `x·d·c / (d + c·x)`, with c = 0.55. It starts near 1:1 and stiffens
 * towards `d`, which it never reaches.
 */
internal object PullMath {
  const val RUBBER_BAND = 0.55f

  /** Where the content sits for a finger travel of [pull] over a view [extent] tall. */
  fun rubberBand(pull: Float, extent: Float): Float {
    if (pull <= 0f || extent <= 0f) return 0f
    return pull * extent * RUBBER_BAND / (extent + RUBBER_BAND * pull)
  }

  /** The finger travel that puts the content at [offset]: the inverse of [rubberBand]. */
  fun fingerTravel(offset: Float, extent: Float): Float {
    if (offset <= 0f || extent <= 0f) return 0f
    val capped = offset.coerceAtMost(extent * 0.999f)
    return capped * extent / (RUBBER_BAND * (extent - capped))
  }

  /**
   * How much of the spinner a pull has drawn, 0 to 1: nothing until the content
   * clears [start], all of it at [trigger], as iOS adds a spoke at a time.
   */
  fun progress(offset: Float, start: Float, trigger: Float): Float {
    if (trigger <= start) return if (offset >= trigger) 1f else 0f
    return ((offset - start) / (trigger - start)).coerceIn(0f, 1f)
  }

  /** The spokes a pull at [progress] shows, of [spokes]. */
  fun spokesShown(progress: Float, spokes: Int): Int =
    (progress * spokes).toInt().coerceIn(0, spokes)

  /**
   * A spinning spoke's opacity: the leading spoke ([head]) full, each one behind it
   * fainter, down to [floor], as UIActivityIndicatorView draws it.
   */
  fun spokeAlpha(index: Int, head: Int, spokes: Int, floor: Float): Float {
    val behind = ((head - index) % spokes + spokes) % spokes
    return (1f - behind.toFloat() / spokes).coerceAtLeast(floor)
  }
}
