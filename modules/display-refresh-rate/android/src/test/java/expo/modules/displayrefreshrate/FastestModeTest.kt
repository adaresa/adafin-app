package expo.modules.displayrefreshrate

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FastestModeTest {
    private val at60 = ModeInfo(1, 1080, 2400, 60f)
    private val at120 = ModeInfo(2, 1080, 2400, 120f)

    @Test fun aPhoneAt60AsksFor120() {
        assertEquals(at120, fastestModeAtSameResolution(at60, listOf(at60, at120)))
    }

    @Test fun aPhoneAlreadyAtItsFastestAsksForNothing() {
        assertNull(fastestModeAtSameResolution(at120, listOf(at60, at120)))
        assertNull(fastestModeAtSameResolution(at60, listOf(at60)))
    }

    @Test fun aFasterModeAtAnotherResolutionIsNeverPicked() {
        val smaller120 = ModeInfo(3, 720, 1600, 120f)
        assertNull(fastestModeAtSameResolution(at60, listOf(at60, smaller120)))
    }

    @Test fun aRateThatOnlyRoundsHigherIsNotAChange() {
        assertNull(fastestModeAtSameResolution(at60, listOf(at60, ModeInfo(4, 1080, 2400, 60.0001f))))
    }
}
