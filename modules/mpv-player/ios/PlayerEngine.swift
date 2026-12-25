import AVFAudio
import AVFoundation
import AVKit
import CoreMedia
import MediaPlayer
import UIKit

/// Non-UI playback engine: display layer, libmpv renderer, PiP, Now Playing and the audio session.
final class MPVPlayerEngine: NSObject, PlayerEngine {
	weak var delegate: PlayerEngineDelegate?

	let displayLayer = AVSampleBufferDisplayLayer()

	private var renderer: MPVLayerRenderer?
	private var pipController: PiPController?
	private let nowPlayingManager = MPVNowPlayingManager.shared
	private let audioSession = PlayerAudioSession.shared

	private var currentURL: URL?
	private var currentLoop = false
	private var cachedPosition: Double = 0
	private var cachedDuration: Double = 0
	private var loadGeneration: UInt = 0
	/// Main thread: positions of a replaced file dropped since the last current one.
	private var droppedReplacedFileUpdates = 0
	private(set) var intendedPlayState: Bool = false
	private var _isZoomedToFill: Bool = false
	private var isShutDown = false
	/// Off for a clip-only view (subtitle preview): no audio session, lock screen controls or auto PiP.
	var backgroundPlayback = true {
		didSet {
			guard backgroundPlayback != oldValue else { return }
			applyBackgroundPlayback()
		}
	}
	/// Set once this engine took the audio session or remote commands; one that never did leaves them alone.
	private var tookMediaSession = false
	// Outside the iOS block: the PiP delegate that sets these compiles on tvOS too.
	/// True while PiP stops because the user asked to return to the app; false when its window was closed.
	private(set) var pictureInPictureStopIsRestore = false
	private(set) var isPictureInPictureStopping = false
	/// From AVKit's will-start until started or failed: auto PiP starts as the app leaves the foreground.
	private(set) var isPictureInPictureStarting = false
	#if os(iOS)
	private var isPictureInPictureHostVisible = false
	private var hasRenderedFirstFrame = false
	private var pictureInPictureAutoStartEnabled = false
	#endif

	override init() {
		super.init()

		displayLayer.videoGravity = .resizeAspect
		#if !os(tvOS)
		if #available(iOS 17.0, *) {
			displayLayer.wantsExtendedDynamicRangeContent = true
		}
		#endif
		displayLayer.backgroundColor = UIColor.black.cgColor

		renderer = MPVLayerRenderer(displayLayer: displayLayer)
		renderer?.delegate = self

		NotificationCenter.default.addObserver(
			self, selector: #selector(handleAudioSessionInterruption),
			name: AVAudioSession.interruptionNotification, object: nil)

		#if os(iOS)
		NotificationCenter.default.addObserver(
			self, selector: #selector(handleDidBecomeActive),
			name: UIApplication.didBecomeActiveNotification, object: nil)
		NotificationCenter.default.addObserver(
			self, selector: #selector(handleWillResignActive),
			name: UIApplication.willResignActiveNotification, object: nil)
		NotificationCenter.default.addObserver(
			self, selector: #selector(retryVideoToolboxInBackgroundPiP),
			name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
		#endif

		// tvOS: the `audio` background mode would keep mpv decoding behind the Home screen, so pause; both hosts get it.
		#if os(tvOS)
		NotificationCenter.default.addObserver(
			self, selector: #selector(handleDidEnterBackground),
			name: UIApplication.didEnterBackgroundNotification, object: nil)
		#endif
	}

	#if os(iOS)
	@objc private func handleDidBecomeActive() {
		guard !isShutDown else { return }
		renderer?.retryVideoToolboxAfterWake(.foreground)
		guard !isPictureInPictureActive() else { return }
		renderer?.restoreSubtitlesAfterForeground()
	}

	@objc private func handleWillResignActive() {
		renderer?.cancelVideoToolboxWakeRetry(.foreground)
	}

