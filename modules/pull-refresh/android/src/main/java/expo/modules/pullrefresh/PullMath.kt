package expo.modules.pullrefresh

import kotlin.math.E
import kotlin.math.abs
import kotlin.math.exp

/**
 * The numbers behind the pull, kept free of Android so they can be unit tested.
 *
 * UIScrollView's rubber band: a finger travel `x` over a view `d` tall moves the
 * content `x·d·c / (d + c·x)`, with c = 0.55. It starts near 1:1 and stiffens
 * towards `d`, which it never reaches. The same at either end.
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

  /** [rubberBand] either way: a pull up past the end is a negative [pull]. */
  fun signedRubberBand(pull: Float, extent: Float): Float =
    if (pull < 0f) -rubberBand(-pull, extent) else rubberBand(pull, extent)

  /** [fingerTravel] either way: the inverse of [signedRubberBand]. */
  fun signedFingerTravel(offset: Float, extent: Float): Float =
    if (offset < 0f) -fingerTravel(-offset, extent) else fingerTravel(offset, extent)

  /**
   * UIScrollView's bounce, as reverse-engineered in super-ultra/ScrollMechanics:
   * a critically damped spring of mass 1 and stiffness 100, so ω = 10 a second
   * and it never overshoots rest. From [x0] away from rest at [v0] a second:
   * x(t) = e^(-ωt)·(x0 + (v0 + ω·x0)·t).
   */
  const val SPRING_OMEGA = 10f

  fun springPosition(x0: Float, v0: Float, seconds: Float): Float {
    val c2 = v0 + SPRING_OMEGA * x0
    return exp(-SPRING_OMEGA * seconds) * (x0 + c2 * seconds)
  }

  fun springVelocity(x0: Float, v0: Float, seconds: Float): Float {
    val c2 = v0 + SPRING_OMEGA * x0
    return exp(-SPRING_OMEGA * seconds) * (v0 - SPRING_OMEGA * c2 * seconds)
  }

  /**
   * When the spring passes rest: only after a throw back towards rest hard
   * enough to carry through it, which is then the scroll view's to fling on.
   * Null when it settles without passing.
   */
  fun springCrossing(x0: Float, v0: Float): Float? {
    val c2 = v0 + SPRING_OMEGA * x0
    if (x0 == 0f || c2 == 0f || (c2 > 0f) == (x0 > 0f)) return null
    return -x0 / c2
  }

  /** How long the spring takes to come within [threshold] of rest for good, in seconds. */
  fun springDuration(x0: Float, v0: Float, threshold: Float): Float {
    val c2 = v0 + SPRING_OMEGA * x0
    // It heads for rest only after its turn, if it first moves away.
    val turn = if (c2 == 0f) 0f else (v0 / (SPRING_OMEGA * c2)).coerceAtLeast(0f)
    var t = turn
    while (t < MAX_SPRING_SECONDS && abs(springPosition(x0, v0, t)) >= threshold) t += SPRING_STEP
    return t.coerceAtMost(MAX_SPRING_SECONDS)
  }

  /**
   * The speed a bounce off an edge starts with, at most what carries it
   * [maxReach] past the edge: from rest, the spring peaks at v0 / (ω·e).
   */
  fun bounceVelocity(velocity: Float, maxReach: Float): Float {
    val cap = maxReach * SPRING_OMEGA * E.toFloat()
    return velocity.coerceIn(-cap, cap)
  }

  /**
   * A finger's throw [velocity] on letting go [x0] past an edge, made safe for
   * the spring. Thrown further out, it carries at most about [maxReach] further.
   * Thrown back where the content can't scroll on ([scrollsOn] false), it comes
   * to rest as fast as it can without passing it: past rest is the other edge,
   * where it would open the spinner.
   */
  fun releaseVelocity(x0: Float, velocity: Float, maxReach: Float, scrollsOn: Boolean): Float = when {
    x0 == 0f -> velocity
    (velocity < 0f) == (x0 < 0f) -> bounceVelocity(velocity, maxReach)
    scrollsOn -> velocity
    // c2 = v + ω·x0 = 0: the quickest return that never crosses rest.
    x0 < 0f -> velocity.coerceAtMost(-SPRING_OMEGA * x0)
    else -> velocity.coerceAtLeast(-SPRING_OMEGA * x0)
  }

  private const val MAX_SPRING_SECONDS = 3f
  private const val SPRING_STEP = 1f / 240f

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
