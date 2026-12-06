package expo.modules.pullrefresh

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.E
import kotlin.math.abs

class PullMathTest {
  private val extent = 800f

  @Test fun theRubberBandStartsNearOneToOneAndStiffens() {
    val small = PullMath.rubberBand(10f, extent)
    assertTrue(small > 5f && small < 10f)
    // UIScrollView's numbers: 200 of finger over 800 moves the content about 97.
    assertEquals(96.7f, PullMath.rubberBand(200f, extent), 0.1f)
    assertTrue(PullMath.rubberBand(100_000f, extent) < extent)
  }

  @Test fun fingerTravelUndoesTheRubberBand() {
    for (pull in listOf(1f, 50f, 200f, 900f)) {
      val offset = PullMath.rubberBand(pull, extent)
      assertEquals(pull, PullMath.fingerTravel(offset, extent), 0.01f)
    }
  }

  @Test fun theEndPullsTheSameWayUp() {
    assertEquals(-PullMath.rubberBand(200f, extent), PullMath.signedRubberBand(-200f, extent))
    assertEquals(PullMath.rubberBand(200f, extent), PullMath.signedRubberBand(200f, extent))
    for (pull in listOf(-900f, -50f, 0f, 50f, 900f)) {
      val offset = PullMath.signedRubberBand(pull, extent)
      assertEquals(pull, PullMath.signedFingerTravel(offset, extent), 0.01f)
    }
  }

  @Test fun theSpringSettlesWithoutOvershootingLikeUIScrollView() {
    // Let go 60 past the end, still: back to rest, never past it.
    assertEquals(-60f, PullMath.springPosition(-60f, 0f, 0f), 0.001f)
    var t = 0f
    while (t < 1f) {
      val x = PullMath.springPosition(-60f, 0f, t)
      assertTrue(x <= 0f)
      t += 0.01f
    }
    // Critically damped at ω = 10: e^-1 · (1 + 1) of the way left after 0.1 s.
    assertEquals(-60f * 2f * 0.3679f, PullMath.springPosition(-60f, 0f, 0.1f), 0.05f)
    assertEquals(null, PullMath.springCrossing(-60f, 0f))
    val settled = PullMath.springDuration(-60f, 0f, 0.5f)
    assertTrue(settled > 0.5f && settled < 1f)
    assertTrue(abs(PullMath.springPosition(-60f, 0f, settled)) < 0.5f)
  }

  @Test fun aFlingIntoTheEdgeCarriesPastItAndBack() {
    // From the edge at 1000 a second (up the screen): peaks at v / (ω·e) after 1/ω.
    val peak = PullMath.springPosition(0f, -1000f, 0.1f)
    assertEquals(-1000f / (10f * E.toFloat()), peak, 0.01f)
    assertEquals(0f, PullMath.springVelocity(0f, -1000f, 0.1f), 0.01f)
    assertTrue(PullMath.springDuration(0f, -1000f, 0.5f) > 0.1f)
    assertEquals(null, PullMath.springCrossing(0f, -1000f))
    // A capped speed reaches the cap and no further.
    val capped = PullMath.bounceVelocity(-50_000f, 120f)
    assertEquals(-120f, PullMath.springPosition(0f, capped, 0.1f), 0.01f)
    assertEquals(500f, PullMath.bounceVelocity(500f, 120f))
  }

  @Test fun aThrowBackFromPastTheEndPassesRestAtSpeed() {
    // 40 past the end, thrown back down at 2000 a second: it passes rest.
    val crossing = PullMath.springCrossing(-40f, 2000f)!!
    assertEquals(0f, PullMath.springPosition(-40f, 2000f, crossing), 0.01f)
    assertTrue(PullMath.springVelocity(-40f, 2000f, crossing) > 0f)
    // A soft one doesn't.
    assertEquals(null, PullMath.springCrossing(-40f, 300f))
  }

  @Test fun aHardThrowBackOnAShortPageStopsAtRest() {
    // 60 past the end of a page that can't scroll, thrown back down at 8000 a
    // second: it returns without passing rest into the top's spinner.
    val v = PullMath.releaseVelocity(-60f, 8000f, 262f, scrollsOn = false)
    assertEquals(null, PullMath.springCrossing(-60f, v))
    var t = 0f
    while (t < 1f) {
      assertTrue(PullMath.springPosition(-60f, v, t) <= 0.001f)
      t += 0.005f
    }
    // A long page scrolls on instead: the throw is kept for the fling.
    assertEquals(8000f, PullMath.releaseVelocity(-60f, 8000f, 262f, scrollsOn = true))
  }

  @Test fun aThrowFurtherPastTheEndIsCapped() {
    val v = PullMath.releaseVelocity(-60f, -50_000f, 262f, scrollsOn = true)
    var furthest = 0f
    var t = 0f
    while (t < 1f) {
      furthest = minOf(furthest, PullMath.springPosition(-60f, v, t))
      t += 0.005f
    }
    // At most about the cap further out than where it was let go.
    assertTrue(furthest > -60f - 262f - 1f)
    // A soft throw is the finger's own.
    assertEquals(-300f, PullMath.releaseVelocity(-60f, -300f, 262f, scrollsOn = true))
  }

  @Test fun nothingMovesWithoutAPullOrAView() {
    assertEquals(0f, PullMath.rubberBand(0f, extent))
    assertEquals(0f, PullMath.rubberBand(-5f, extent))
    assertEquals(0f, PullMath.rubberBand(50f, 0f))
    assertEquals(0f, PullMath.fingerTravel(0f, extent))
  }

  @Test fun theSpinnerFillsBetweenItsStartAndTheTrigger() {
    assertEquals(0f, PullMath.progress(10f, 20f, 100f))
    assertEquals(0.5f, PullMath.progress(60f, 20f, 100f))
    assertEquals(1f, PullMath.progress(150f, 20f, 100f))
    assertEquals(0, PullMath.spokesShown(0f, 8))
    assertEquals(4, PullMath.spokesShown(0.5f, 8))
    assertEquals(8, PullMath.spokesShown(1f, 8))
  }

  @Test fun theSpinningSpokesFadeBehindTheHead() {
    assertEquals(1f, PullMath.spokeAlpha(3, 3, 8, 0.25f))
    assertEquals(0.875f, PullMath.spokeAlpha(2, 3, 8, 0.25f))
    // Wraps around: spoke 7 is just behind spoke 0.
    assertEquals(0.875f, PullMath.spokeAlpha(7, 0, 8, 0.25f))
    assertEquals(0.25f, PullMath.spokeAlpha(4, 3, 8, 0.25f))
  }
}