	@objc private func retryVideoToolboxInBackgroundPiP() {
		guard !isShutDown, isPictureInPictureActive(), UIApplication.shared.applicationState != .active
		else { return }
		renderer?.retryVideoToolboxAfterWake(.pictureInPicture)
	}
	#endif

	#if os(tvOS)
	/// AVKit never engages PiP for a sample buffer layer on tvOS today; kept in case Apple fixes that.
	@objc private func handleDidEnterBackground() {
		guard !isPictureInPictureActive() else { return }
		pause()
	}
	#endif

	func start() throws {
		try renderer?.start()
	}

	// Session changes go through `PlayerAudioSession`; only a resuming play() re-activates it after an interruption.

	/// Not after a shutdown: a late play() or mpv callback would take the session back with no player left.
	private func activateAudioSession(completion: (() -> Void)? = nil) {
		guard !isShutDown else { return }
		guard backgroundPlayback else {
			completion?()
			return
		}
		tookMediaSession = true
		audioSession.activate(completion: completion)
	}

	private func applyBackgroundPlayback() {
		setPictureInPictureAutoStartEnabled(backgroundPlayback)
		if backgroundPlayback {
			guard currentURL != nil else { return }
			if intendedPlayState { activateAudioSession() }
			setupRemoteCommands()
			syncNowPlaying(isPlaying: intendedPlayState)
		} else if tookMediaSession {
			clearNowPlayingInfo()
		}
	}

	@objc private func handleAudioSessionInterruption(_ notification: Notification) {
		guard let userInfo = notification.userInfo,
			  let typeValue = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
			  let type = AVAudioSession.InterruptionType(rawValue: typeValue) else {
			return
		}

		switch type {
		case .began:
			print("[MPV] Audio session interrupted - pausing video")
			self.pause()

		case .ended:
			if let optionsValue = userInfo[AVAudioSessionInterruptionOptionKey] as? UInt {
				let options = AVAudioSession.InterruptionOptions(rawValue: optionsValue)
				if options.contains(.shouldResume) {
					print("[MPV] Audio session interruption ended - can resume")
				} else {
					print("[MPV] Audio session interruption ended - should not resume")
				}
			}

		@unknown default:
			break
		}
	}

	private func setupRemoteCommands() {
		guard backgroundPlayback else { return }
		tookMediaSession = true
		nowPlayingManager.setupRemoteCommands(
			playHandler: { [weak self] in self?.requestPlaying(true) },
			pauseHandler: { [weak self] in self?.requestPlaying(false) },
			toggleHandler: { [weak self] in
				guard let self else { return }
				self.requestPlaying(!self.intendedPlayState)
			},
			seekHandler: { [weak self] time in self?.requestSeek(to: time) },
			skipForward: { [weak self] interval in self?.requestSeek(by: interval) },
			skipBackward: { [weak self] interval in self?.requestSeek(by: -interval) }
		)
	}

	func setNowPlayingMetadata(_ metadata: [String: String], artworkHeaders: [String: String]? = nil) {
		guard backgroundPlayback else { return }
		print("[MPV] setNowPlayingMetadata: \(metadata["title"] ?? "nil")")
		nowPlayingManager.setMetadata(
			title: metadata["title"],
			artist: metadata["artist"],
			albumTitle: metadata["albumTitle"],
			artworkUrl: metadata["artworkUri"],
			artworkHeaders: artworkHeaders
		)
	}

	private func clearNowPlayingInfo() {
		nowPlayingManager.cleanupRemoteCommands()
		nowPlayingManager.clear()
	}

	private func syncNowPlaying(isPlaying: Bool) {
		guard backgroundPlayback else { return }
		print("[MPV] syncNowPlaying: pos=\(Int(cachedPosition))s, dur=\(Int(cachedDuration))s, playing=\(isPlaying)")
		nowPlayingManager.updatePlayback(position: cachedPosition, duration: cachedDuration, isPlaying: isPlaying)
	}

