package expo.modules.pullrefresh

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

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
