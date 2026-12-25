package expo.modules.exoplayerplayer

import org.junit.Assert.assertEquals
import org.junit.Test

class SubtitlePlacementTest {
    private val placement = SubtitlePlacement()

    private fun assertBottom(expected: Float) = assertEquals(expected, placement.bottomFraction, 0.001f)

    @Test
    fun `rests at the margin from Settings`() {
        assertBottom(0.08f)
        placement.marginY = 50
        assertBottom(0.069f)
    }

    @Test
    fun `stays above the controls when the style is applied again after a pick`() {
        placement.position = 70
        assertBottom(0.341f)
        placement.marginY = 50
        placement.alignY = "bottom"
        assertBottom(0.341f)
    }

    @Test
    fun `goes back to the margin once the controls are gone`() {
        placement.marginY = 50
        placement.position = 70
        placement.position = 100
        assertBottom(0.069f)
    }

    @Test
    fun `is never lowered by the controls`() {
        placement.alignY = "top"
        placement.position = 70
        assertBottom(0.9f)
    }

    @Test
    fun `keeps off the very edge`() {
        placement.marginY = 0
        assertBottom(0.02f)
    }
}