	/// - Parameter force: reload a repeated URL: the native player re-negotiates streams in place.
	func loadVideo(config: VideoLoadConfig, force: Bool = false) {
		if !force && currentURL == config.url && currentLoop == config.loop {
			return
		}
		currentURL = config.url
		currentLoop = config.loop
		loadGeneration &+= 1
		let currentLoadGeneration = loadGeneration
		#if os(iOS)
		hasRenderedFirstFrame = false
		#endif
		setPictureInPictureAutoStartEnabled(backgroundPlayback)

		let preset = PlayerPreset(
			id: .sdrRec709,
			title: "Default",
			summary: "Default playback preset",
			stream: nil,
			commands: []
		)

		// Before the load: mpv sizes its audio output from the session's route, and the load waits for session changes.
		if config.autoplay {
			activateAudioSession()
		}

		renderer?.load(
			url: config.url,
			with: preset,
			headers: config.headers,
			startPosition: config.startPosition,
			externalSubtitles: config.externalSubtitles,
			initialSubtitleId: config.initialSubtitleId,
			initialAudioId: config.initialAudioId,
			loop: config.loop,
			cacheEnabled: config.cacheEnabled,
			cacheSeconds: config.cacheSeconds,
			demuxerMaxBytes: config.demuxerMaxBytes,
			demuxerMaxBackBytes: config.demuxerMaxBackBytes,
			loadGeneration: currentLoadGeneration
		)

		// A SyncPlay late join loads paused: Play and Seek need handlers before the group's first Unpause.
		setupRemoteCommands()
		if config.autoplay {
			resumePlayback()
		} else {
			// mpv's pause survives loadfile: a shared queue restart stays paused until Jellyfin's Unpause.
			pause()
		}

		delegate?.engine(self, didLoad: config)
	}

	func play() {
		// Queued before the unpause, which renderer.play() holds until the session is active.
		activateAudioSession()
		resumePlayback()
	}

	/// play() without the session request, which loadVideo() makes before queueing the load.
	private func resumePlayback() {
		intendedPlayState = true
		setupRemoteCommands()
		renderer?.play()
		pipController?.updatePlaybackState()
	}

	func pause() {
		intendedPlayState = false
		renderer?.pausePlayback()
		pipController?.updatePlaybackState()
	}

	/// Stops and destroys mpv and its decoder synchronously, before the next screen mounts; idempotent.
	func destroy() {
		loadGeneration &+= 1
		// Release the single inline auto-PiP slot now: deinit comes later and would block the next video's PiP.
		setPictureInPictureAutoStartEnabled(false)
		pipController?.stopPictureInPicture()
		pipController = nil
		renderer?.stop()

		// Re-create the mpv handle so a later loadVideo() loads (after stop() it returns early): Expo Router reuses the view
		// across next-item replaces. start() is idempotent, and a fresh handle is safe while the old one tears down.
		currentURL = nil
		currentLoop = false
		intendedPlayState = false
		do {
			try renderer?.start()
		} catch {
			delegate?.engine(self, didFailWithError: "Failed to restart renderer after destroy: \(error.localizedDescription)")
		}
	}

	/// Full teardown for a host going away, idempotent. Order: PiP, renderer, layer, Now Playing, audio
	/// session; the renderer's stop() destroys mpv on a background queue, never reorder that.
	func shutdown() {
		guard !isShutDown else { return }
		isShutDown = true
		setPictureInPictureAutoStartEnabled(false)
		pipController?.stopPictureInPicture()
		pipController = nil
		renderer?.stop()
		displayLayer.removeFromSuperlayer()
		if tookMediaSession {
			clearNowPlayingInfo()
			audioSession.tearDown()
		}
		NotificationCenter.default.removeObserver(self)
	}

	deinit {
		shutdown()
	}

	func seekTo(position: Double, exact: Bool = false) {
		// Cached at once for smooth Control Center feedback.
		cachedPosition = position
		syncNowPlaying(isPlaying: !isPaused())
		renderer?.seek(to: position, exact: exact)
	}

	func seekBy(offset: Double) {
		let newPosition = max(0, min(cachedPosition + offset, cachedDuration))
		cachedPosition = newPosition
		syncNowPlaying(isPlaying: !isPaused())
		renderer?.seek(by: offset)
	}

