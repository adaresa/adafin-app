import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

extension PlayerViewModel {
	func seek(to target: Double) {
		guard target.isFinite else { return }
		if isSyncPlayActive {
			let clamped = max(0, duration > 0 ? min(target, duration) : target)
			syncPlayAction("seek", ["positionSec": clamped])
			return
		}
		seekLocally(to: target, trackOnly: true)
	}

	func seekLocally(to target: Double, trackOnly: Bool, exact: Bool = false) {
		let clamped = max(0, duration > 0 ? min(target, duration) : target)
		pendingSeekReport = true
		pendingSeekTarget = clamped
		if trackOnly { position = clamped; displayPosition = clamped }
		engine?.seekTo(position: clamped, exact: exact)
		// Tell JS now: at teardown it takes the later of its tracked position and
		// `position`, so a backward seek must lower it first. trackingOnly keeps this
		// out of reports, as mpv may snap to a keyframe; the report waits for didSeek.
		if trackOnly && !isTearingDown {
			emit?("onProgress", [
				"position": clamped,
				"duration": duration,
				"progress": duration > 0 ? clamped / duration : 0,
				"cacheSeconds": cacheSeconds,
				"trackingOnly": true,
			])
		}
		scheduleAutoHide()
	}

	/// Incoming coordinator corrections bypass the user-request path.
	func seekFromCoordinator(to target: Double) {
		guard target.isFinite else { return }
		seekLocally(to: target, trackOnly: !isSyncPlayActive)
	}

	func seekForward() {
		haptic()
		seek(to: displayPosition + seekForwardSec)
	}

	func seekBackward() {
		haptic()
		seek(to: displayPosition - seekBackwardSec)
	}

	#if os(iOS)
	/// Right half jumps forward, left half back.
	func doubleTapSeek(forward: Bool) {
		guard doubleTapToSeekEnabled else { return }
		surfaceSkip(forward: forward)
	}

	/// One skip, for a double tap or a sideways swipe. Same guards as the surface drag.
	func surfaceSkip(forward: Bool) {
		guard !controlsLocked, !showStillWatching, errorMessage == nil, duration > 0
		else { return }
		if forward {
			seekForward()
		} else {
			seekBackward()
		}
		doubleTapSeekForward = forward
		doubleTapSeekFeedbackTask?.cancel()
		doubleTapSeekFeedbackTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 800_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.doubleTapSeekForward = nil }
		}
	}
	#endif

	// MARK: Scrubbing

	func beginScrub() {
		isScrubbing = true
		scrubPosition = displayPosition
		lastScrubChapterIndex = chapters.isEmpty ? nil : chapterIndex(at: scrubPosition)
		// endScrub resumes only if it was playing, as useVideoSlider does.
		wasPlayingBeforeScrub = isPlaying
		if wasPlayingBeforeScrub && !isSyncPlayActive {
			engine?.pause()
		}
		autoHideTask?.cancel()
	}

	func updateScrub(fraction: Double) {
		// min/max pass NaN through to the frame math.
		guard duration > 0, fraction.isFinite else { return }
		scrubPosition = min(max(fraction, 0), 1) * duration
		#if os(iOS)
		if hapticsEnabled, !chapters.isEmpty {
			let index = chapterIndex(at: scrubPosition)
			if index != lastScrubChapterIndex {
				lastScrubChapterIndex = index
				selectionGenerator.selectionChanged()
			}
		}
		#endif
	}

	func endScrub() {
		let target = scrubPosition
		isScrubbing = false
		seek(to: target)
		let resume = wasPlayingBeforeScrub && !isSyncPlayActive
		wasPlayingBeforeScrub = false
		if resume { engine?.play() }
	}

	#if os(tvOS)
	/// Shows where a blind jump landed without entering focus mode: controlsVisible
	/// stays false, so repeated presses keep jumping instead of moving focus.
	func flashSeekFeedback() {
		seekFeedbackVisible = true
		seekFeedbackTask?.cancel()
		seekFeedbackTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 2_500_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.seekFeedbackVisible = false }
		}
	}

	/// Menu peels the bar away instead of asking to exit.
	func hideSeekFeedback() {
		seekFeedbackTask?.cancel()
		seekFeedbackVisible = false
	}
	#endif

	/// Without seeking: on iOS a pinch began mid-drag, on tvOS Menu was pressed.
	func cancelScrub() {
		guard isScrubbing else { return }
		isScrubbing = false
		let resume = wasPlayingBeforeScrub && !isSyncPlayActive
		wasPlayingBeforeScrub = false
		if resume { engine?.play() }
		scheduleAutoHide()
	}

	// MARK: Chapters

	/// Index of the chapter containing `position` (largest startSec <= it).
	func chapterIndex(at position: Double) -> Int {
		var index = -1
		for (i, chapter) in chapters.enumerated() {
			if chapter.startSec <= position {
				index = i
			} else {
				break
			}
		}
		return index
	}

	func chapterName(at position: Double) -> String? {
		let idx = chapterIndex(at: position)
		guard idx >= 0, idx < chapters.count else { return nil }
		let name = chapters[idx].name
		return (name?.isEmpty == false) ? name : nil
	}

	var currentChapterIndex: Int { chapterIndex(at: displayPosition) }

	var currentChapterName: String? { chapterName(at: displayPosition) }

	var hasPreviousChapter: Bool { !chapters.isEmpty && currentChapterIndex >= 0 }

	var hasNextChapter: Bool {
		!chapters.isEmpty && currentChapterIndex < chapters.count - 1
	}

	func goToNextChapter() {
		let idx = currentChapterIndex
		guard idx < chapters.count - 1 else { return }
		haptic()
		seek(to: chapters[idx + 1].startSec)
	}

	/// Past the threshold restarts the chapter, otherwise goes back one (as useChapterNavigation.ts).
	func goToPreviousChapter() {
		let idx = currentChapterIndex
		guard idx >= 0 else { return }
		haptic()
		let chapterStart = chapters[idx].startSec
		if displayPosition - chapterStart > PlayerConstants.chapterRestartThreshold {
			seek(to: chapterStart)
		} else if idx > 0 {
			seek(to: chapters[idx - 1].startSec)
		} else {
			seek(to: chapterStart)
		}
	}
}
