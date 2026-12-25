package expo.modules.mpvplayer.nativeplayer

import org.junit.Assert.*
import org.junit.Test

class EmbeddedSyncPlayTest {
    private class Harness {
        val calls = mutableListOf<String>()
        val actions = mutableListOf<Map<String, Any?>>()
        val due = mutableListOf<() -> Unit>()
        var position = 20.0
        val sync = EmbeddedSyncPlay(
            player = object : EmbeddedSyncPlay.Player {
                override val positionSeconds get() = position
                override val durationSeconds get() = 100.0
                override fun play() { calls.add("play") }
                override fun pause() { calls.add("pause") }
                override fun seekToExact(seconds: Double) { calls.add("seek $seconds") }
                override fun setNormalSpeed() { calls.add("speed") }
            },
            emit = { actions.add(it) },
            nowMs = { 1_000L },
            schedule = { _, task -> due.add(task); { due.remove(task); Unit } }
        )

        fun join(connected: Boolean = true) {
            sync.update(SyncPlayStateRecord().apply {
                groupId = "group"
                currentPlaylistItemId = "item"
                this.connected = connected
            })
            calls.clear()
        }

        fun run(command: String, positionSec: Double): Boolean? {
            var answer: Boolean? = null
            sync.apply(SyncPlayCommandRecord().apply {
                commandId = "$command $positionSec"
                groupId = "group"
                playlistItemId = "item"
                this.command = command
                executeAtMs = 1_000.0
                this.positionSec = positionSec
            }) { answer = it }
            due.toList().also { due.clear() }.forEach { it() }
            return answer
        }
    }

    @Test fun aloneNothingIsAGroupsToDecide() {
        val h = Harness()
        assertFalse(h.sync.request("play"))
        assertFalse(h.sync.requestSeek(5.0))
        assertTrue(h.actions.isEmpty())
    }

    @Test fun inAGroupTheUserAsksAndTheDecoderWaits() {
        val h = Harness()
        h.join()
        assertTrue(h.sync.request("pause"))
        assertTrue(h.sync.requestSeek(400.0))
        assertEquals(listOf("pause", "seek"), h.actions.map { it["action"] })
        assertEquals(100.0, h.actions[1]["positionSec"])
        assertEquals("item", h.actions[1]["playlistItemId"])
        assertTrue(h.calls.isEmpty())
    }

    @Test fun withNoConnectionARequestIsSwallowedButGoingAwayIsStillTold() {
        val h = Harness()
        h.join(connected = false)
        assertTrue(h.sync.request("play"))
        assertTrue(h.actions.isEmpty())
        h.sync.suspend()
        assertEquals("suspend", h.actions.single()["action"])
        assertEquals(listOf("pause"), h.calls)
    }

    @Test fun joiningPlaysAtNormalSpeedOnce() {
        val h = Harness()
        val group = SyncPlayStateRecord().apply { groupId = "group" }
        h.sync.update(group)
        h.sync.update(group)
        assertEquals(listOf("speed"), h.calls)
    }

    @Test fun commandsMoveTheDecoder() {
        val h = Harness()
        h.join()
        assertEquals(true, h.run("Seek", 30.0))
        assertEquals(listOf("pause", "seek 30.0"), h.calls)
        h.calls.clear()
        h.run("Pause", 31.0)
        assertEquals(listOf("pause", "seek 31.0"), h.calls)
        h.calls.clear()
        h.run("Stop", 0.0)
        assertEquals(listOf("pause"), h.calls)
    }

    @Test fun aDecoderAlreadyThereResumesWithoutASeek() {
        val h = Harness()
        h.join()
        h.run("Unpause", 20.05)
        assertEquals(listOf("play"), h.calls)
        h.calls.clear()
        h.run("Unpause", 21.0)
        assertEquals(listOf("seek 21.0", "play"), h.calls)
    }

    @Test fun goingAwayIsToldBeforeTheWaitingCommandIsCanceled() {
        val h = Harness()
        h.join()
        val order = mutableListOf<String>()
        h.sync.apply(SyncPlayCommandRecord().apply {
            commandId = "1"; groupId = "group"; playlistItemId = "item"
            command = "Unpause"; executeAtMs = 9_000.0
        }) { order.add("canceled after ${h.actions.size} action") }
        h.sync.suspend()
        assertEquals(listOf("canceled after 1 action"), order)
    }
}