	/// Lock screen, Control Center and PiP seeks go through the delegate: the view model owns the position,
	/// the seek report and the tick, and a bypass leaves onDismiss and the server on the old position.
	func requestSeek(to position: Double) {
		if let delegate {
			delegate.engine(self, requestsSeekTo: position)
		} else {
			seekTo(position: position)
		}
	}

	func requestPlaying(_ playing: Bool) {
		if let delegate { delegate.engine(self, requestsPlaying: playing) }
		else if playing { play() } else { pause() }
	}

	func requestSeek(by offset: Double) {
		if let delegate {
			delegate.engine(self, requestsSeekBy: offset)
		} else {
			seekBy(offset: offset)
		}
	}

	func syncSubtitleLayerFrame() {
		renderer?.syncSubtitleLayerFrame()
	}

	func setSpeed(speed: Double) {
		renderer?.setSpeed(speed)
		pipController?.updatePlaybackState()
	}

	/// Mutes playback, not the device volume; the renderer keeps it across an mpv re-creation.
	func setMute(_ muted: Bool) {
		renderer?.setMute(muted)
	}

	func getSpeed() -> Double {
		return renderer?.getSpeed() ?? 1.0
	}

	func isPaused() -> Bool {
		return renderer?.isPausedState ?? true
	}

	func getCurrentPosition() -> Double {
		return cachedPosition
	}

	func getDuration() -> Double {
		return cachedDuration
	}

	/// The lock screen skip buttons use the player's skip times, not a fixed 15 seconds.
	func setSkipIntervals(forward: Double, backward: Double) {
		nowPlayingManager.setSkipIntervals(forward: forward, backward: backward)
	}

	func setPictureInPictureAutoStartEnabled(_ enabled: Bool) {
		#if os(iOS)
		pictureInPictureAutoStartEnabled = enabled
		reconcilePictureInPictureState()
		#endif
	}

	func setPictureInPictureHostVisible(_ visible: Bool) {
		#if os(iOS)
		isPictureInPictureHostVisible = visible
		reconcilePictureInPictureState()
		#endif
	}

	func startPictureInPicture() {
		#if os(iOS)
		guard isPictureInPictureHostVisible, hasRenderedFirstFrame else {
			Logger.shared.log(
				"PiP: start refused — hosted playback is not eligible",
				type: "Warn")
			return
		}
		reconcilePictureInPictureState(allowManualStart: true)
		#endif
		Logger.shared.log(
			"PiP: engine asked to start (duration=\(getDuration()) playing=\(!isPaused()))",
			type: "Info")
		guard let pipController else {
			Logger.shared.log(
				"PiP: start refused — hosted playback has not rendered its first frame",
				type: "Warn")
			return
		}
		pipController.startPictureInPicture()
	}

	func stopPictureInPicture() {
		pipController?.stopPictureInPicture()
	}

	/// A device capability, resolved once on first use: AVKit's answer once held main for 4 s from
	/// PlayerTopBar's body. Never warmed off main: main would wait on this while AVKit waits on main.
	private static let pictureInPictureSupported =
		AVPictureInPictureController.isPictureInPictureSupported()

	func isPictureInPictureSupported() -> Bool {
		return MPVPlayerEngine.pictureInPictureSupported
	}

	func isPictureInPictureActive() -> Bool {
		return pipController?.isPictureInPictureActive ?? false
	}

	#if os(iOS)
	private func reconcilePictureInPictureState(
		allowManualStart: Bool = false
	) {
		guard !isShutDown,
			  isPictureInPictureHostVisible,
			  pictureInPictureAutoStartEnabled || allowManualStart,
			  hasRenderedFirstFrame else {
			pipController?.setAutoStartEnabled(false)
			return
		}

		if pipController == nil {
			let controller = PiPController(
				sampleBufferDisplayLayer: displayLayer,
				delegate: self
			)
			pipController = controller
			Logger.shared.log(
				"PiP: controller prepared after hosted playback became ready "
					+ "(position=\(cachedPosition) duration=\(cachedDuration))",
				type: "Info")
		}
		pipController?.setAutoStartEnabled(pictureInPictureAutoStartEnabled)
	}
	#endif

