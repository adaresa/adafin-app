import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

extension PlayerViewModel {
	func syncStr(_ key: String, _ fallback: String) -> String {
		syncPlay?.strings[key] ?? fallback
	}

	func updateSyncPlay(_ state: SyncPlayStateRecord?) {
		syncPlayScheduler.updateMembership(
			groupId: state?.groupId, playlistItemId: state?.currentPlaylistItemId)
		// A scrub in a group never paused the decoder, so after a membership change
		// it must not resume a player the group just paused.
		if (state == nil) != (syncPlay == nil) {
			wasPlayingBeforeScrub = false
			syncPlayExpectsPlaying = false
		}
		syncPlay = state
		if state == nil { showSyncPlayQueue = false; return }
		// Group time has one speed: no local countdowns, sleep timers or auto-skips.
		cancelCountdownTask()
		// Runs on every push; an unchanged write still republishes and greys an open Menu.
		if countdownRemaining != nil { countdownRemaining = nil }
		if showStillWatching { showStillWatching = false }
		if sleepTimerMinutes != nil { clearSleepTimer() }
		isHoldSpeedActive = false
		speedBeforeHold = nil
		if speed != 1 { speed = 1; engine?.setSpeed(speed: 1) }
	}

	func syncPlayAction(_ action: String, _ fields: [String: Any] = [:]) {
		guard let state = syncPlay, !isTearingDown,
			state.connected || action == "leave" || action == "suspend" else { return }
		var payload = fields
		payload["action"] = action
		emit?("onSyncPlayAction", payload)
		scheduleAutoHide()
	}

	func openSyncPlayQueue() {
		guard isSyncPlayActive else { return }
		#if os(tvOS)
		// The TV panel is a focus overlay, so the chrome goes while it shows.
		controlsVisible = false
		#endif
		showSyncPlayQueue = true
		autoHideTask?.cancel()
	}

	func closeSyncPlayQueue() {
		showSyncPlayQueue = false
		showControls()
	}

	func cancelSyncPlayCommands() { syncPlayScheduler.cancel() }

	func applySyncPlayCommand(_ record: SyncPlayCommandRecord, completion: @escaping (Bool) -> Void) {
		guard !isTearingDown, let state = syncPlay,
			record.command == "Stop" ||
			state.playlist.first(where: { $0.playlistItemId == record.playlistItemId })
				.map({ $0.itemId == currentItemId }) == true
		else { completion(false); return }
		let command = SyncPlayCommandScheduler.Command(
			id: record.commandId, groupId: record.groupId,
			playlistItemId: record.playlistItemId, kind: record.command,
			executeAtMs: record.executeAtMs, positionSec: record.positionSec)
		syncPlayScheduler.schedule(command, execute: { [weak self] command, target in
			guard let self, !self.isTearingDown else { return }
			self.syncPlayExpectsPlaying = command.kind == "Unpause"
			switch command.kind {
			case "Stop":
				self.engine?.pause()
				self.onDismissRequested?(.programmatic)
			case "Unpause":
				if abs(self.position - target) > 0.1 { self.seekLocally(to: target, trackOnly: false) }
				self.engine?.play()
			case "Pause":
				self.engine?.pause()
				// position is a throttled tick: it cannot prove the decoder stopped there.
				self.seekLocally(to: target, trackOnly: false, exact: true)
			case "Seek":
				self.engine?.pause()
				self.seekLocally(to: target, trackOnly: false)
			default: break
			}
		}, completion: completion)
	}

	/// Leaving the foreground without PiP withdraws from the group. A PiP window still
	/// starting counts; if it fails, the PiP change handler withdraws instead.
	func syncPlayDidEnterBackground() {
		guard isSyncPlayActive, rendering?.isPictureInPictureActive() != true,
			rendering?.isPictureInPictureStarting != true
		else { return }
		withdrawFromSyncPlay()
	}

	func withdrawFromSyncPlay() {
		// Leave before cancelling: a cancelled command reads in JS as a playback
		// failure while still a member.
		syncPlayExpectsPlaying = false
		pendingPipPause?.cancel()
		pendingPipPause = nil
		// "suspend": JS rejoins when the app is back in front.
		syncPlayAction("suspend")
		cancelSyncPlayCommands()
		engine?.pause()
	}
}
