package expo.modules.mpvplayer.cast.target

/** A receiver the SDK can reach, as discovery lists it; [videoOut] tells a screen from a speaker. */
data class TargetDevice(val id: String, val name: String, val model: String? = null, val videoOut: Boolean = true) {
    /** The CastDevice record of Cast.types.ts. */
    fun toMap(): Map<String, Any?> =
        mapOf("deviceId" to id, "friendlyName" to name, "modelName" to model, "videoOut" to videoOut)
}

/** Where playback goes. Only Cast targets exist. */
data class RemoteTarget(val kind: String, val id: String, val name: String, val volume: Boolean) {
    fun toMap(): Map<String, Any?> =
        mapOf("kind" to kind, "id" to id, "name" to name, "capabilities" to mapOf("volume" to volume))

    companion object {
        const val KIND_CAST = "cast"

        // Every Cast receiver takes a volume and a mute from the sender.
        fun cast(device: TargetDevice) = RemoteTarget(KIND_CAST, device.id, device.name, volume = true)
    }
}

enum class TargetPhase(val jsName: String) {
    NONE("none"),
    CONNECTING("connecting"),
    CONNECTED("connected"),
    ENDING("ending"),
}

/** The state published to JS (RemoteTargetState in Cast.types.ts). */
data class RemoteTargetSnapshot(
    val phase: TargetPhase,
    val target: RemoteTarget?,
    val reconnecting: Boolean,
    // Why the last session ended, or why a request the port refused at once did not move the held one.
    val error: String?,
    // 0 to 1, as the SDK last reported it for this session.
    val volume: Double? = null,
    val muted: Boolean = false,
    // A mute another sender set on the device, which the app's stream mute cannot lift. Native only.
    val deviceMuted: Boolean = false,
    // The SDK's code for [error] (null for the port's own refusal), and the receiver it belongs to.
    val errorCode: Int? = null,
    val failedTarget: RemoteTarget? = null,
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "state" to phase.jsName,
        "target" to target?.toMap(),
        "reconnecting" to reconnecting,
        "error" to error,
        "volume" to volume,
        "muted" to muted,
        "errorCode" to errorCode,
        "failedTarget" to failedTarget?.toMap(),
    )

    companion object {
        val NONE = RemoteTargetSnapshot(TargetPhase.NONE, null, reconnecting = false, error = null)
    }
}

/**
 * Turns the session events into the target state. A switch ends one session before starting the next:
 * the old end, whatever its status (2155 on Android), leads to the asked receiver, never to none, and
 * an end naming a receiver other than the held one leaves the state alone. Pure: the hub feeds it.
 */
class RemoteTargetMachine {
    var snapshot: RemoteTargetSnapshot = RemoteTargetSnapshot.NONE
        private set

    // The receiver asked for while another one held the session: the old session's end leads to it.
    private var switchingTo: TargetDevice? = null

    /** A switch is on its way: asking the receiver it leaves is a request again, not a no-op. */
    val isSwitching: Boolean
        get() = switchingTo != null

    /** Over another receiver a switch starts; during a switch, the last request wins. True when the state changed. */
    fun connectRequested(device: TargetDevice): Boolean {
        if (snapshot.phase != TargetPhase.NONE) {
            if (snapshot.target?.id != device.id || switchingTo != null) switchingTo = device
            // Clears the last failure, so the same refusal again is heard and an old one is not this answer.
            return update(failed(snapshot.copy(error = null), null, null, null))
        }
        switchingTo = null
        return update(RemoteTargetSnapshot(TargetPhase.CONNECTING, RemoteTarget.cast(device), reconnecting = false, error = null))
    }

    /** A switch on its way goes with the session. */
    fun disconnectRequested() {
        switchingTo = null
    }

    /** Drops the last end's cause once a sheet showed it; a session the SDK kept keeps its cause. */
    fun clearFailure(): Boolean {
        if (snapshot.phase != TargetPhase.NONE || snapshot.error == null) return false
        snapshot = RemoteTargetSnapshot.NONE
        return true
    }

    /** Held only for a session connecting or connected. */
    fun volumeChanged(level: Double, muted: Boolean, deviceMuted: Boolean = false): Boolean {
        if (snapshot.phase != TargetPhase.CONNECTING && snapshot.phase != TargetPhase.CONNECTED) return false
        val next = snapshot.copy(volume = level.coerceIn(0.0, 1.0), muted = muted, deviceMuted = deviceMuted)
        if (next == snapshot) return false
        snapshot = next
        return true
    }