	/// Completion fires on the renderer's mpv queue: hop to main before touching UI.
	func getSubtitleTracks(completion: @escaping ([[String: Any]]) -> Void) {
		guard let renderer else { return completion([]) }
		renderer.getSubtitleTracks(completion: completion)
	}

	func setSubtitleTrack(_ trackId: Int) {
		renderer?.setSubtitleTrack(trackId)
	}

	func disableSubtitles() {
		renderer?.disableSubtitles()
	}

	func getCurrentSubtitleTrack(completion: @escaping (Int) -> Void) {
		guard let renderer else { return completion(0) }
		renderer.getCurrentSubtitleTrack(completion: completion)
	}

	func addSubtitleFile(url: String, select: Bool = true) {
		renderer?.addSubtitleFile(url: url, select: select)
	}

	/// Completion fires on the renderer's mpv work queue (see getSubtitleTracks).
	func getAudioTracks(completion: @escaping ([[String: Any]]) -> Void) {
		guard let renderer else { return completion([]) }
		renderer.getAudioTracks(completion: completion)
	}

	func setAudioTrack(_ trackId: Int) {
		renderer?.setAudioTrack(trackId)
	}

	func getCurrentAudioTrack(completion: @escaping (Int) -> Void) {
		guard let renderer else { return completion(0) }
		renderer.getCurrentAudioTrack(completion: completion)
	}

	func setSubtitlePosition(_ position: Int) {
		renderer?.setSubtitlePosition(position)
	}

	/// Points at the foot of the screen the subtitles stay above.
	func setSubtitleClearance(_ points: CGFloat) {
		renderer?.setSubtitleClearance(points)
	}

	func setSubtitlesHidden(_ hidden: Bool) {
		renderer?.setSubtitlesHidden(hidden)
	}

	func setSubtitleScale(_ scale: Double) {
		renderer?.setSubtitleScale(scale)
	}

	func setSubtitleDelay(_ seconds: Double) {
		renderer?.setSubtitleDelay(seconds)
	}

	func setAudioDelay(_ seconds: Double) {
		renderer?.setAudioDelay(seconds)
	}

	/// Software gain in percent: 100 = neutral, above amplifies (mpv softvol).
	func setVolumeBoost(_ percent: Int) {
		renderer?.setVolumeBoost(percent)
	}

	/// Speech-clarity EQ toggle (bass cut + presence boost via mpv af/lavfi).
	func setDialogueBoost(_ enabled: Bool) {
		renderer?.setDialogueBoost(enabled)
	}

	/// Accessibility mono downmix (mpv audio-channels).
	func setMonoDownmix(_ enabled: Bool) {
		renderer?.setMonoDownmix(enabled)
	}

	func setSubtitleMarginY(_ margin: Int) {
		renderer?.setSubtitleMarginY(margin)
	}

	func setSubtitleAlignX(_ alignment: String) {
		renderer?.setSubtitleAlignX(alignment)
	}

	func setSubtitleAlignY(_ alignment: String) {
		renderer?.setSubtitleAlignY(alignment)
	}

	func setSubtitleFontSize(_ size: Int) {
		renderer?.setSubtitleFontSize(size)
	}

	func setSubtitleStyle(config: [String: Any]) {
		renderer?.setSubtitleStyle(config: config)
	}

	func setSubtitleBackgroundColor(_ color: String) {
		renderer?.setSubtitleBackgroundColor(color)
	}

	func setSubtitleBorderStyle(_ style: String) {
		renderer?.setSubtitleBorderStyle(style)
	}

	func setSubtitleAssOverride(_ mode: String) {
		renderer?.setSubtitleAssOverride(mode)
	}

	func setZoomedToFill(_ zoomed: Bool) {
		_isZoomedToFill = zoomed
		displayLayer.videoGravity = zoomed ? .resizeAspectFill : .resizeAspect
		renderer?.syncSubtitleLayerFrame()
	}

