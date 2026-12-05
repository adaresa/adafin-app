package expo.modules.mpvplayer.cast.target

/** Hears the target state and the receivers through the hub. */
interface RemoteTargetListener {
    fun targetChanged(snapshot: RemoteTargetSnapshot)
    fun devicesChanged(devices: List<TargetDevice>)
}

/**
 * Where playback goes, for the whole process: the module publishes it to JS, native callers (the debug
 * probe) drive it directly. One port at a time. Main thread only; [snapshot] and [devices] read anywhere.
 */
class RemoteTargetHub {
    private var machine = RemoteTargetMachine()
    private val listeners = mutableListOf<RemoteTargetListener>()
    private var port: TargetPort? = null
    // Discovery runs while anyone still asks for it: each owner releases only its own request.
    private val discoveryOwners = mutableSetOf<String>()

    @Volatile
    var snapshot: RemoteTargetSnapshot = RemoteTargetSnapshot.NONE
        private set

    @Volatile
    var devices: List<TargetDevice> = emptyList()
        private set

    /**
     * After a disconnect that asked to keep the receiver playing, until a later connection; the module marks
     * that end. Only a joined session leaves it playing: the launching one stops it whatever it asks.
     */
    @Volatile
    var disconnectedWithoutStop = false
        private set
    // The receiver that disconnect left, until its end: connecting back to it meanwhile keeps the mark.
    private var endWithoutStopFrom: String? = null

    var log: (String) -> Unit = {}

    /** The same port again does nothing, so every JS reload can install it. */
    fun install(port: TargetPort) {
        if (port === this.port) return
        this.port?.stop()
        this.port = port
        machine = RemoteTargetMachine()
        publish()
        updateDevices(emptyList())
        // A port lists no devices until asked to discover.
        port.start(eventsFor(port))
        if (discoveryOwners.isNotEmpty()) port.startDiscovery()
    }

    /** Hears changes from now on; [snapshot] and [devices] give the present. */
    fun addListener(listener: RemoteTargetListener): () -> Unit {
        listeners += listener
        return { listeners.remove(listener) }
    }

    /** False, with nothing changed, when the port does not know the device. */
    fun connect(deviceId: String): Boolean {
        val port = this.port ?: return false
        val device = port.devices().firstOrNull { it.id == deviceId } ?: return false
        if (endWithoutStopFrom != deviceId) {
            disconnectedWithoutStop = false
            endWithoutStopFrom = null
        }
        val current = snapshot
        val held = current.target?.id == deviceId && (current.phase == TargetPhase.CONNECTING || current.phase == TargetPhase.CONNECTED)
        // The receiver already there asks nothing, unless a switch is taking its session away.
        if (held && !machine.isSwitching) return true
        // Announced before the port is asked: its first event can come back inside connect.
        if (machine.connectRequested(device)) publish()
        // The port ends another device's session first (the Android SDK on route selection).
        port.connect(device)
        return true
    }

    /** The state follows the port's events, not this call. */
    fun disconnect(stopPlayback: Boolean) {
        disconnectedWithoutStop = !stopPlayback
        endWithoutStopFrom = if (stopPlayback) null else snapshot.target?.id
        machine.disconnectRequested()
        port?.disconnect(stopPlayback)
    }

    /** Only for a connected receiver; the state follows what the SDK reports back. */
    fun setVolume(level: Double) {
        if (snapshot.phase != TargetPhase.CONNECTED) return
        port?.setVolume(level.coerceIn(0.0, 1.0))
    }

    fun setMuted(muted: Boolean) {
        if (snapshot.phase != TargetPhase.CONNECTED) return
        port?.setMuted(muted)
    }

    fun clearFailure() {
        if (machine.clearFailure()) publish()
    }

    /** [owner] names who asks ([APP_DISCOVERY], [PROBE_DISCOVERY]); asking twice still takes one stop. */
    fun startDiscovery(owner: String) {
        if (discoveryOwners.add(owner) && discoveryOwners.size == 1) port?.startDiscovery()
    }

    fun stopDiscovery(owner: String) {
        if (discoveryOwners.remove(owner) && discoveryOwners.isEmpty()) port?.stopDiscovery()
    }

    // Per port, so a replaced or late-stopped one is no longer heard.
    private fun eventsFor(port: TargetPort) = object : TargetPortEvents {
        override fun sessionEvent(event: String, device: TargetDevice?, error: String?) =
            sessionEvent(event, device, error, null)

        override fun sessionEvent(event: String, device: TargetDevice?, error: String?, code: Int?) {
            if (this@RemoteTargetHub.port !== port) return
            // The sheet reads a cause by its family; the SDK's own text is for the log.
            if (error != null) log("Cast session $event: $error")
            // A session started from the SDK's dialog, kept or come back ends that disconnect's mark.
            if (event == "starting" || event == "endRefused" || event == "resumed") {
                disconnectedWithoutStop = false
                endWithoutStopFrom = null
            }
            if (event == "ended" || event == "startFailed") endWithoutStopFrom = null
            if (machine.sessionEvent(event, device, error, code)) publish()
        }

        override fun volumeChanged(level: Double, muted: Boolean) = volumeChanged(level, muted, deviceMuted = false)

        override fun volumeChanged(level: Double, muted: Boolean, deviceMuted: Boolean) {
            if (this@RemoteTargetHub.port !== port) return
            if (machine.volumeChanged(level, muted, deviceMuted)) publish()
        }

        override fun devicesChanged(devices: List<TargetDevice>) {
            if (this@RemoteTargetHub.port === port) updateDevices(devices)
        }
    }

    private fun publish() {
        val next = machine.snapshot
        if (next == snapshot) return
        snapshot = next
        listeners.toList().forEach { it.targetChanged(next) }
    }

    private fun updateDevices(next: List<TargetDevice>) {
        if (next == devices) return
        devices = next
        listeners.toList().forEach { it.devicesChanged(next) }
    }

    companion object {
        val shared = RemoteTargetHub()

        // Discovery owners: the module (for JS), the debug probe, the open output sheet.
        const val APP_DISCOVERY = "app"
        const val PROBE_DISCOVERY = "probe"
        const val SHEET_DISCOVERY = "sheet"
    }
}
