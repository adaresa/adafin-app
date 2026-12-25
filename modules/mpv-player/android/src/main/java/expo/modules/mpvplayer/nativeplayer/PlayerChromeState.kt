package expo.modules.mpvplayer.nativeplayer

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import expo.modules.mpvplayer.nativeplayer.engine.ChromeEngine
import expo.modules.mpvplayer.nativeplayer.engine.RenderingEngine
import expo.modules.mpvplayer.nativeplayer.engine.isRemote
import expo.modules.mpvplayer.nativeplayer.engine.technicalInfoOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.min
import kotlin.math.roundToInt

internal fun calculateSubtitleScale(
    baseScale: Double,
    multiplier: Double,
    videoWidth: Int,
    videoHeight: Int,
    surfaceWidth: Int,
    surfaceHeight: Int
): Double {
    val scaled = baseScale * multiplier
    if (videoWidth <= 0 || videoHeight <= 0 || surfaceWidth <= 0 || surfaceHeight <= 0) {
        return scaled
    }

    val widthScale = surfaceWidth.toDouble() / videoWidth
    val heightScale = surfaceHeight.toDouble() / videoHeight
    val containScale = min(widthScale, heightScale)
    val boost = if (containScale < 1) min(1 / containScale, 3.0) else 1.0
    return (scaled * boost * 100).roundToInt() / 100.0
}

/**
 * The chrome's Compose state, the timers that show and hide it, and the track and audio settings it
 * hands the engine. PlayerViewModel adds transport, SyncPlay, segments and the engine's reports.
 */
abstract class PlayerChromeState {

    var engine: ChromeEngine? = null

    private val rendering: RenderingEngine?
        get() = engine as? RenderingEngine
    var emit: ((String, Map<String, Any?>) -> Unit)? = null
    var onDismissRequested: ((String) -> Unit)? = null
    var onHDRModeDetected: ((Boolean, Double) -> Unit)? = null
    var onHapticRequested: (() -> Unit)? = null
    var onPlaybackStateSync: (() -> Unit)? = null
    var onMetadataSync: (() -> Unit)? = null
    var onPositionSync: (() -> Unit)? = null

    /** False on the Media3 engine: the UI hides the rows that are mpv-only no-ops there. */
    var isMpvEngine by mutableStateOf(true)

    var capabilities by mutableStateOf(
        ChromeCapabilities.of(isRemote = false, pictureInPictureSupported = false, canChangeSpeed = true)
    )
        private set

    /** Only the session knows whether the device floats a picture; the rest comes from the engine. */
    fun applyCapabilities(pictureInPictureSupported: Boolean) {
        val held = engine
        capabilities = ChromeCapabilities.of(
            isRemote = held?.isRemote ?: false,
            pictureInPictureSupported = pictureInPictureSupported,
            canChangeSpeed = held?.canChangeSpeed ?: true,
        )
    }

    internal val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    var isPlaying by mutableStateOf(false)
    var isBuffering by mutableStateOf(true)
    var isReadyToSeek by mutableStateOf(false)
    var duration by mutableDoubleStateOf(0.0)
    var displayPosition by mutableDoubleStateOf(0.0)
    var cacheSeconds by mutableDoubleStateOf(0.0)

    /** The engine's own mute: it belongs to the session, so it survives a stream swap. */
    var isMuted by mutableStateOf(false)
        private set

    /** The only mute path on a TV, where the volume belongs to the display or the receiver. */
    fun toggleMute() {
        isMuted = !isMuted
        engine?.setMute(isMuted)
        haptic()
        emit?.invoke("onMuteStateChanged", mapOf(
            "muted" to isMuted,
            "positionSec" to displayPosition
        ))
    }

    var errorMessage by mutableStateOf<String?>(null)
    var isZoomedToFill by mutableStateOf(false)
    var subtitleScale by mutableDoubleStateOf(1.0)
        protected set
    var subtitleScaleLocked by mutableStateOf(false)
        protected set
    var subtitleDelay by mutableDoubleStateOf(0.0)
        protected set
    var audioDelay by mutableDoubleStateOf(0.0)
        protected set
    var volumeBoostPercent by mutableIntStateOf(100)
        protected set
    var dialogueBoostEnabled by mutableStateOf(false)
    var monoAudioEnabled by mutableStateOf(false)

    var controlsVisible by mutableStateOf(true)
    var isScrubbing by mutableStateOf(false)
    var scrubPosition by mutableDoubleStateOf(0.0)
    var showTechnicalInfo by mutableStateOf(false)
    var showEpisodeList by mutableStateOf(false)
    var showSubtitleSearch by mutableStateOf(false)
    var seekFeedbackVisible by mutableStateOf(false)
    var showExitConfirmation by mutableStateOf(false)
    var tvMenuRoute by mutableStateOf<List<TvMenuScreen>>(emptyList())