	func isZoomedToFill() -> Bool {
		return _isZoomedToFill
	}

	/// Completion fires on the renderer's mpv work queue (see getSubtitleTracks).
	func getTechnicalInfo(completion: @escaping ([String: Any]) -> Void) {
		guard let renderer else { return completion([:]) }
		renderer.getTechnicalInfo(completion: completion)
	}
}

extension MPVPlayerEngine: MPVLayerRendererDelegate {
	func renderer(_: MPVLayerRenderer, didUpdatePosition position: Double, duration: Double, cacheSeconds: Double, loadGeneration: UInt) {
		// From before the latest loadVideo() reached mpv: the outgoing file's clock.
		guard loadGeneration == self.loadGeneration else {
			droppedReplacedFileUpdates += 1
			return
		}
		// One line per load, not per tick: the app log keeps 1000 entries.
		if droppedReplacedFileUpdates > 0 {
			Logger.shared.log(
				"Dropped \(droppedReplacedFileUpdates) position update(s) from the replaced file",
				type: "Info"
			)
			droppedReplacedFileUpdates = 0
		}
		let durationChanged = abs(duration - cachedDuration) > 0.001
		cachedPosition = position
		cachedDuration = duration

		DispatchQueue.main.async { [weak self] in
			// A loadVideo() can land between the two hops.
			guard let self, loadGeneration == self.loadGeneration else { return }

			if durationChanged {
				self.pipController?.updatePlaybackState()
			}
			self.pipController?.checkRangeDrift(position: position, playing: self.intendedPlayState)

			self.delegate?.engine(self, didUpdateProgress: position, duration: duration, cacheSeconds: cacheSeconds)
		}
	}

	func renderer(_: MPVLayerRenderer, didChangePause isPaused: Bool) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }

			print("[MPV] didChangePause: isPaused=\(isPaused), cachedDuration=\(self.cachedDuration)")
			self.pipController?.updatePlaybackState()
			self.syncNowPlaying(isPlaying: !isPaused)
			self.delegate?.engine(self, didChangePause: isPaused)
		}
	}

	func renderer(_: MPVLayerRenderer, didChangeLoading isLoading: Bool) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			self.delegate?.engine(self, didChangeLoading: isLoading)
		}
	}

	func renderer(_: MPVLayerRenderer, didBecomeReadyToSeek ready: Bool) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			self.delegate?.engine(self, didBecomeReadyToSeek: ready)
		}
	}

	func renderer(_: MPVLayerRenderer, didBecomeTracksReady ready: Bool) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			self.delegate?.engine(self, didBecomeTracksReady: ready)
		}
	}

	func renderer(_: MPVLayerRenderer, didDetectHDRMode mode: HDRMode, fps: Double) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			self.delegate?.engine(self, didDetectHDRMode: mode, fps: fps)
		}
	}

	func renderer(_: MPVLayerRenderer, didSelectAudioOutput audioOutput: String) {
		print("[MPV] Audio output ready (\(audioOutput)), syncing Now Playing")
		// mpv's audio unit reconfigures the shared session; until ours is re-applied the system drops Now Playing,
		// and mpv's movie mode takes the volume away on wired headphones. Only while play is asked: the event also
		// comes for a filter change, and a paused video must not stop another app. play() asks for it again.
		guard intendedPlayState else { return }
		activateAudioSession { [weak self] in
			// A shutdown in between has cleared Now Playing; leave it cleared.
			guard let self, !self.isShutDown else { return }
			self.syncNowPlaying(isPlaying: self.intendedPlayState)
		}
	}

	func rendererPlaybackDidRestart(
		_: MPVLayerRenderer,
		loadGeneration: UInt
	) {
		guard loadGeneration == self.loadGeneration else { return }
		#if os(iOS)
		hasRenderedFirstFrame = true
		reconcilePictureInPictureState()
		#endif
		// A seek landed: the position the PiP time range was built from is stale.
		pipController?.updatePlaybackState()
	}

	func rendererDidReachEnd(_: MPVLayerRenderer) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			self.delegate?.engineDidReachEnd(self)
		}
	}

	func renderer(_: MPVLayerRenderer, didFailWithError message: String, loadGeneration: UInt) {
		DispatchQueue.main.async { [weak self] in
			// A replaced or closed file's failure is not the current one's.
			guard let self, loadGeneration == self.loadGeneration else { return }
			self.delegate?.engine(self, didFailWithError: message)
		}
	}
}