    /** True when the state changed. An event without its device keeps the known target. */
    fun sessionEvent(event: String, device: TargetDevice?, error: String?, code: Int? = null): Boolean {
        val switching = switchingTo
        val failure = event == "ended" || event == "startFailed"
        // A start failure without its device during a switch is the asked receiver's, the only start in flight.
        val askedFailed = device?.id == switching?.id || (device == null && event == "startFailed")
        if (failure && switching != null && askedFailed) {
            val held = snapshot.target?.id == switching.id
            // Asked back while a switch ended its session: that end leads to it again.
            if (held && snapshot.phase != TargetPhase.CONNECTING && event == "ended") {
                return update(RemoteTargetSnapshot(TargetPhase.CONNECTING, RemoteTarget.cast(switching), reconnecting = false, error = null))
            }
            // Before the old end, the held receiver stays, with the cause.
            switchingTo = null
            if (!held || snapshot.phase != TargetPhase.CONNECTING) {
                // A session that said it was ending and never ended is still there.
                val kept = if (held && snapshot.phase == TargetPhase.ENDING) snapshot.copy(phase = TargetPhase.CONNECTED) else snapshot
                return update(failed(kept.copy(error = error), error, code, RemoteTarget.cast(switching)))
            }
            return update(failed(RemoteTargetSnapshot(TargetPhase.NONE, null, reconnecting = false, error = error), error, code, RemoteTarget.cast(switching)))
        }
        if (event in END_EVENTS && device != null && heldOtherThan(device)) return false
        if (failure && switching != null) {
            return update(RemoteTargetSnapshot(TargetPhase.CONNECTING, RemoteTarget.cast(switching), reconnecting = false, error = null))
        }
        if ((event == "started" || event == "resumed") && device != null && device.id == switching?.id) switchingTo = null
        val target = device?.let(RemoteTarget::cast) ?: snapshot.target
        val next = when (event) {
            "starting" -> RemoteTargetSnapshot(TargetPhase.CONNECTING, target, reconnecting = false, error = null)
            "started", "resumed" -> RemoteTargetSnapshot(TargetPhase.CONNECTED, target, reconnecting = false, error = null)
            // The SDK retries a suspended session itself.
            "suspended" -> RemoteTargetSnapshot(TargetPhase.CONNECTING, snapshot.target, reconnecting = true, error = null)
            "resuming" -> RemoteTargetSnapshot(TargetPhase.CONNECTING, target, reconnecting = true, error = null)
            "ending" -> RemoteTargetSnapshot(TargetPhase.ENDING, snapshot.target, reconnecting = false, error = null)
            "ended", "startFailed" ->
                failed(RemoteTargetSnapshot(TargetPhase.NONE, null, reconnecting = false, error = error), error, code, target)
            // The SDK kept a session it was asked to end: it stays, with the cause.
            "endRefused" -> if (snapshot.phase == TargetPhase.NONE) return false else failed(snapshot.copy(error = error), error, code, snapshot.target)
            else -> return false
        }
        return update(next)
    }

    private fun failed(next: RemoteTargetSnapshot, error: String?, code: Int?, target: RemoteTarget?) =
        if (error == null) next.copy(errorCode = null, failedTarget = null) else next.copy(errorCode = code, failedTarget = target)

    // The same session keeps the volume the SDK last reported; another target, or none, starts without one.
    private fun update(next: RemoteTargetSnapshot): Boolean {
        val sameSession = next.phase != TargetPhase.NONE && next.target?.id == snapshot.target?.id
        val carried =
            if (sameSession) {
                next.copy(volume = snapshot.volume, muted = snapshot.muted, deviceMuted = snapshot.deviceMuted)
            } else {
                next.copy(volume = null, muted = false, deviceMuted = false)
            }
        if (carried == snapshot) return false
        snapshot = carried
        return true
    }

    // An ending session is still held: a late end of the previous receiver must not end it.
    private fun heldOtherThan(device: TargetDevice): Boolean {
        val held = snapshot.target ?: return false
        return snapshot.phase != TargetPhase.NONE && held.id != device.id
    }

    private companion object {
        val END_EVENTS = setOf("ending", "ended", "startFailed")
    }
}