    var metadata by mutableStateOf<MetadataRecord?>(null)
    var sourceUrl: String = ""
    var chapters by mutableStateOf<List<ChapterRecord>>(emptyList())
    var segments by mutableStateOf<List<MediaSegmentRecord>>(emptyList())
    var activeSegment by mutableStateOf<MediaSegmentRecord?>(null)
    var skippedSegmentNotice by mutableStateOf<String?>(null)
    var nextEpisode by mutableStateOf<NextEpisodeRecord?>(null)
    var countdownRemaining by mutableStateOf<Double?>(null)
    var showStillWatching by mutableStateOf(false)
    var subtitleMenu by mutableStateOf<List<TrackMenuItemRecord>>(emptyList())
    var audioMenu by mutableStateOf<List<TrackMenuItemRecord>>(emptyList())
    var qualityMenu by mutableStateOf<List<TrackMenuItemRecord>>(emptyList())

    var subtitleSearchStatus by mutableStateOf("idle")
    var subtitleSearchResults by mutableStateOf<List<SubtitleSearchResultRecord>>(emptyList())
    var subtitleSearchError by mutableStateOf<String?>(null)
    var subtitleSearchLanguage by mutableStateOf("eng")
    var downloadingResultId by mutableStateOf<String?>(null)
    var episodeList by mutableStateOf<List<EpisodeListItemRecord>>(emptyList())
    var trickplay by mutableStateOf<TrickplayProvider?>(null)

    var uiOptions by mutableStateOf(UIOptionsRecord())
    var strings by mutableStateOf(PlayerStrings(emptyMap()))

    var syncPlay by mutableStateOf<SyncPlayStateRecord?>(null)
        protected set
    var showSyncPlayQueue by mutableStateOf(false)
    var syncPlayEntryMenu by mutableStateOf<String?>(null)
    val syncPlayActive: Boolean get() = syncPlay != null
    fun syncStr(key: String, fallback: String): String = syncPlay?.strings?.get(key) ?: fallback

    fun str(key: String, fallback: String? = null): String = strings.get(key, fallback)

    protected var subtitleScaleMultiplier = 1.0
    protected var subtitleMarginY: Int? = null
    protected var subtitleVideoWidth = 0
    protected var subtitleVideoHeight = 0
    private var subtitleSurfaceWidth = 0
    private var subtitleSurfaceHeight = 0

    protected var autoHideJob: Job? = null
    private var seekFeedbackJob: Job? = null

    fun showControls() {
        controlsVisible = true
        scheduleAutoHide()
    }

    /**
     * TV: a focused composable that unmounts takes Compose focus with it and the remote goes dead.
     * Bump this to have TvControlsRow re-grab its default focus.
     */
    var tvControlsFocusRestoreTick by mutableStateOf(0)
        private set

    fun restoreTvControlsFocus() {
        showControls()
        tvControlsFocusRestoreTick++
    }

    fun scheduleAutoHide(delayMs: Long = PlayerConstants.AUTO_HIDE_DELAY_MS) {
        autoHideJob?.cancel()
        autoHideJob = scope.launch {
            delay(delayMs)
            if (canAutoHide()) {
                controlsVisible = false
            } else {
                scheduleAutoHide()
            }
        }
    }

    fun menuInteractionStarted() {
        scheduleAutoHide(PlayerConstants.MENU_AUTO_HIDE_DELAY_MS)
    }

    private fun canAutoHide(): Boolean {
        return isPlaying && !isScrubbing && !isBuffering && !showSyncPlayQueue && !showEpisodeList && !showTechnicalInfo && !showSubtitleSearch && tvMenuRoute.isEmpty() && !showExitConfirmation && errorMessage == null
    }

    fun flashSeekFeedback() {
        seekFeedbackVisible = true
        seekFeedbackJob?.cancel()
        seekFeedbackJob = scope.launch {
            delay(PlayerConstants.TV_SEEK_FEEDBACK_DURATION_MS)
            seekFeedbackVisible = false
        }
    }

    fun hideSeekFeedback() {
        seekFeedbackJob?.cancel()
        seekFeedbackVisible = false
    }

    fun toggleZoomToFill() {
        if (!capabilities.zoom) return
        haptic()
        isZoomedToFill = !isZoomedToFill
        applyZoomState()
        scheduleAutoHide()
    }

    fun applyZoomState() {
        rendering?.setZoomedToFill(isZoomedToFill)
    }

    fun technicalInfo(): Map<String, Any> = technicalInfoOf(engine)

    fun updateSubtitleGeometry(width: Int, height: Int) {
        subtitleSurfaceWidth = width
        subtitleSurfaceHeight = height
        applySubtitleGeometry()
    }

    fun applySubtitleGeometry() {
        subtitleMarginY?.let { margin ->
            rendering?.setSubtitleMarginY(margin)
        }
        rendering?.setSubtitleScale(
            if (isMpvEngine) {
                calculateSubtitleScale(
                    baseScale = subtitleScale,
                    multiplier = subtitleScaleMultiplier,
                    videoWidth = subtitleVideoWidth,
                    videoHeight = subtitleVideoHeight,
                    surfaceWidth = subtitleSurfaceWidth,
                    surfaceHeight = subtitleSurfaceHeight
                )
            } else {
                subtitleScale * subtitleScaleMultiplier
            }
        )
    }

