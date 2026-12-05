package expo.modules.mpvplayer.nativeplayer

import android.os.SystemClock
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.max

/** The view model's media segments (skip pill, auto-skip, "… skipped" notice) and next-episode countdown. */
internal class SegmentsAndCountdown(private val vm: PlayerViewModel) {

    private companion object {
        // A transcode is not seekable at once: an auto-skip into it too early stalls at 0:00.
        const val AUTO_SKIP_ARM_DELAY_MS = 1_500L
        const val SKIPPED_NOTICE_MS = 3_000L
    }

    /** One automatic skip per segment: re-entering it must not seek again. */
    private val autoSkippedSegmentIds = mutableSetOf<String>()
    private var autoSkipStableSince: Long? = null
    private var noticeJob: Job? = null
    private var countdownJob: Job? = null
    var countdownCanceled = false
    var countdownFired = false

    fun check(pos: Double) {
        if (vm.syncPlayActive) return
        // The list arrives in priority order (Commercial > Recap > Intro > Preview > Outro).
        val matched = vm.segments.firstOrNull { pos >= it.startSec && pos < it.endSec }
        vm.activeSegment = matched

        // Once per segment, and only after playback has been stable for a moment AND the renderer
        // can seek: a transcode can still be catching up when the fixed delay alone has passed.
        if (vm.isPlaying && vm.isReadyToSeek && !vm.isBuffering && !vm.isScrubbing) {
            if (autoSkipStableSince == null) autoSkipStableSince = SystemClock.elapsedRealtime()
        } else {
            autoSkipStableSince = null
        }
        val armed = autoSkipStableSince?.let {
            SystemClock.elapsedRealtime() - it >= AUTO_SKIP_ARM_DELAY_MS
        } ?: false

        if (armed && matched != null && matched.skipMode == "auto") {
            val id = "${matched.type}:${matched.startSec}-${matched.endSec}"
            if (autoSkippedSegmentIds.add(id)) {
                skip(matched, automatic = true)
                return
            }
        }

        val next = vm.nextEpisode ?: return
        if (countdownCanceled || countdownFired) return

        val remaining = vm.duration - pos
        val countdownSecs = next.countdownSeconds
        val shouldArm = countdownSecs > 0 && remaining <= countdownSecs && remaining > 0

        if (shouldArm) {
            if (vm.countdownRemaining == null) {
                startCountdown(remaining)
            }
        }
    }

    private fun startCountdown(initialSecs: Double) {
        vm.countdownRemaining = initialSecs
        countdownJob?.cancel()
        countdownJob = vm.scope.launch {
            var rem = initialSecs
            // Ticks only while playing, but the loop survives a pause.
            while (rem > 0) {
                delay(500L)
                if (vm.isPlaying) {
                    rem -= 0.5
                    vm.countdownRemaining = max(0.0, rem)
                    if (rem <= 0.0) {
                        fire(reason = "countdown")
                        break
                    }
                }
            }
        }
    }

    fun skip(segment: MediaSegmentRecord, automatic: Boolean) {
        // An outro skip leaves the countdown armed: the natural end then still autoplays the next
        // episode, and fire() is idempotent.

        // An outro's reported end can overshoot the file: land two seconds short, and never rewind.
        var target = segment.endSec
        if (segment.type == "Outro" && vm.duration > 0 && target >= vm.duration) {
            target = max(0.0, vm.duration - 2.0)
            if (target <= vm.displayPosition) return
        }

        vm.seekTo(target)

        // An automatic skip otherwise reads as the video jumping on its own.
        if (automatic) showNotice(skippedNoticeText(segment.type))
    }

    // Whole sentences rather than a template: the agreement follows the noun.
    private fun skippedNoticeText(type: String): String = when (type) {
        "Outro" -> vm.strings.get("segmentSkippedOutro", "Credits skipped")
        "Recap" -> vm.strings.get("segmentSkippedRecap", "Recap skipped")
        "Commercial" -> vm.strings.get("segmentSkippedCommercial", "Commercial skipped")
        "Preview" -> vm.strings.get("segmentSkippedPreview", "Preview skipped")
        else -> vm.strings.get("segmentSkippedIntro", "Intro skipped")
    }

    fun showNotice(text: String) {
        vm.skippedSegmentNotice = text
        noticeJob?.cancel()
        noticeJob = vm.scope.launch {
            delay(SKIPPED_NOTICE_MS)
            vm.skippedSegmentNotice = null
        }
    }

    fun resetAutoSkip() {
        autoSkippedSegmentIds.clear()
        autoSkipStableSince = null
        noticeJob?.cancel()
        vm.skippedSegmentNotice = null
    }

    fun cancelCountdown() {
        countdownJob?.cancel()
        countdownJob = null
    }

    /** For good: cancelCountdown() alone lets check() re-arm it while the next episode loads. */
    fun disarm() {
        countdownCanceled = true
        cancelCountdown()
        vm.countdownRemaining = null
    }

    fun fire(reason: String) {
        if (vm.syncPlayActive) return
        // The countdown tick and the EOF handler can both reach here for one transition.
        if (countdownFired) return
        countdownFired = true
        vm.countdownRemaining = null
        vm.emit?.invoke("onNextEpisodeRequested", mapOf(
            "reason" to reason,
            "positionSec" to vm.displayPosition
        ))
    }
}
