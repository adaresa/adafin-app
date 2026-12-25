package expo.modules.mpvplayer.nativeplayer

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * A SyncPlay group followed by the embedded player view, whose controls are in JS. Here rather than
 * in JS: Android stops JS timers in picture in picture and with the screen off, and a command has
 * to reach the decoder on time there too.
 *
 * What the user does is a request, sent to JS as an action; only a command moves the decoder.
 */
internal class EmbeddedSyncPlay(
    private val player: Player,
    private val emit: (Map<String, Any>) -> Unit,
    nowMs: () -> Long,
    schedule: (Long, () -> Unit) -> (() -> Unit)
) {
    /** The decoder itself, past the group. */
    interface Player {
        val positionSeconds: Double
        val durationSeconds: Double
        fun play()
        fun pause()
        fun seekToExact(seconds: Double)
        fun setNormalSpeed()
    }

    private var state: SyncPlayStateRecord? = null
    val active: Boolean get() = state != null
    val hasNext: Boolean get() = state?.hasNext == true
    val hasPrevious: Boolean get() = state?.hasPrevious == true

    private val scheduler = SyncPlayCommandScheduler(nowMs, schedule, ::execute)

    fun update(next: SyncPlayStateRecord?) {
        val group = next?.takeIf { it.groupId.isNotEmpty() }
        scheduler.updateIdentity(group?.groupId, group?.currentPlaylistItemId, group?.connected == true)
        val joined = state == null && group != null
        state = group
        if (joined) player.setNormalSpeed()
    }

    fun apply(command: SyncPlayCommandRecord, completion: (Boolean) -> Unit) =
        scheduler.submit(command.scheduled(), completion)

    fun cancelCommands() = scheduler.cancel()

    private fun execute(command: ScheduledSyncPlayCommand, position: Double): Boolean {
        when (command.command) {
            "Pause", "Seek" -> { player.pause(); player.seekToExact(clamp(position)) }
            "Unpause" -> {
                // Every seek reports loading, and a slow exact one would send the group it just
                // resumed back to waiting: a decoder already there is not seeked.
                if (abs(player.positionSeconds - position) > PlayerConstants.SYNC_PLAY_UNPAUSE_SEEK_TOLERANCE_SEC) {
                    player.seekToExact(clamp(position))
                }
                player.play()
            }
            // JS closes the player when it hears that this ran.
            "Stop" -> player.pause()
        }
        return true
    }

    /** True when the group takes it; false leaves it to the caller, who plays alone. */
    fun request(action: String): Boolean {
        val group = state ?: return false
        if (group.connected || action == "suspend") send(action, player.positionSeconds)
        return true
    }

    fun requestSeek(seconds: Double): Boolean {
        val group = state ?: return false
        if (group.connected) send("seek", clamp(seconds))
        return true
    }

    private fun send(action: String, position: Double) = emit(
        buildMap {
            put("action", action)
            put("positionSec", position)
            state?.currentPlaylistItemId?.let { put("playlistItemId", it) }
        }
    )

    /**
     * Off screen with no picture in picture: a member nobody sees would hold the group to its
     * buffering. Told before the commands are canceled, as a canceled one reads in JS as a member
     * that failed to play; "suspend", so that JS joins again when the app is back in front.
     */
    fun suspend() {
        request("suspend")
        scheduler.cancel()
        player.pause()
    }

    private fun clamp(seconds: Double): Double =
        max(0.0, if (player.durationSeconds > 0) min(seconds, player.durationSeconds) else seconds)
}