    @JvmName("applySubtitleScale")
    fun setSubtitleScale(scale: Double) {
        if (subtitleScaleLocked) return
        subtitleScale = scale.coerceIn(0.1, 3.0)
        applySubtitleGeometry()
        emit?.invoke("onSubtitleScaleChange", mapOf("scale" to subtitleScale))
        scheduleAutoHide()
    }

    @JvmName("applySubtitleDelay")
    fun setSubtitleDelay(seconds: Double) {
        subtitleDelay = seconds
        rendering?.setSubtitleDelay(seconds)
        scheduleAutoHide()
    }

    @JvmName("applyAudioDelay")
    fun setAudioDelay(seconds: Double) {
        audioDelay = seconds
        engine?.setAudioDelay(seconds)
        scheduleAutoHide()
    }

    @JvmName("applyVolumeBoost")
    fun setVolumeBoost(percent: Int) {
        volumeBoostPercent = percent
        engine?.setVolumeBoost(percent)
        scheduleAutoHide()
    }

    fun toggleDialogueBoost() {
        dialogueBoostEnabled = !dialogueBoostEnabled
        engine?.setDialogueBoost(dialogueBoostEnabled)
        scheduleAutoHide()
    }

    fun toggleMonoAudio() {
        monoAudioEnabled = !monoAudioEnabled
        engine?.setMonoDownmix(monoAudioEnabled)
        scheduleAutoHide()
    }

    fun selectSubtitle(item: TrackMenuItemRecord) {
        requestTrack("subtitle", item)
        if (!item.requiresReload) subtitleMenu = subtitleMenu.selecting(item)
        scheduleAutoHide()
    }

    fun selectAudio(item: TrackMenuItemRecord) {
        requestTrack("audio", item)
        if (!item.requiresReload) audioMenu = audioMenu.selecting(item)
        scheduleAutoHide()
    }

    private fun requestTrack(kind: String, item: TrackMenuItemRecord) {
        haptic()
        emit?.invoke("onTrackSelectionRequested", mapOf(
            "kind" to kind,
            "jellyfinIndex" to item.jellyfinIndex,
            "positionSec" to displayPosition
        ))
    }

    fun selectQuality(item: TrackMenuItemRecord) {
        haptic()
        emit?.invoke("onQualitySelected", mapOf(
            "bitrateValue" to item.jellyfinIndex,
            "positionSec" to displayPosition
        ))
        scheduleAutoHide()
    }

    fun close() {
        onDismissRequested?.invoke("closeButton")
    }

    fun openTvMenu(screen: TvMenuScreen) {
        if (syncPlayActive && screen == TvMenuScreen.SPEED) return
        tvMenuRoute = listOf(screen)
        menuInteractionStarted()
    }

    fun pushTvMenu(screen: TvMenuScreen) {
        tvMenuRoute = tvMenuRoute + screen
        menuInteractionStarted()
    }

    fun popTvMenu(): Boolean {
        if (tvMenuRoute.isNotEmpty()) {
            tvMenuRoute = tvMenuRoute.dropLast(1)
            if (tvMenuRoute.isNotEmpty()) {
                menuInteractionStarted()
            } else {
                scheduleAutoHide()
            }
            return true
        }
        return false
    }

    fun closeTvMenu() {
        tvMenuRoute = emptyList()
        scheduleAutoHide()
    }

    fun dismissExitConfirmation() {
        showExitConfirmation = false
    }

    fun confirmExit() {
        showExitConfirmation = false
        onDismissRequested?.invoke("closeButton")
    }

    fun openSubtitleSearch() {
        showSubtitleSearch = true
        emit?.invoke("onSubtitleSearchRequested", mapOf("language" to subtitleSearchLanguage))
        scheduleAutoHide(PlayerConstants.MENU_AUTO_HIDE_DELAY_MS)
    }

    fun closeSubtitleSearch() {
        showSubtitleSearch = false
        scheduleAutoHide()
    }

    fun searchSubtitles(language: String) {
        subtitleSearchLanguage = language
        subtitleSearchStatus = "searching"
        emit?.invoke("onSubtitleSearchRequested", mapOf("language" to language))
    }

    fun downloadSubtitle(resultId: String) {
        downloadingResultId = resultId
        subtitleSearchStatus = "downloading"
        emit?.invoke("onSubtitleDownloadRequested", mapOf(
            "resultId" to resultId,
            "positionSec" to displayPosition
        ))
    }

    fun haptic() {
        if (uiOptions.hapticsEnabled) {
            onHapticRequested?.invoke()
        }
    }

    private fun List<TrackMenuItemRecord>.selecting(item: TrackMenuItemRecord) = map { orig ->
        TrackMenuItemRecord().apply {
            label = orig.label
            jellyfinIndex = orig.jellyfinIndex
            selected = orig.jellyfinIndex == item.jellyfinIndex
            requiresReload = orig.requiresReload
        }
    }
}
