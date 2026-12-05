package expo.modules.mpvplayer.cast.output

import expo.modules.mpvplayer.cast.target.FakeCastDevices
import expo.modules.mpvplayer.cast.target.GoogleCastTargetPort
import expo.modules.mpvplayer.cast.target.RemoteTarget
import expo.modules.mpvplayer.cast.target.RemoteTargetConstants
import expo.modules.mpvplayer.cast.target.RemoteTargetSnapshot
import expo.modules.mpvplayer.cast.target.TargetDevice
import expo.modules.mpvplayer.cast.target.TargetPhase
import java.text.Collator

// The output sheet as a value of the target state and the opening screen: both platforms draw the same
// sheet, and tests read it without a UI.

/** Whether discovery can run: Android needs Play Services; iOS always can. */
enum class PlayServicesStatus { AVAILABLE, MISSING, UPDATE_REQUIRED }

enum class ThisDeviceKind { PHONE, TABLET }

/** The AirPlay row of iOS, with the name of the route in use when there is one. */
data class AirPlayInput(val activeRoute: String?)

data class OutputSheetInput(
    val snapshot: RemoteTargetSnapshot,
    val devices: List<TargetDevice>,
    val discovering: Boolean,
    val searchTimedOut: Boolean,
    val playServices: PlayServicesStatus,
    val airPlay: AirPlayInput?,
    val thisDevice: ThisDeviceKind,
    val playingHere: String?,
    val receiverTitle: String?,
    /** Something plays on the receiver, with a title or without. */
    val receiverPlaying: Boolean = false,
    /** "Change" asked for the list over a connected target. */
    val showingList: Boolean,
    /** The level under the finger, or the one sent until the receiver echoes it. */
    val draggedVolume: Double?,
    /** Tapped while another holds the session: the hub starts it once that session ends. */
    val requestedId: String? = null,
)

sealed interface FailureCause {
    data object DeviceGone : FailureCause

    data object ReceiverUnavailable : FailureCause

    data object Network : FailureCause

    data class Other(val message: String) : FailureCause
}

sealed interface DeviceStatus {
    data object Idle : DeviceStatus

    data object Connecting : DeviceStatus

    data object Connected : DeviceStatus

    data class Failed(val cause: FailureCause) : DeviceStatus
}

enum class SheetStatus { SEARCHING, NO_DEVICES, PLAY_SERVICES_MISSING, PLAY_SERVICES_UPDATE }

sealed interface OutputRow {
    data class ThisDevice(val kind: ThisDeviceKind, val playing: String?) : OutputRow

    data class Device(val id: String, val name: String, val videoOut: Boolean, val status: DeviceStatus) : OutputRow

    data class AirPlay(val activeRoute: String?) : OutputRow

    data class Status(val status: SheetStatus) : OutputRow
}

sealed interface OutputSheetState {
    data class List(val rows: kotlin.collections.List<OutputRow>) : OutputSheetState

    data class Connected(
        val target: RemoteTarget,
        /** A speaker has none. */
        val videoOut: Boolean,
        val volume: Double?,
        val muted: Boolean,
        val showsVolume: Boolean,
        /** Not while the session reconnects: the hub sends nothing until it is back. */
        val canSetVolume: Boolean,
        /** Android mutes the playing stream: not while nothing plays, nor over a mute set on the device. */
        val canMute: Boolean,
        val reconnecting: Boolean,
        val receiverTitle: String?,
        /** "Stop playback" and the remote, else "Disconnect"; both close the receiver app. */
        val canStop: Boolean,
    ) : OutputSheetState
}

enum class OutputLayout { SHEET, POPOVER }

fun outputLayout(widthDp: Int) = if (widthDp >= RemoteTargetConstants.REGULAR_WIDTH_DP) OutputLayout.POPOVER else OutputLayout.SHEET

/** The window less a margin at each edge, so a long list scrolls inside the popover. */
fun popoverMaxHeightDp(windowHeightDp: Int) = (windowHeightDp - 2 * RemoteTargetConstants.POPOVER_MARGIN_DP).coerceAtLeast(0)

/**
 * The last media status heard, standing in while a suspended session has no media client and a resumed
 * one has reported nothing yet. Main thread only.
 */
class LastHeardStatus<T : Any> {
    private var held: T? = null

    /** None keeps what an earlier suspension held. */
    fun hold(last: T?) {
        held = last ?: held
    }

