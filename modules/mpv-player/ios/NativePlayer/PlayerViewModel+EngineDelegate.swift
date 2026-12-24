import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

// MARK: - PlayerEngineDelegate

extension PlayerViewModel: PlayerEngineDelegate {
	func engine(_ engine: TransportEngine, didLoad config: VideoLoadConfig) {
		// JS has no other way to learn mute for a player opened muted, or the play
		// state of a stream swapped in mid-play.
		emit?("onLoad", [
			"url": config.requestedURL ?? config.url.absoluteString,
			"muted": isMuted,
			"isPlaying": engine.intendedPlayState,
		])
	}

	func engine(_ engine: TransportEngine, didUpdateProgress position: Double, duration: Double, cacheSeconds: Double) {
		guard !isTearingDown else { return }
		hasAuthoritativePosition = true
		self.position = position
		// @Published: assign only on change, or an open menu greys out each second.
		if self.duration != duration {
			self.duration = duration
		}
		self.cacheSeconds = cacheSeconds
		if !isScrubbing {
			displayPosition = position
			lastTickTimestamp = CACurrentMediaTime()
		}

		var payload: [String: Any] = [
			"position": position,
			"duration": duration,
			"progress": duration > 0 ? position / duration : 0,
			"cacheSeconds": cacheSeconds,
		]
		if pendingSeekReport && pendingSeekTarget.map({ abs(position - $0) <= 0.5 }) != false {
			pendingSeekReport = false
			pendingSeekTarget = nil
			payload["didSeek"] = true
		}
		emit?("onProgress", payload)
		// After the emit, or this pre-skip tick consumes an auto-skip's seek report.
		updateActiveSegment(for: position)
	}

	func engine(_ engine: TransportEngine, requestsSeekTo target: Double) {
		guard !isTearingDown else { return }
		seek(to: target)
	}

	func engine(_ engine: TransportEngine, requestsSeekBy offset: Double) {
		guard !isTearingDown else { return }
		if isSyncPlayActive, rendering?.isPictureInPictureActive() == true {
			// The pause AVKit sent just ahead of this skip is still held.
			pendingPipPause?.cancel()
			pendingPipPause = nil
			pipSkipBracket.skipped(at: Date().timeIntervalSinceReferenceDate)
		}
		seek(to: position + offset)
	}

	func engine(_ engine: TransportEngine, requestsPlaying playing: Bool) {
		guard !isTearingDown else { return }
		pendingPipPause?.cancel()
		pendingPipPause = nil
		guard isSyncPlayActive else {
			if playing { engine.play() } else { engine.pause() }
			return
		}
		#if os(iOS)
		if rendering?.isPictureInPictureActive() == true,
			pipSkipBracket.covers(Date().timeIntervalSinceReferenceDate) {
			return
		}
		// AVKit pauses just before stopping PiP on a window close. Forwarded at once it
		// would pause the whole group; held, the stop handler leaves the group instead.
		if !playing, rendering?.isPictureInPictureActive() == true {
			let pause = DispatchWorkItem { [weak self] in
				guard let self, let pip = self.rendering else { return }
				self.pendingPipPause = nil
				if pip.isPictureInPictureStopping || !pip.isPictureInPictureActive() { return }
				self.syncPlayAction("pause")
			}
			pendingPipPause = pause
			DispatchQueue.main.asyncAfter(deadline: .now() + Self.pipPauseHold, execute: pause)
			return
		}
		#endif
		syncPlayAction(playing ? "play" : "pause")
	}

	func engine(_ engine: TransportEngine, didChangePause isPaused: Bool) {
		guard !isTearingDown else { return }
		isPlaying = !isPaused
		updateDisplayLinkState()
		if isPaused, isSyncPlayActive, syncPlayExpectsPlaying {
			// Not from the group (an interruption, headphones gone): the others would
			// play on without this device, so the pause becomes theirs.
			syncPlayExpectsPlaying = false
			syncPlayAction("pause")
		}
		if isPaused {
			showControls()
			autoHideTask?.cancel()
		} else {
			scheduleAutoHide()
		}
		emit?("onPlaybackStateChange", [
			"isPaused": isPaused,
			"isPlaying": !isPaused,
		])
	}

