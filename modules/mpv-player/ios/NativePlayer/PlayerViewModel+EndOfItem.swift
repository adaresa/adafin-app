import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

extension PlayerViewModel {
	// MARK: - Still watching?

	/// A user tap, so JS resets the autoplay chain counter.
	func continueWatchingTapped() {
		haptic()
		showStillWatching = false
		emit?("onNextEpisodeRequested", [
			"reason": "userTap",
			"positionSec": displayPosition,
		])
	}

	func stillWatchingCloseTapped() {
		haptic()
		showStillWatching = false
		onDismissRequested?(.playbackEnded)
	}

	// MARK: Segments / episodes

	func skipActiveSegment() {
		guard let segment = activeSegment else { return }
		haptic()
		skip(segment, automatic: false)
	}

	/// Localized pill label for a segment type, e.g. "Skip intro".
	func skipLabel(for type: String) -> String {
		segmentSkipLabel(for: type) { str($0, $1) }
	}

	/// Whole sentences: agreement follows the noun, so only translators can write them.
	private func skippedNotice(for type: String) -> String {
		switch type {
		case "Outro": return str("segmentSkippedOutro", "Credits skipped")
		case "Recap": return str("segmentSkippedRecap", "Recap skipped")
		case "Commercial": return str("segmentSkippedCommercial", "Commercial skipped")
		case "Preview": return str("segmentSkippedPreview", "Preview skipped")
		default: return str("segmentSkippedIntro", "Intro skipped")
		}
	}

	private func skip(_ segment: MediaSegmentRecord, automatic: Bool) {
		// Never cancel the countdown here: an outro skip must still reach EOF to
		// autoplay. An outro end can overshoot the file, so land 2s short, and do
		// nothing when that is behind the playhead (as useSegmentSkipper).
		var target = segment.endSec
		if segment.type == "Outro", duration > 0, target >= duration {
			target = max(0, duration - 2)
			if target <= displayPosition { return }
		}

		seek(to: target)

		if automatic {
			showSkippedNotice(for: segment.type)
		}
	}

	private func showSkippedNotice(for type: String) {
		showNotice(skippedNotice(for: type))
	}

	/// Also pushed by JS, such as subtitles switching on while muted.
	func showNotice(_ text: String) {
		skippedSegmentNotice = text
		noticeDismissTask?.cancel()
		noticeDismissTask = Task { @MainActor [weak self] in
			try? await Task.sleep(nanoseconds: 3_000_000_000)
			guard !Task.isCancelled else { return }
			self?.skippedSegmentNotice = nil
		}
	}

	func playNextEpisode() {
		if isSyncPlayActive { syncPlayAction("next"); return }
		disarmCountdownForEpisodeChange()
		emit?("onNextEpisodeRequested", [
			"reason": "userTap",
			"positionSec": displayPosition,
		])
	}

	func playPreviousEpisode() {
		if isSyncPlayActive { syncPlayAction("previous"); return }
		disarmCountdownForEpisodeChange()
		emit?("onPreviousEpisodeRequested", [
			"positionSec": displayPosition,
		])
	}

	/// Sticky until the next load(): the user chose to watch the credits.
	func cancelCountdown() {
		countdownCanceled = true
		cancelCountdownTask()
		countdownRemaining = nil
	}

	func selectEpisode(_ episode: EpisodeListItemRecord) {
		showEpisodeList = false
		guard !episode.isCurrent else { return }
		disarmCountdownForEpisodeChange()
		emit?("onEpisodeSelected", [
			"itemId": episode.itemId,
			"positionSec": displayPosition,
		])
	}

	// MARK: - Countdown

	private func startCountdown(seconds: Double) {
		guard countdownTask == nil else { return }
		// The card shows outside controlsVisible, so the chrome stays hidden.
		countdownRemaining = seconds
		countdownTask = Task { [weak self] in
			while !Task.isCancelled {
				try? await Task.sleep(nanoseconds: 1_000_000_000)
				guard !Task.isCancelled, let self else { return }
				let done: Bool = await MainActor.run {
					guard let remaining = self.countdownRemaining else { return true }
					// Paused freezes it: EOF, the real switch, cannot arrive while paused.
					guard self.isPlaying else { return false }
					let next = remaining - 1
					if next <= 0 {
						self.countdownRemaining = nil
						// Or the running guard blocks every later start.
						self.countdownTask = nil
						self.countdownFired = true
						self.emit?("onNextEpisodeRequested", [
							"reason": "countdown",
							"positionSec": self.displayPosition,
						])
						return true
					}
					self.countdownRemaining = next
					return false
				}
				if done { break }
			}
		}
	}

	func cancelCountdownTask() {
		countdownTask?.cancel()
		countdownTask = nil
	}

	/// Disarmed until the next item's config, so a countdown cannot override the user mid-swap.
	private func disarmCountdownForEpisodeChange() {
		countdownFired = true
		cancelCountdownTask()
		countdownRemaining = nil
	}

	// MARK: - Segment tracking

	func updateActiveSegment(for currentPosition: Double) {
		let active = segments.first { currentPosition >= $0.startSec && currentPosition < $0.endSec }

		if active?.type != activeSegment?.type || active?.startSec != activeSegment?.startSec {
			activeSegment = active
		}

		// Auto-skip as in JS: once per segment, after stable playback and a renderer
		// ready to seek (a transcode may still be catching up after the delay).
		if isPlaying, isReadyToSeek, !isBuffering, !isScrubbing {
			if autoSkipStableSince == nil { autoSkipStableSince = Date() }
		} else {
			autoSkipStableSince = nil
		}
		let autoSkipArmed = autoSkipStableSince.map {
			Date().timeIntervalSince($0) >= 1.5
		} ?? false

		if !isSyncPlayActive, autoSkipArmed, let active, active.skipMode == "auto" {
			let id = "\(active.type):\(active.startSec)-\(active.endSec)"
			if !autoSkippedSegmentIds.contains(id) {
				autoSkippedSegmentIds.insert(id)
				skip(active, automatic: true)
				return
			}
		}

		// Only credits within 5s of the end arm the countdown; credits with a scene
		// after them keep the Skip pill instead (useCreditSkipper).
		var inFinalCredits = false
		if let active, active.type == "Outro", duration > 0 {
			inFinalCredits = duration - active.endSec <= 5
		}
		// Items without credits arm it near the end too.
		var nearEnd = false
		guard !isSyncPlayActive else { return }
		if let next = nextEpisode, next.countdownSeconds > 0, duration > 0 {
			nearEnd = currentPosition > 0 && duration - currentPosition <= next.countdownSeconds
		}

		if inFinalCredits || nearEnd,
		   let next = nextEpisode, next.countdownSeconds > 0,
		   !countdownCanceled, !countdownFired,
		   countdownRemaining == nil, countdownTask == nil {
			// Never count past the video's end, which advances anyway.
			let remaining = max(1, duration - currentPosition)
			startCountdown(seconds: min(next.countdownSeconds, remaining))
		}

		// Against drift and speed changes: it must reach 0 by the end.
		if let counting = countdownRemaining, duration > 0 {
			let remaining = max(0, duration - currentPosition)
			if remaining < counting {
				countdownRemaining = remaining
			}
		}

		// Leaving the window (a seek back) drops the card.
		if !inFinalCredits, !nearEnd, countdownRemaining != nil {
			cancelCountdownTask()
			countdownRemaining = nil
		}
	}
}
