import AVFoundation

/// The one place the player changes the shared `AVAudioSession`, on a serial queue of its own: every
/// session call is a synchronous XPC round trip to the audio server, and on main `setCategory` and
/// `setActive` blocked the app for 2 to 8 s.
/// The session is still applied on every play(): other audio code (expo-audio, 100 ms after its last
/// player pauses) can deactivate it with no notification, and pausing and resuming brings audio back.
/// A singleton because the session is one: two engines can be alive at once, and a teardown must run
/// after the activation queued before it.
final class PlayerAudioSession {
	static let shared = PlayerAudioSession()

	private let queue = DispatchQueue(label: "adafin.player.audio-session", qos: .userInitiated)

	private init() {}

	/// iOS's movie mode turns on signal processing that all but cancels the volume on wired headphones:
	/// the system volume moves and the sound hardly does. tvOS was not tested and keeps it.
	#if os(tvOS)
	private static let mode = AVAudioSession.Mode.moviePlayback
	#else
	private static let mode = AVAudioSession.Mode.default
	#endif

	/// Applies the playback category and activates the session. `completion`
	/// runs on the main thread afterwards, whether or not the session took it.
	func activate(completion: (() -> Void)? = nil) {
		queue.async {
			let session = AVAudioSession.sharedInstance()
			do {
				try session.setCategory(.playback, mode: Self.mode, policy: .longFormAudio, options: [])
				try session.setActive(true)
			} catch {
				print("Failed to configure audio session: \(error)")
			}
			if let completion {
				DispatchQueue.main.async(execute: completion)
			}
		}
	}

	/// Deactivates AND resets the category: `setActive(false)` alone leaves `.playback` on the shared
	/// session, and any later reactivation steals audio again.
	func tearDown() {
		queue.async {
			let session = AVAudioSession.sharedInstance()
			try? session.setActive(false, options: .notifyOthersOnDeactivation)
			try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
		}
	}

	/// Returns once every change asked so far is made: for the mpv queue, before opening or restarting the
	/// audio output. Never from main.
	func waitForPendingChanges() {
		queue.sync {}
	}
}