	func engine(_ engine: TransportEngine, didChangeLoading isLoading: Bool) {
		guard !isTearingDown else { return }
		isBuffering = isLoading
		emit?("onPlaybackStateChange", ["isLoading": isLoading])
	}

	func engine(_ engine: TransportEngine, didBecomeReadyToSeek ready: Bool) {
		guard !isTearingDown else { return }
		isReadyToSeek = ready
		emit?("onPlaybackStateChange", ["isReadyToSeek": ready])
	}

	func engine(_ engine: TransportEngine, didBecomeTracksReady ready: Bool) {
		guard !isTearingDown else { return }
		emit?("onTracksReady", [:])
	}

	func engine(_ engine: TransportEngine, didChangePictureInPicture isActive: Bool) {
		guard !isTearingDown else { return }
		isPipActive = isActive
		emit?("onPictureInPictureChange", ["isActive": isActive])
		#if os(iOS)
		// PiP kept a backgrounded session in the group; closed, nothing answers the next
		// seek. Returning to the app also stops PiP: a restore, not a close.
		if !isActive, isSyncPlayActive, rendering?.pictureInPictureStopIsRestore != true,
			UIApplication.shared.applicationState == .background {
			withdrawFromSyncPlay()
		}
		#endif
	}

	func engine(_ engine: TransportEngine, didFailWithError message: String) {
		fail(message, explanation: message == MpvTls.notTrusted
			? str("errorNotTrusted", "Couldn't make a secure connection to the video's server.")
			: str("errorMessage", "Something went wrong while playing it."))
	}

	/// `message` is for the log and the app; the user reads `explanation`.
	private func fail(_ message: String, explanation: String) {
		guard !isTearingDown else { return }
		// mpv does not reliably pause on a fatal error: release the idle timer by hand.
		isPlaying = false
		updateDisplayLinkState()
		errorMessage = explanation
		showControls()
		autoHideTask?.cancel()
		emit?("onError", ["error": message])
	}

	func engine(_ engine: TransportEngine, didDetectHDRMode mode: HDRMode, fps: Double) {
		// tvOS applies AVDisplayCriteria via the view controller; no-op on iOS.
		onHDRModeDetected?(mode, fps)
	}

	func engineDidReachEnd(_ engine: TransportEngine) {
		guard !isTearingDown else { return }
		// Before anything that treats this as watched: no next episode, no closing.
		if EndOfStream.isCutOff(position: position, duration: duration) {
			fail("the stream was cut off", explanation: str(
				"connectionLost",
				"The connection to your server dropped. Go back and press play to go on from here."
			))
			return
		}
		if isSyncPlayActive {
			// mpv still counts as playing at EOF; without this a Play button sends Pause.
			syncPlayExpectsPlaying = false
			engine.pause()
			isPlaying = false
			updateDisplayLinkState()
			syncPlayAction("ended")
			return
		}
		// A cancelled countdown means watch to the end: EOF must not advance.
		if let next = nextEpisode, next.countdownSeconds > 0, !countdownCanceled {
			// The countdown may have fired already; emit once, never fall through to dismiss.
			if !countdownFired {
				countdownFired = true
				cancelCountdownTask()
				countdownRemaining = nil
				emit?("onNextEpisodeRequested", [
					"reason": "countdown",
					"positionSec": displayPosition,
				])
			}
		} else if nextEpisode?.stillWatchingRequired == true {
			// Episode cap: ask instead. mpv never flips pause at EOF (no keep-open), so
			// drop isPlaying by hand to release the idle timer while the card waits.
			isPlaying = false
			updateDisplayLinkState()
			showStillWatching = true
		} else {
			emit?("onPlaybackEnded", ["positionSec": displayPosition])
			onDismissRequested?(.playbackEnded)
		}
	}
}
