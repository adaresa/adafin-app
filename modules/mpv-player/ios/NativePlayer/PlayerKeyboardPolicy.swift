import Foundation

enum PlayerKey: Equatable {
	case space
	case leftArrow
	case rightArrow
}

enum PlayerKeyAction: Equatable {
	case togglePlayPause
	case seekBackward
	case seekForward
}

struct PlayerKeyboardState: Equatable {
	/// A prompt, a sheet, the lock mode or the error overlay owns every key.
	var overlayOwnsInput = false
	/// Not modal, but its slider takes the arrows.
	var subtitleScaleShown = false
	var isScrubbing = false
	/// Loaded with a duration: a seek between two episodes lands in the next one.
	var canSeek = true
	var syncPlayActive = false
}

/// Kept free of UIKit so `scripts/ios/test-player-keyboard-policy.sh` can run
/// it on macOS.
enum PlayerKeyboardPolicy {
	/// Key commands repeat while held; in SyncPlay each repeat would ask the group again,
	/// so there the arrows are presses, one seek each.
	static func registersArrowCommands(in state: PlayerKeyboardState) -> Bool {
		!state.syncPlayActive && arrowsSeek(in: state)
	}

	/// A repeat fires from the command the arrow went down with, so check each one.
	static func commandAction(for key: PlayerKey, in state: PlayerKeyboardState) -> PlayerKeyAction? {
		guard registersArrowCommands(in: state) else { return nil }
		return seekAction(for: key)
	}

	/// nil sends it up the responder chain; a modified press is someone else's shortcut.
	static func pressAction(for key: PlayerKey, modified: Bool, in state: PlayerKeyboardState) -> PlayerKeyAction? {
		guard !modified, !state.overlayOwnsInput, !state.isScrubbing else { return nil }
		switch key {
		case .space:
			return .togglePlayPause
		case .leftArrow, .rightArrow:
			// Outside SyncPlay the key command takes the arrows.
			guard state.syncPlayActive, arrowsSeek(in: state) else { return nil }
			return seekAction(for: key)
		}
	}

	private static func arrowsSeek(in state: PlayerKeyboardState) -> Bool {
		!state.overlayOwnsInput && !state.subtitleScaleShown && !state.isScrubbing && state.canSeek
	}

	private static func seekAction(for key: PlayerKey) -> PlayerKeyAction? {
		switch key {
		case .leftArrow: return .seekBackward
		case .rightArrow: return .seekForward
		case .space: return nil
		}
	}
}
