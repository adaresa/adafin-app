package expo.modules.mpvplayer.nativeplayer.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroidSize
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import expo.modules.mpvplayer.nativeplayer.PlayerConstants
import expo.modules.mpvplayer.nativeplayer.PlayerViewModel
import kotlin.math.abs

private enum class DragAxis { HORIZONTAL, VERTICAL }

/** Whether a touch at [y] began in an edge strip left to the system ([PlayerConstants.EDGE_DRAG_DEAD_ZONE_DP]). */
internal fun startsAtScreenEdge(y: Float, height: Float, edgePx: Float): Boolean =
    y < edgePx || y >= height - edgePx

/**
 * Whether a sideways swipe skips forward or back, or null for none. One from a side edge is the
 * system's back gesture, and a short one nothing at all.
 */
internal fun swipeSkipsForward(startX: Float, width: Float, travel: Float, edgePx: Float, minTravelPx: Float): Boolean? =
    if (startX < edgePx || startX >= width - edgePx || abs(travel) < minTravelPx) null else travel > 0

@Composable
fun GesturePlane(
    viewModel: PlayerViewModel,
    modifier: Modifier = Modifier
) {
    val density = LocalDensity.current
    val verticalTravelPx = with(density) { PlayerConstants.VERTICAL_DRAG_RANGE_DP.dp.toPx() }
    val edgeDeadZonePx = with(density) { PlayerConstants.EDGE_DRAG_DEAD_ZONE_DP.dp.toPx() }

    val swipeMinTravelPx = with(density) { PlayerConstants.SWIPE_SKIP_MIN_TRAVEL_DP.dp.toPx() }

    var dragAxis by remember { mutableStateOf<DragAxis?>(null) }
    var dragOnLeftHalf by remember { mutableStateOf(false) }
    var dragStartLevel by remember { mutableStateOf(0f) }
    var dragSuppressed by remember { mutableStateOf(false) }
    var pinchFlipped by remember { mutableStateOf(false) }

    Box(
        modifier = modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                detectTapGestures(
                    onTap = {
                        viewModel.toggleControls()
                    },
                    onDoubleTap = { offset ->
                        if (viewModel.uiOptions.doubleTapToSeekEnabled && !viewModel.controlsLocked) {
                            val isRightHalf = offset.x >= (size.width / 2)
                            viewModel.doubleTapSeek(forward = isRightHalf)
                        } else {
                            viewModel.toggleControls()
                        }
                    },
                    onLongPress = {
                        if (!viewModel.controlsLocked && viewModel.uiOptions.holdToSpeedEnabled) {
                            viewModel.startHoldSpeed()
                        }
                    }
                )
            }
            .pointerInput(viewModel.isHoldSpeedActive) {
                // When hold-to-speed is engaged, release on pointer lift
                if (viewModel.isHoldSpeedActive) {
                    awaitPointerEventScope {
                        while (true) {
                            val event = awaitPointerEvent()
                            if (event.changes.all { !it.pressed }) {
                                viewModel.stopHoldSpeed()
                                break
                            }
                        }
                    }
                }
            }
            .pointerInput(verticalTravelPx, edgeDeadZonePx, swipeMinTravelPx, viewModel.controlsLocked) {
                if (viewModel.controlsLocked) return@pointerInput

                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val width = size.width.toFloat()
                    val height = size.height.toFloat()
                    val startedAtEdge = startsAtScreenEdge(down.position.y, height, edgeDeadZonePx)

                    dragAxis = null
                    dragOnLeftHalf = down.position.x < (width / 2)
                    dragStartLevel = if (dragOnLeftHalf) {
                        viewModel.brightnessController?.brightness ?: 0.5f
                    } else {
                        viewModel.volumeController?.volume ?: 0.5f
                    }
                    dragSuppressed = false
                    pinchFlipped = false

                    var totalPanX = 0f
                    var totalPanY = 0f
                    var accumulatedZoom = 1f

                    do {
                        val event = awaitPointerEvent()
                        val pointers = event.changes

                        if (pointers.size >= 2 && viewModel.uiOptions.pinchToZoomEnabled && viewModel.capabilities.zoom) {
                            dragSuppressed = true
                            val zoomChange = event.calculateZoom()
                            accumulatedZoom *= zoomChange

                            if (!pinchFlipped) {
                                if (accumulatedZoom > PlayerConstants.PINCH_ZOOM_IN_THRESHOLD && !viewModel.isZoomedToFill) {
                                    viewModel.toggleZoomToFill()
                                    pinchFlipped = true
                                } else if (accumulatedZoom < PlayerConstants.PINCH_ZOOM_OUT_THRESHOLD && viewModel.isZoomedToFill) {
                                    viewModel.toggleZoomToFill()
                                    pinchFlipped = true
                                }
                            }
                            pointers.forEach { it.consume() }
                            continue
                        }

                        if (dragSuppressed || viewModel.isHoldSpeedActive) {
                            pointers.forEach { it.consume() }
                            continue
                        }

                        // An edge swipe is the system's; a tap there still toggles the controls.
                        if (startedAtEdge) continue

                        val pan = event.calculatePan()
                        totalPanX += pan.x
                        totalPanY += pan.y

                        if (dragAxis == null) {
                            if (abs(totalPanX) > 15f || abs(totalPanY) > 15f) {
                                dragAxis = if (abs(totalPanX) > abs(totalPanY)) {
                                    DragAxis.HORIZONTAL
                                } else {
                                    DragAxis.VERTICAL
                                }
                                // A switched-off gesture does nothing until the finger lifts.
                                val options = viewModel.uiOptions
                                val allowed = when {
                                    dragAxis == DragAxis.HORIZONTAL -> options.horizontalSwipeSeekEnabled
                                    dragOnLeftHalf -> options.brightnessSwipeEnabled
                                    else -> options.volumeSwipeEnabled
                                }
                                if (!allowed) {
                                    dragAxis = null
                                    dragSuppressed = true
                                } else if (dragAxis == DragAxis.VERTICAL) {
                                    if (dragOnLeftHalf) {
                                        // An engine with no screen here leaves no brightness to drive.
                                        if (viewModel.capabilities.brightness) {
                                            viewModel.brightnessController?.isUserInteracting = true
                                            viewModel.revealBrightnessSliderTransiently()
                                        }
                                    } else {
                                        viewModel.volumeController?.isUserInteracting = true
                                        viewModel.revealVolumeSliderTransiently()
                                    }
                                }
                            }
                        }

                        when (dragAxis) {
                            DragAxis.HORIZONTAL -> {
                                // Skips once, when the finger lifts.
                                pointers.forEach { it.consume() }
                            }
                            DragAxis.VERTICAL -> {
                                val deltaFraction = -(totalPanY / verticalTravelPx)
                                val newLevel = (dragStartLevel + deltaFraction).coerceIn(0.0f, 1.0f)
                                if (dragOnLeftHalf) {
                                    if (viewModel.capabilities.brightness) {
                                        viewModel.brightnessController?.setBrightness(newLevel)
                                        viewModel.revealBrightnessSliderTransiently()
                                    }
                                } else {
                                    viewModel.volumeController?.setVolume(newLevel)
                                    viewModel.revealVolumeSliderTransiently()
                                }
                                pointers.forEach { it.consume() }
                            }
                            null -> {}
                        }

                    } while (event.changes.any { it.pressed })

                    // A second finger made it a pinch: no skip on top of the zoom.
                    if (dragAxis == DragAxis.HORIZONTAL && !dragSuppressed) {
                        swipeSkipsForward(down.position.x, width, totalPanX, edgeDeadZonePx, swipeMinTravelPx)
                            ?.let { viewModel.surfaceSkip(it) }
                    } else if (dragAxis == DragAxis.VERTICAL) {
                        viewModel.brightnessController?.isUserInteracting = false
                        viewModel.volumeController?.isUserInteracting = false
                    }
                    if (viewModel.isHoldSpeedActive) {
                        viewModel.stopHoldSpeed()
                    }
                }
            }
    )
}
