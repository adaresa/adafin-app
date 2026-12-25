package expo.modules.mpvplayer

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SourcesAheadTest {
    @Test
    fun `each prop that follows is known, once`() {
        val ahead = SourcesAhead()
        ahead.add("a")
        ahead.add("a")
        ahead.add("b")
        assertTrue(ahead.caughtUp("a"))
        assertTrue(ahead.caughtUp("b"))
        assertFalse("played again later, it loads", ahead.caughtUp("a"))
    }

    @Test
    fun `props can skip to the last one`() {
        val ahead = SourcesAhead()
        ahead.add("a")
        ahead.add("b")
        assertTrue(ahead.caughtUp("b"))
        assertFalse(ahead.caughtUp("a"))
    }
}