extension MPVPlayerEngine: PiPControllerDelegate {
	func pipController(_ controller: PiPController, willStartPictureInPicture: Bool) {
		Logger.shared.log("PiP: will start", type: "Info")
		pictureInPictureStopIsRestore = false
		isPictureInPictureStopping = false
		isPictureInPictureStarting = true
		pipController?.updatePlaybackState(force: true)

		// Zoomed video doesn't display correctly in PiP.
		if _isZoomedToFill {
			displayLayer.videoGravity = .resizeAspect
			renderer?.syncSubtitleLayerFrame()
		}
	}

	func pipController(_ controller: PiPController, didStartPictureInPicture: Bool) {
		Logger.shared.log("PiP: did start = \(didStartPictureInPicture)", type: "Info")
		isPictureInPictureStarting = false
		pipController?.updatePlaybackState(force: true)
		// `didStartPictureInPicture` is false when AVKit failed to start.
		delegate?.engine(self, didChangePictureInPicture: didStartPictureInPicture)
	}

	func pipController(_ controller: PiPController, willStopPictureInPicture: Bool) {
		Logger.shared.log("PiP: will stop", type: "Info")
		isPictureInPictureStopping = true
	}

	func pipController(_ controller: PiPController, didStopPictureInPicture: Bool) {
		Logger.shared.log("PiP: did stop", type: "Info")
		isPictureInPictureStarting = false
		pipController?.updatePlaybackState()

		if _isZoomedToFill {
			displayLayer.videoGravity = .resizeAspectFill
			renderer?.syncSubtitleLayerFrame()
		}
		// The controls overlay re-mounts once PiP has fully stopped.
		delegate?.engine(self, didChangePictureInPicture: false)
		pictureInPictureStopIsRestore = false
		isPictureInPictureStopping = false
	}

	func pipController(_ controller: PiPController, restoreUserInterfaceForPictureInPictureStop completionHandler: @escaping (Bool) -> Void) {
		Logger.shared.log("PiP: restore user interface requested", type: "Info")
		pictureInPictureStopIsRestore = true
		completionHandler(true)
	}

	#if os(iOS)
	func pipController(_ controller: PiPController, didChangeVisibility visible: Bool) {
		guard controller === pipController else { return }
		if visible {
			retryVideoToolboxInBackgroundPiP()
		} else {
			renderer?.cancelVideoToolboxWakeRetry(.pictureInPicture)
		}
	}
	#endif

	func pipControllerPlay(_ controller: PiPController) {
		print("PiP play requested")
		#if os(iOS)
		retryVideoToolboxInBackgroundPiP()
		#endif
		requestPlaying(true)
	}

	func pipControllerPause(_ controller: PiPController) {
		print("PiP pause requested")
		requestPlaying(false)
	}

	func pipController(_ controller: PiPController, skipByInterval interval: CMTime) {
		let seconds = CMTimeGetSeconds(interval)
		print("PiP skip by interval: \(seconds)")
		requestSeek(by: seconds)
	}

	func pipControllerIsPlaying(_ controller: PiPController) -> Bool {
		// Use intended state to ignore transient pauses during seeking
		return intendedPlayState
	}

	func pipControllerDuration(_ controller: PiPController) -> Double {
		return getDuration()
	}

	func pipControllerCurrentPosition(_ controller: PiPController) -> Double {
		// Read from any thread: the renderer's copy is the locked one.
		return renderer?.cachedPosition ?? cachedPosition
	}
}
