package expo.modules.mpvplayer.nativeplayer

import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Choreographer
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.setValue
import expo.modules.mpvplayer.nativeplayer.engine.PlayerEngine
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class PlayerViewModel : PlayerChromeState(), PlayerEngine.Delegate {

    companion object {
        private const val TAG = "PlayerViewModel"
    }

    var speed by mutableDoubleStateOf(1.0)
        private set

    private val segmentsAndCountdown = SegmentsAndCountdown(this)

    private val syncHandler = Handler(Looper.getMainLooper())
    private val syncScheduler = SyncPlayCommandScheduler(
        nowMs = System::currentTimeMillis,
        schedule = { delay, task ->
            val runnable = Runnable { task() }
            syncHandler.postDelayed(runnable, delay)
            val cancel: () -> Unit = { syncHandler.removeCallbacks(runnable) }
            cancel
        },
        execute = { command, position ->
            if (isTearingDown || engine == null) false else {
                forceSyncSpeed()
                when (command.command) {
                    "Pause" -> {
                        pauseLocal()
                        // A matching throttled tick cannot prove the decoder paused at this target.
                        seekLocal(position)
                    }
                    "Seek" -> { pauseLocal(); seekLocal(position) }
                    "Unpause" -> {
                        // Every seek reports loading, and a slow exact one would send the group
                        // it just resumed back to waiting: a decoder already there is not seeked.
                        val current = engine?.currentPosition
                        if (current == null ||
                            abs(current - position) > PlayerConstants.SYNC_PLAY_UNPAUSE_SEEK_TOLERANCE_SEC
                        ) seekLocal(position)
                        playLocal()
                    }
                    "Stop" -> { pauseLocal(); onDismissRequested?.invoke("programmatic") }
                }
                true
            }
        }
    )

    fun updateSyncPlay(state: SyncPlayStateRecord?) {
        val active = state?.takeIf { it.groupId.isNotEmpty() }
        syncScheduler.updateIdentity(active?.groupId, active?.currentPlaylistItemId, active?.connected == true)
        val previous = syncPlay
        syncPlay = active
        // The media session offers Previous and Next from the group's queue, paused or not.
        if ((previous == null) != (active == null) ||
            previous?.hasPrevious != active?.hasPrevious ||
            previous?.hasNext != active?.hasNext
        ) onPlaybackStateSync?.invoke()
        if (active == null) {
            showSyncPlayQueue = false
        } else {
            forceSyncSpeed()
            segmentsAndCountdown.cancelCountdown()
            countdownRemaining = null
            showStillWatching = false
            activeSegment = null
            // Runs on every state push, and cancelSleepTimer() re-arms the auto-hide.
            if (sleepTimerMinutes != null) cancelSleepTimer()
            if (tvMenuRoute.any { it == TvMenuScreen.SPEED }) closeTvMenu()
        }
    }

    fun applySyncPlayCommand(command: SyncPlayCommandRecord, completion: (Boolean) -> Unit) {
        syncScheduler.submit(command.scheduled(), completion)
    }

    fun cancelSyncPlayCommands() = syncScheduler.cancel()

    private fun forceSyncSpeed() {
        isHoldSpeedActive = false
        speedBeforeHold = null
        speed = 1.0
        engine?.setSpeed(1.0)
    }

    fun syncPlayAction(action: String, details: Map<String, Any?> = emptyMap()) {
        val state = syncPlay ?: return
        if (isTearingDown || (!state.connected && action != "leave" && action != "suspend")) return
        emit?.invoke("onSyncPlayAction", mapOf(
            "action" to action,
            "positionSec" to (engine?.currentPosition ?: authoritativePosition),
            "playlistItemId" to state.currentPlaylistItemId
        ) + details)
    }

    fun openSyncPlayQueue() {
        if (!syncPlayActive) return
        showSyncPlayQueue = true
        autoHideJob?.cancel()
    }

    fun closeSyncPlayQueue() {
        showSyncPlayQueue = false
        syncPlayEntryMenu = null
        showControls()
        restoreTvControlsFocus()
    }

    // What onDismiss reports. Never written by the Choreographer or a scrub, unlike displayPosition.
    var authoritativePosition: Double = 0.0
        private set
    private var hasAuthoritativePosition = false
    // The decoder's completion reports didSeek=true, so JS persists the physical landing clock.
    private val pendingSeekReport = PendingSeekReport()
    private var speedBeforeHold: Double? = null
    private var currentItemId: String? = null
    private var isTearingDown = false
    private var wasPlayingBeforeScrub = false

    private var doubleTapFeedbackJob: Job? = null

    private var lastTickNanos: Long = 0L
    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            if (isTearingDown) return
            if (isPlaying && hasAuthoritativePosition && !isScrubbing && !isBuffering) {
                if (lastTickNanos != 0L) {
                    val deltaSec = (frameTimeNanos - lastTickNanos) / 1_000_000_000.0
                    val currentSpeed = if (isHoldSpeedActive) (uiOptions.holdToSpeedRate) else speed
                    val newPos = displayPosition + (deltaSec * currentSpeed)
                    if (duration > 0 && newPos <= duration) {
                        displayPosition = newPos
                        segmentsAndCountdown.check(newPos)
                    }
                }
                lastTickNanos = frameTimeNanos
                Choreographer.getInstance().postFrameCallback(this)
            } else {
                lastTickNanos = 0L
            }
        }
    }

    fun apply(config: PlayerPresentConfigRecord) {
        updateSyncPlay(config.syncPlay)
        val newItemId = config.metadata?.itemId
        if (newItemId == null || newItemId != currentItemId) {
            segmentsAndCountdown.countdownCanceled = false
            segmentsAndCountdown.countdownFired = false
            subtitleDelay = 0.0
            audioDelay = 0.0
            volumeBoostPercent = 100
            dialogueBoostEnabled = false
            monoAudioEnabled = false
            subtitleSearchStatus = "idle"
            subtitleSearchResults = emptyList()
            subtitleSearchError = null
            downloadingResultId = null
            subtitleSearchLanguage = config.ui.subtitleSearchDefaultLanguage
        }
        currentItemId = newItemId
        metadata = config.metadata
        sourceUrl = config.stream.url
        chapters = config.chapters.sortedBy { it.startSec }
        segments = config.segments
        nextEpisode = config.nextEpisode
        episodeList = config.episodeList
        subtitleMenu = config.tracks?.subtitles ?: emptyList()
        audioMenu = config.tracks?.audio ?: emptyList()
        qualityMenu = config.tracks?.quality ?: emptyList()
        trickplay = config.trickplay?.let { TrickplayProvider(it) }
        uiOptions = config.ui
        strings = PlayerStrings(config.ui.strings)
        subtitleScale = config.subtitleStyle?.scale ?: 1.0
        subtitleScaleMultiplier = config.subtitleStyle?.renderScaleMultiplier ?: 1.0
        subtitleScaleLocked = config.subtitleStyle?.scaleLocked ?: false
        subtitlesAtTop = config.subtitleStyle?.alignY == "top"
        subtitleMarginY = config.subtitleStyle?.marginY
        subtitleVideoWidth = config.stream.videoWidth ?: 0
        subtitleVideoHeight = config.stream.videoHeight ?: 0

        val startPos = config.stream.startPositionSec ?: 0.0
        authoritativePosition = startPos
        displayPosition = startPos
        hasAuthoritativePosition = false
        onMetadataSync?.invoke()
        onPlaybackStateSync?.invoke()
        showControls()
    }

    fun prepareForReload() {
        cancelSyncPlayCommands()
        pendingSeekReport.reset()
        isHoldSpeedActive = false
        speedBeforeHold = null
        isBuffering = true
        isReadyToSeek = false
        isScrubbing = false
        scrubPosition = 0.0
        duration = 0.0
        cacheSeconds = 0.0
        activeSegment = null
        segmentsAndCountdown.resetAutoSkip()
        segmentsAndCountdown.cancelCountdown()
        countdownRemaining = null
        showStillWatching = false
        showEpisodeList = false
        showSubtitleSearch = false
        downloadingResultId = null
        errorMessage = null
        seekFeedbackVisible = false
        showExitConfirmation = false
        tvMenuRoute = emptyList()
        hideSeekFeedback()
    }

    fun updateSegments(newSegments: List<MediaSegmentRecord>) {
        segments = newSegments
        // The skip modes travel with the segments: without the reset, a type just switched to
        // "auto" would never fire for the segment already under the playhead.
        segmentsAndCountdown.resetAutoSkip()
        segmentsAndCountdown.check(displayPosition)
    }

    fun updateNextEpisode(next: NextEpisodeRecord?) {
        nextEpisode = next
        segmentsAndCountdown.check(displayPosition)
        onPlaybackStateSync?.invoke()
    }

    fun updateChapters(newChapters: List<ChapterRecord>) {
        chapters = newChapters.sortedBy { it.startSec }
    }

    fun updateTrickplay(config: TrickplayRecord?) {
        trickplay = config?.let { TrickplayProvider(it) }
    }

    fun updateTrackMenus(menus: TrackMenusRecord) {
        subtitleMenu = menus.subtitles
        audioMenu = menus.audio
        qualityMenu = menus.quality
    }

    fun updateMetadata(newMetadata: MetadataRecord) {
        metadata = newMetadata
        onMetadataSync?.invoke()
    }

    fun updateEpisodeList(episodes: List<EpisodeListItemRecord>) {
        episodeList = episodes
    }

    fun updateSubtitleSearch(state: SubtitleSearchStateRecord) {
        subtitleSearchStatus = state.status
        subtitleSearchResults = state.results
        subtitleSearchError = state.errorMessage
        if (state.status == "applied" || state.status == "idle" || state.status == "error") {
            downloadingResultId = null
        }
    }

    fun play() {
        if (syncPlayActive) { syncPlayAction("play"); return }
        playLocal()
    }

    fun playLocal() {
        engine?.play()
    }

    fun pause() {
        if (syncPlayActive) { syncPlayAction("pause"); return }
        pauseLocal()
    }

    fun pauseLocal() {
        engine?.pause()
    }

    fun togglePlayPause() {
        haptic()
        if (isPlaying) pause() else play()
        scheduleAutoHide()
    }

    fun seekTo(positionSec: Double) {
        if (syncPlayActive) {
            val target = max(0.0, if (duration > 0) min(positionSec, duration) else positionSec)
            syncPlayAction("seek", mapOf("positionSec" to target))
            scheduleAutoHide()
            return
        }
        seekLocal(positionSec)
    }

    fun seekLocal(positionSec: Double, trackOnly: Boolean = !syncPlayActive) {
        val clamped = max(0.0, if (duration > 0) min(positionSec, duration) else positionSec)
        val requestId = pendingSeekReport.request(clamped)
        if (trackOnly) {
            displayPosition = clamped
            authoritativePosition = clamped
        }
        engine?.seekToTracked(clamped, exact = syncPlayActive, requestId = requestId)
        onPlaybackStateSync?.invoke()
        // At teardown JS takes the later of its tracked position and authoritativePosition, so a
        // backward seek must lower the tracked one now. trackingOnly keeps this tick out of the
        // reports: mpv may still snap to a keyframe, so the report rides the next real tick.
        if (trackOnly && !isTearingDown) {
            emit?.invoke("onProgress", mapOf(
                "position" to clamped,
                "duration" to duration,
                "progress" to if (duration > 0) clamped / duration else 0.0,
                "cacheSeconds" to cacheSeconds,
                "trackingOnly" to true
            ))
        }
        scheduleAutoHide()
    }

    fun seekBy(seconds: Double) {
        val target = max(0.0, displayPosition + seconds)
        seekTo(target)
    }

    fun doubleTapSeek(forward: Boolean) {
        if (!uiOptions.doubleTapToSeekEnabled) return
        surfaceSkip(forward)
    }

    /** One skip, for a double tap or a sideways swipe. */
    fun surfaceSkip(forward: Boolean) {
        val delta = if (forward) uiOptions.seekForwardSec else -uiOptions.seekBackwardSec
        seekBy(delta)
        doubleTapSeekForward = forward
        doubleTapFeedbackJob?.cancel()
        doubleTapFeedbackJob = scope.launch {
            delay(700L)
            doubleTapSeekForward = null
        }
    }

    @JvmName("applySpeed")
    fun setSpeed(newSpeed: Double) {
        // Before SyncPlay's own rule: an engine that cannot change speed gets no speed at all.
        if (!capabilities.speed) return
        if (syncPlayActive) { forceSyncSpeed(); return }
        speed = newSpeed
        engine?.setSpeed(newSpeed)
        emit?.invoke("onSpeedChange", mapOf("speed" to newSpeed))
        onPlaybackStateSync?.invoke()
        scheduleAutoHide()
    }

    fun startHoldSpeed() {
        if (!capabilities.speed || syncPlayActive || !uiOptions.holdToSpeedEnabled || isHoldSpeedActive || isScrubbing) return
        haptic()
        speedBeforeHold = speed
        isHoldSpeedActive = true
        engine?.setSpeed(uiOptions.holdToSpeedRate)
    }

    fun stopHoldSpeed() {
        if (!isHoldSpeedActive) return
        isHoldSpeedActive = false
        val original = speedBeforeHold ?: 1.0
        speedBeforeHold = null
        engine?.setSpeed(original)
    }

    fun startScrubbing() {
        wasPlayingBeforeScrub = isPlaying
        if (isPlaying && !syncPlayActive) engine?.pause()
        isScrubbing = true
        scrubPosition = displayPosition
        scheduleAutoHide(PlayerConstants.MENU_AUTO_HIDE_DELAY_MS)
    }

    fun updateScrub(targetPosition: Double) {
        val clamped = max(0.0, targetPosition)
        scrubPosition = clamped
        if (!syncPlayActive) displayPosition = clamped
        scheduleAutoHide(PlayerConstants.MENU_AUTO_HIDE_DELAY_MS)
    }

    fun finishScrubbing(targetPosition: Double) {
        isScrubbing = false
        seekTo(max(0.0, targetPosition))
        resumeAfterScrub()
    }

    fun beginScrub() {
        if (isScrubbing) return
        wasPlayingBeforeScrub = isPlaying
        if (isPlaying && !syncPlayActive) engine?.pause()
        isScrubbing = true
        scrubPosition = displayPosition
        autoHideJob?.cancel()
    }

    fun nudgeScrub(deltaSec: Double) {
        val maxDuration = if (duration > 0) duration else Double.MAX_VALUE
        val newPos = (scrubPosition + deltaSec).coerceIn(0.0, maxDuration)
        scrubPosition = newPos
    }

    fun commitScrub() {
        if (!isScrubbing) return
        isScrubbing = false
        seekTo(scrubPosition)
        resumeAfterScrub()
    }

    fun commitScrubAndPlay() {
        if (!isScrubbing) return
        isScrubbing = false
        seekTo(scrubPosition)
        play()
        scheduleAutoHide()
    }

    fun cancelScrub() {
        if (!isScrubbing) return
        isScrubbing = false
        resumeAfterScrub()
    }

    private fun resumeAfterScrub() {
        if (wasPlayingBeforeScrub && !syncPlayActive) {
            engine?.play()
        }
        scheduleAutoHide()
    }

    fun currentChapterIndex(): Int {
        if (chapters.isEmpty()) return -1
        val pos = if (isScrubbing) scrubPosition else displayPosition
        for (i in chapters.indices.reversed()) {
            if (pos >= chapters[i].startSec) {
                return i
            }
        }
        return -1
    }

    fun chapterName(at: Double = displayPosition): String? {
        if (chapters.isEmpty()) return null
        for (i in chapters.indices.reversed()) {
            if (at >= chapters[i].startSec) {
                return chapters[i].name ?: "${i + 1}"
            }
        }
        return null
    }

    fun goToNextChapter() {
        val currentIndex = currentChapterIndex()
        val nextIndex = currentIndex + 1
        if (nextIndex in chapters.indices) {
            seekTo(chapters[nextIndex].startSec)
        }
    }

    fun goToPreviousChapter() {
        val currentIndex = currentChapterIndex()
        if (currentIndex < 0) return
        val currentChapter = chapters[currentIndex]
        val timeInChapter = displayPosition - currentChapter.startSec
        if (timeInChapter > PlayerConstants.CHAPTER_RESTART_THRESHOLD_SEC || currentIndex == 0) {
            seekTo(currentChapter.startSec)
        } else {
            val prevIndex = currentIndex - 1
            if (prevIndex in chapters.indices) {
                seekTo(chapters[prevIndex].startSec)
            }
        }
    }

    fun skipActiveSegment() {
        val segment = activeSegment ?: return
        haptic()
        segmentsAndCountdown.skip(segment, automatic = false)
    }

    fun skipLabel(type: String): String = segmentSkipLabel(type, strings)

    fun showNotice(text: String) = segmentsAndCountdown.showNotice(text)

    /** Before an episode change, so the countdown cannot fire a second advance while it loads. */
    fun disarmCountdownForEpisodeChange() = segmentsAndCountdown.disarm()

    fun playNextEpisode() {
        if (syncPlayActive) { if (syncPlay?.hasNext == true) syncPlayAction("next"); return }
        haptic()
        disarmCountdownForEpisodeChange()
        segmentsAndCountdown.fire(reason = "userTap")
    }

    fun playNextEpisodeNow() = playNextEpisode()

    fun playPreviousEpisode() {
        if (syncPlayActive) { if (syncPlay?.hasPrevious == true) syncPlayAction("previous"); return }
        haptic()
        disarmCountdownForEpisodeChange()
        emit?.invoke("onPreviousEpisodeRequested", mapOf(
            "positionSec" to displayPosition
        ))
    }

    fun cancelNextEpisodeCountdown() {
        haptic()
        disarmCountdownForEpisodeChange()
    }

    fun continueWatchingFromStillWatching() {
        showStillWatching = false
        segmentsAndCountdown.fire(reason = "userTap")
    }

    fun requestExitConfirmation() {
        segmentsAndCountdown.cancelCountdown()
        if (!uiOptions.confirmExitEnabled) {
            confirmExit()
            return
        }
        showExitConfirmation = true
    }

    fun selectEpisode(itemId: String) {
        haptic()
        disarmCountdownForEpisodeChange()
        emit?.invoke("onEpisodeSelected", mapOf(
            "itemId" to itemId,
            "positionSec" to displayPosition
        ))
        showEpisodeList = false
    }

    fun willTeardown() {
        isTearingDown = true
        cancelSyncPlayCommands()
        scope.cancel()
    }

    override fun onPositionChanged(position: Double, duration: Double, cacheSeconds: Double) {
        reportPosition(position, duration, cacheSeconds, requestId = null)
    }

    override fun onSeekCompleted(requestId: Long, position: Double, duration: Double, cacheSeconds: Double) {
        if (!pendingSeekReport.acceptCompletion(requestId, position)) return
        reportPosition(position, duration, cacheSeconds, requestId)
    }

    private fun reportPosition(position: Double, duration: Double, cacheSeconds: Double, requestId: Long?) {
        // renderer.stop() zeroes its position, and a tick posted before it still delivers that 0
        // while teardown awaits its stop report.
        if (isTearingDown) return
        authoritativePosition = position
        if (this.duration != duration) {
            this.duration = duration
            onMetadataSync?.invoke()
        }
        this.cacheSeconds = cacheSeconds
        hasAuthoritativePosition = true

        if (!isScrubbing) {
            displayPosition = position
        }
        onPositionSync?.invoke()

        val didSeek = requestId != null

        emit?.invoke("onProgress", mapOf(
            "position" to position,
            "duration" to duration,
            "progress" to if (duration > 0) (position / duration) else 0.0,
            "cacheSeconds" to cacheSeconds,
            "didSeek" to didSeek
        ))

        // After the emit: an auto-skip seeks from here, and this pre-skip tick must not consume
        // the skip's seek report.
        if (!isScrubbing) {
            segmentsAndCountdown.check(position)
        }
    }

    private fun emitPlaybackState() {
        emit?.invoke("onPlaybackStateChange", mapOf(
            "isPaused" to !isPlaying,
            "isPlaying" to isPlaying,
            "isLoading" to isBuffering,
            "isReadyToSeek" to isReadyToSeek
        ))
    }

    override fun onPauseChanged(isPaused: Boolean) {
        if (isTearingDown) return
        val playing = !isPaused
        isPlaying = playing
        if (playing) {
            Choreographer.getInstance().postFrameCallback(frameCallback)
            scheduleAutoHide()
        } else {
            autoHideJob?.cancel()
        }
        onPlaybackStateSync?.invoke()
        emitPlaybackState()
    }

    override fun onLoadingChanged(isLoading: Boolean) {
        if (isTearingDown) return
        isBuffering = isLoading
        onPlaybackStateSync?.invoke()
        emitPlaybackState()
    }

    override fun onReadyToSeek() {
        if (isTearingDown) return
        isReadyToSeek = true
        onPlaybackStateSync?.invoke()
        emitPlaybackState()
    }

    override fun onTracksReady() {
        // A swap's FILE_LOADED can post this after willTeardown().
        if (isTearingDown) return
        emit?.invoke("onTracksReady", emptyMap())
    }

    override fun onError(message: String) {
        if (isTearingDown) return
        errorMessage = message
        emit?.invoke("onError", mapOf("error" to message))
    }

    override fun onVideoDimensionsChanged(width: Int, height: Int) {
        Log.i(TAG, "Video dimensions changed: ${width}x${height}")
        subtitleVideoWidth = width
        subtitleVideoHeight = height
        applySubtitleGeometry()
    }

    override fun onChaptersChanged(chapters: List<Map<String, Any>>) {
        this.chapters = chapters.map {
            ChapterRecord().apply {
                name = it["name"] as? String
                startSec = (it["startSec"] as? Double) ?: 0.0
            }
        }.sortedBy { it.startSec }
    }

    override fun onHDRModeDetected(isHdr: Boolean, fps: Double) {
        onHDRModeDetected?.invoke(isHdr, fps)
    }

    override fun onPlaybackEnded() {
        if (isTearingDown) return
        if (syncPlayActive) {
            syncPlayAction("ended")
            return
        }
        val next = nextEpisode
        if (next != null && next.countdownSeconds > 0 && !segmentsAndCountdown.countdownCanceled) {
            segmentsAndCountdown.cancelCountdown()
            segmentsAndCountdown.fire(reason = "countdown")
        } else if (next?.stillWatchingRequired == true) {
            isPlaying = false
            showStillWatching = true
            onPlaybackStateSync?.invoke()
        } else {
            emit?.invoke("onPlaybackEnded", mapOf("positionSec" to displayPosition))
            onDismissRequested?.invoke("playbackEnded")
        }
    }
}