    fun read(live: T?): T? = live ?: held

    /** The receiver reported again, or the session ended or gave way to another. */
    fun forget() {
        held = null
    }
}

// CastStatusCodes. 2155, undocumented, ends a session on a network loss and on a switch (never shown as a failure).
private val NETWORK_CODES = setOf(7, 15, 2016, 2155)
private val RECEIVER_CODES = setOf(2004, 2005)

/** The port's refusals by message, the SDK's by code. */
fun failureCause(error: String?, code: Int?): FailureCause =
    when {
        error == GoogleCastTargetPort.RECEIVER_GONE || error == FakeCastDevices.NOT_ON_THE_BENCH -> FailureCause.DeviceGone
        error == GoogleCastTargetPort.RECEIVER_BUSY -> FailureCause.ReceiverUnavailable
        code in NETWORK_CODES -> FailureCause.Network
        code in RECEIVER_CODES -> FailureCause.ReceiverUnavailable
        else -> FailureCause.Other(error.orEmpty())
    }

fun outputSheetState(input: OutputSheetInput): OutputSheetState {
    val snapshot = input.snapshot
    val target = snapshot.target
    // A suspended session keeps its panel, reading Reconnecting.
    val held =
        snapshot.phase == TargetPhase.CONNECTED || (snapshot.phase == TargetPhase.CONNECTING && snapshot.reconnecting)
    if (held && target != null && !input.showingList) {
        val showsVolume = target.volume && snapshot.volume != null
        return OutputSheetState.Connected(
            target = target,
            videoOut = input.devices.firstOrNull { it.id == target.id }?.videoOut ?: true,
            volume = input.draggedVolume ?: snapshot.volume,
            muted = snapshot.muted,
            showsVolume = showsVolume,
            canSetVolume = showsVolume && !snapshot.reconnecting,
            canMute = showsVolume && input.receiverPlaying && !snapshot.reconnecting && !snapshot.deviceMuted,
            reconnecting = snapshot.reconnecting,
            receiverTitle = input.receiverTitle,
            canStop = input.receiverPlaying,
        )
    }
    val rows = mutableListOf<OutputRow>(OutputRow.ThisDevice(input.thisDevice, input.playingHere))
    when (input.playServices) {
        PlayServicesStatus.MISSING -> rows += OutputRow.Status(SheetStatus.PLAY_SERVICES_MISSING)
        PlayServicesStatus.UPDATE_REQUIRED -> rows += OutputRow.Status(SheetStatus.PLAY_SERVICES_UPDATE)
        PlayServicesStatus.AVAILABLE -> {
            val devices = withTargets(input.devices, snapshot)
            if (devices.isEmpty()) {
                rows += OutputRow.Status(if (input.searchTimedOut) SheetStatus.NO_DEVICES else SheetStatus.SEARCHING)
            }
            // The local order, case left out.
            val collator = Collator.getInstance().apply { strength = Collator.SECONDARY }
            devices.sortedWith { a, b -> collator.compare(a.name, b.name) }.forEach { device ->
                rows += OutputRow.Device(device.id, device.name, device.videoOut, statusOf(device, input))
            }
        }
    }
    input.airPlay?.let { rows += OutputRow.AirPlay(it.activeRoute) }
    return OutputSheetState.List(rows)
}

// The receiver a session or a failure names stays listed when discovery has dropped it.
private fun withTargets(devices: List<TargetDevice>, snapshot: RemoteTargetSnapshot): List<TargetDevice> {
    val named = listOfNotNull(snapshot.target, snapshot.failedTarget?.takeIf { snapshot.error != null })
    val missing = named.filter { target -> devices.none { it.id == target.id } }.distinctBy { it.id }
    return devices + missing.map { TargetDevice(it.id, it.name) }
}

private fun statusOf(device: TargetDevice, input: OutputSheetInput): DeviceStatus {
    val snapshot = input.snapshot
    val onIt = snapshot.target?.id == device.id
    return when {
        onIt && snapshot.phase == TargetPhase.CONNECTED -> DeviceStatus.Connected
        onIt && snapshot.phase == TargetPhase.CONNECTING -> DeviceStatus.Connecting
        device.id == input.requestedId -> DeviceStatus.Connecting
        snapshot.error != null && snapshot.failedTarget?.id == device.id ->
            DeviceStatus.Failed(failureCause(snapshot.error, snapshot.errorCode))
        else -> DeviceStatus.Idle
    }
}
