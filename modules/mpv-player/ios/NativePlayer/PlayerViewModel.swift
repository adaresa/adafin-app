import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

/// Engine callbacks into SwiftUI state, each also emitted to JS. Engine callbacks
/// and UI intents both arrive on main, so no locking is needed.
final class PlayerViewModel: NSObject, ObservableObject {
	weak var engine: ChromeEngine? {
		didSet {
			capabilities = ChromeCapabilities.of(
				isRemote: isRemoteEngine(engine),
				pictureInPictureSupported: pictureInPictureSupported(by: engine),
				canChangeSpeed: engine?.canChangeSpeed ?? true
			)
		}
	}

	/// nil for an engine without a screen, so its rendering calls (PiP included) do nothing.
	var rendering: RenderingEngine? { engine as? RenderingEngine }

	/// Taken once when the engine is set, as on Android, not at every SwiftUI read.
	private(set) var capabilities = ChromeCapabilities.of(
		isRemote: false, pictureInPictureSupported: false, canChangeSpeed: true
	)

	/// What the technical info overlay shows: empty for an engine without a screen.
	func technicalInfo(completion: @escaping ([String: Any]) -> Void) {
		readTechnicalInfo(from: engine, completion: completion)
	}
	var emit: ((String, [String: Any]) -> Void)?
	var onDismissRequested: ((PlayerDismissReason) -> Void)?
	/// Set by the view controller — it owns the orientation mask.
	var onRotateRequested: (() -> Void)?
	/// tvOS: set by the view controller, which owns the AVDisplayManager.
	var onHDRModeDetected: ((HDRMode, Double) -> Void)?

	// MARK: - Playback state

	@Published var isPlaying = false
	@Published var isBuffering = true
	@Published var isReadyToSeek = false
	/// From the renderer (~1Hz), seconds. Not published: no view renders it.
	var position: Double = 0
	@Published var duration: Double = 0
	/// Views that render the ticking values observe `time` (see PlaybackTimeModel).
	let time = PlaybackTimeModel()

	/// For internal logic only; views observe `time`.
	var displayPosition: Double {
		get { time.displayPosition }
		set { time.displayPosition = newValue }
	}
	var cacheSeconds: Double {
		get { time.cacheSeconds }
		set { time.cacheSeconds = newValue }
	}
	@Published var speed: Double = 1.0
	/// Press-and-hold speed-up; never persisted (no onSpeedChange).
	@Published var isHoldSpeedActive = false
	@Published var isPipActive = false
	@Published var errorMessage: String?
	@Published var isZoomedToFill = false
	@Published var subtitleScale: Double = 1.0
	@Published var subtitleScaleLocked = false
	@Published var subtitlesAtTop = false
	/// These five are per item: reset when it changes, re-applied on every swap
	/// because mpv properties persist on the handle across loadfile.
	@Published var subtitleDelay: Double = 0
	@Published var audioDelay: Double = 0
	@Published var volumeBoostPercent = 100
	@Published var dialogueBoostEnabled = false
	@Published var monoAudioEnabled = false

	// MARK: - UI state

	@Published var controlsVisible = true
	/// Lock mode: taps only reveal the unlock pill. Survives episode changes on purpose.
	@Published var controlsLocked = false
	@Published var unlockButtonRevealed = false
	/// Shown alone for a moment on a hardware volume press while the chrome is hidden.
	@Published var volumeSliderRevealed = false
	/// Shown alone as feedback for a brightness drag while the chrome is hidden.
	@Published var brightnessSliderRevealed = false
	@Published var isScrubbing = false
	@Published var scrubPosition: Double = 0
	@Published var showTechnicalInfo = false
	@Published var showEpisodeList = false
	#if os(iOS)
	/// The panel over the video, which keeps the controls up and playback going.
	@Published var panel: PlayerPanelKind?
	private(set) var accent = PlayerAccent()
	private(set) var subtitlePlace = SubtitlePlace()
	private var subtitleDropTask: Task<Void, Never>?
	#endif
	@Published var syncPlay: SyncPlayStateRecord?
	@Published var showSyncPlayQueue = false
	let syncPlayScheduler = SyncPlayCommandScheduler()
	var pendingSeekTarget: Double?
	var isSyncPlayActive: Bool { syncPlay != nil }
	@Published var showSubtitleScaleControl = false
	#if os(tvOS)
	/// See flashSeekFeedback().
	@Published var seekFeedbackVisible = false
	var seekFeedbackTask: Task<Void, Never>?
	#endif
	#if os(iOS)
	/// The last double-tap jump (true = forward) while its pill shows, over clean video too.
	@Published var doubleTapSeekForward: Bool?
	var doubleTapSeekFeedbackTask: Task<Void, Never>?
	#endif
	@Published var showSubtitleSearch = false

	// MARK: - Content state

	@Published var metadata: MetadataRecord?
	@Published var chapters: [ChapterRecord] = []
	@Published var segments: [MediaSegmentRecord] = []
	@Published var activeSegment: MediaSegmentRecord?
	/// Shown for a few seconds after an auto-skip, which otherwise looks like a jump.
	@Published var skippedSegmentNotice: String?

	/// So a position bouncing back inside a segment cannot loop the seek.
	var autoSkippedSegmentIds: Set<String> = []
	/// Seeking a transcode at its first frame asks for a segment it has not made
	/// yet and stalls, so auto-skip waits for stable playback (AUTO_SKIP_ARM_DELAY_MS in JS).
	var autoSkipStableSince: Date?
	var noticeDismissTask: Task<Void, Never>?
	@Published var nextEpisode: NextEpisodeRecord?
	/// Non-nil while the next-episode countdown card is up.
	@Published var countdownRemaining: Double?
	/// Shown at EOF once the autoplay episode cap is reached.
	@Published var showStillWatching = false
	@Published var subtitleMenu: [TrackMenuItemRecord] = []
	@Published var audioMenu: [TrackMenuItemRecord] = []
	@Published var qualityMenu: [TrackMenuItemRecord] = []
	// Pushed by JS through updateSubtitleSearch.
	@Published var subtitleSearchStatus = "idle"
	@Published var subtitleSearchResults: [SubtitleSearchResultRecord] = []
	@Published var subtitleSearchError: String?
	@Published var subtitleSearchLanguage = "eng"
	/// Result id a download is in flight for (row spinner).
	@Published var downloadingResultId: String?
	@Published var episodeList: [EpisodeListItemRecord] = []
	/// Custom proxy auth headers for the thumbnails above (see RemoteImage).
	@Published var imageHeaders: [String: String]?
	@Published var trickplay: TrickplayProvider?
	/// Only the preset is published: the countdown is a wall-clock deadline, so no
	/// tick rebuilds the menu-bearing bar.
	@Published private(set) var sleepTimerMinutes: Int?

	/// mpv's own mute. Belongs to the session, so it survives a swap; the renderer
	/// re-applies it when mpv is re-created.
	@Published private(set) var isPlayerMuted = false

	/// Output volume at zero or mpv muted, as `useMuteState` in JS.
	@Published private(set) var isMuted = false

	#if os(iOS)
	/// iOS only: on tvOS the TV or receiver owns volume and brightness.
	let volumeController = SystemVolumeController()
	let brightnessController = SystemBrightnessController()
	#endif

	private(set) var playMethod: String?
	private(set) var transcodeReasons: [String] = []
	private(set) var seekForwardSec: Double = 10
	private(set) var seekBackwardSec: Double = 10
	private(set) var hapticsEnabled = true
	private(set) var showVolumeSlider = true
	private(set) var showBrightnessSlider = true
	private(set) var horizontalSwipeSeekEnabled = true
	private(set) var brightnessSwipeEnabled = true
	private(set) var volumeSwipeEnabled = true
	private(set) var holdToSpeedEnabled = true
	private(set) var holdToSpeedRate: Double = 2.0
	private(set) var pinchToZoomEnabled = true
	private(set) var doubleTapToSeekEnabled = false
	private(set) var confirmExitEnabled = true
	private(set) var technicalInfoEnabled = false
	private(set) var subtitleSearchEnabled = false
	private(set) var subtitleSearchLanguages: [SubtitleSearchLanguageRecord] = []
	private(set) var videoWidth: Int?
	private(set) var videoHeight: Int?
	private(set) var uiStrings: [String: String] = [:]

	/// Localized label from JS i18n with an English fallback.
	func str(_ key: String, _ fallback: String) -> String {
		let value = uiStrings[key]
		return (value?.isEmpty == false) ? value! : fallback
	}

	// MARK: - Internals

	var autoHideTask: Task<Void, Never>?
	var countdownTask: Task<Void, Never>?
	private var volumeRevealTask: Task<Void, Never>?
	private var brightnessRevealTask: Task<Void, Never>?
	private var unlockRevealTask: Task<Void, Never>?
	private var sleepTimerTask: Task<Void, Never>?
	/// Read at render time; not @Published, as a 1Hz tick would rebuild menu views.
	private(set) var sleepTimerEndDate: Date?
	/// Throttle for touchInteractionOccurred.
	private var lastTouchResetTime: CFTimeInterval = 0
	/// A haptic tick fires when the chapter under the thumb changes.
	var lastScrubChapterIndex: Int?
	#if os(iOS)
	lazy var selectionGenerator = UISelectionFeedbackGenerator()
	#endif
	private var displayLink: CADisplayLink?
	var lastTickTimestamp: CFTimeInterval = 0
	/// mpv reports unpaused while still loading; without this the clock counts up
	/// from the seed position and snaps back on the first real tick.
	var hasAuthoritativePosition = false
	/// Sticky until the next load().
	var countdownCanceled = false
	/// An episode change was already emitted for this item. Without it the next tick
	/// re-arms while JS negotiates and a second onNextEpisodeRequested fires mid-swap.
	var countdownFired = false
	/// The next progress tick reports didSeek, so JS reports at once.
	var pendingSeekReport = false
	var speedBeforeHold: Double?
	/// Gates the countdownCanceled reset.
	var currentItemId: String?
	var isTearingDown = false
	var wasPlayingBeforeScrub = false
	/// The group's last command left this decoder playing; a pause now did not come from the group.
	var syncPlayExpectsPlaying = false
	/// A pause from the PiP window, held until it is clear the window is not closing.
	var pendingPipPause: DispatchWorkItem?
	/// Long enough for AVKit to announce the stop, short enough to pass as a press.
	static let pipPauseHold: TimeInterval = 0.4
	/// See SyncPlayPipSkipBracket: the pauses AVKit sends with a PiP skip.
	var pipSkipBracket = SyncPlayPipSkipBracket()
	#if os(iOS)
	private lazy var impactGenerator = UIImpactFeedbackGenerator(style: .light)
	#endif

	private let autoHideDelay: TimeInterval = 4
	/// SwiftUI cannot see a UIMenu open, and hiding unmounts the bar and greys the
	/// menu, so opening one buys a long grace.
	private let menuAutoHideDelay: TimeInterval = 15
	/// Mirrors utils/subtitles.ts for mobile iOS MPV.
	let subtitleScaleMultiplier = 0.6 * 1.25 * 1.35

	/// tvOS uses focusable presets; iOS uses the in-player slider.
	static let subtitleScalePresets: [Double] = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]
	/// Seconds; positive delays the track.
	static let syncOffsetPresets: [Double] = [-5, -2, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 2, 5]
	static let volumeBoostPresets: [Int] = [100, 125, 150, 200]
	static let sleepTimerPresetMinutes: [Int] = [15, 30, 45, 60, 90, 120]

	override init() {
		super.init()
		#if os(iOS)
		volumeController.onExternalChange = { [weak self] in
			self?.revealVolumeSliderTransiently()
		}
		// Mute changes go to JS (subtitlesOnMute). iOS only: tvOS volume is invisible to the app.
		muteDetectionCancellable = volumeController.$volume
			.removeDuplicates()
			.sink { [weak self] value in
				self?.detectMuteTransition(volume: value)
			}
		#endif
	}

	#if os(iOS)
	private var muteDetectionCancellable: AnyCancellable?
	private var lastVolumeForMuteDetection: Double?

	private func detectMuteTransition(volume: Double) {
		let isSeed = lastVolumeForMuteDetection == nil
		lastVolumeForMuteDetection = volume
		refreshMuteState(emitting: !isSeed)
	}
	#endif

	// MARK: - Mute

	/// Always false on tvOS: the volume lives in the TV or the receiver.
	private var deviceMuted: Bool {
		#if os(iOS)
		guard let volume = lastVolumeForMuteDetection else { return false }
		return volume <= 0.0001
		#else
		return false
		#endif
	}

	private var lastEmittedMute: Bool?

	/// `emitting` is false for the seed delivery at init, so a player opened muted fires no event.
	private func refreshMuteState(emitting: Bool = true) {
		let muted = deviceMuted || isPlayerMuted
		isMuted = muted
		let changed = muted != lastEmittedMute
		lastEmittedMute = muted
		guard emitting, changed else { return }
		emit?("onMuteStateChanged", [
			"muted": muted,
			"positionSec": displayPosition,
		])
	}

	/// Mutes mpv, leaving the output volume alone: the only mute path on tvOS.
	func toggleMute() {
		isPlayerMuted.toggle()
		engine?.setMute(isPlayerMuted)
		haptic()
		refreshMuteState()
	}

	func haptic() {
		#if os(iOS)
		guard hapticsEnabled else { return }
		impactGenerator.impactOccurred()
		#endif
	}

	// MARK: - Config application

	func apply(config: PlayerPresentConfigRecord) {
		syncPlayExpectsPlaying = false
		// Same-item swaps (track or bitrate renegotiation) keep the per-item state.
		let newItemId = config.metadata?.itemId
		if newItemId == nil || newItemId != currentItemId {
			countdownCanceled = false
			countdownFired = false
			subtitleDelay = 0
			audioDelay = 0
			volumeBoostPercent = 100
			dialogueBoostEnabled = false
			monoAudioEnabled = false
			subtitleSearchStatus = "idle"
			subtitleSearchResults = []
			subtitleSearchError = nil
			downloadingResultId = nil
			subtitleSearchLanguage = config.ui.subtitleSearchDefaultLanguage
		}
		currentItemId = newItemId
		metadata = config.metadata
		imageHeaders = config.imageHeaders
		chapters = config.chapters.sorted { $0.startSec < $1.startSec }
		segments = config.segments
		nextEpisode = config.nextEpisode
		episodeList = config.episodeList
		subtitleMenu = config.tracks?.subtitles ?? []
		audioMenu = config.tracks?.audio ?? []
		qualityMenu = config.tracks?.quality ?? []
		trickplay = config.trickplay.map { TrickplayProvider(config: $0) }
		playMethod = config.stream.playMethod
		transcodeReasons = config.stream.transcodeReasons
		videoWidth = config.stream.videoWidth
		videoHeight = config.stream.videoHeight
		// Persisted settings arrive unvalidated; a non-finite value would poison seek targets.
		seekForwardSec = config.ui.seekForwardSec.isFinite ? max(1, config.ui.seekForwardSec) : 10
		seekBackwardSec = config.ui.seekBackwardSec.isFinite ? max(1, config.ui.seekBackwardSec) : 10
		hapticsEnabled = config.ui.hapticsEnabled
		showVolumeSlider = config.ui.showVolumeSlider
		showBrightnessSlider = config.ui.showBrightnessSlider
		horizontalSwipeSeekEnabled = config.ui.horizontalSwipeSeekEnabled
		brightnessSwipeEnabled = config.ui.brightnessSwipeEnabled
		volumeSwipeEnabled = config.ui.volumeSwipeEnabled
		holdToSpeedEnabled = config.ui.holdToSpeedEnabled
		holdToSpeedRate = config.ui.holdToSpeedRate
		pinchToZoomEnabled = config.ui.pinchToZoomEnabled
		doubleTapToSeekEnabled = config.ui.doubleTapToSeekEnabled
		confirmExitEnabled = config.ui.confirmExitEnabled
		technicalInfoEnabled = config.ui.technicalInfoEnabled
		subtitleSearchEnabled = config.ui.subtitleSearchEnabled
		subtitleSearchLanguages = config.ui.subtitleSearchLanguages
		subtitleScale = config.subtitleStyle?.scale ?? 1.0
		subtitleScaleLocked = config.subtitleStyle?.scaleLocked ?? false
		subtitlesAtTop = config.subtitleStyle?.alignY == "top"
		uiStrings = config.ui.strings
		#if os(iOS)
		accent = PlayerAccent(config.ui.colors)
		#endif
		updateSyncPlay(config.syncPlay)
		position = config.stream.startPositionSec ?? 0
		displayPosition = position
		hasAuthoritativePosition = false
		showControls()
	}

	/// Before an in-place stream swap; the view controller stays presented.
	func prepareForReload() {
		cancelSyncPlayCommands()
		pendingSeekTarget = nil
		// startStream rewrites the speed from the new config; a release after must not restore a stale one.
		isHoldSpeedActive = false
		speedBeforeHold = nil
		isBuffering = true
		isReadyToSeek = false
		isScrubbing = false
		scrubPosition = 0
		duration = 0
		cacheSeconds = 0
		activeSegment = nil
		cancelCountdownTask()
		countdownRemaining = nil
		showStillWatching = false
		showEpisodeList = false
		#if os(iOS)
		panel = nil
		#endif
		// A subtitle download lands through this reload, so the sheet is done.
		showSubtitleSearch = false
		downloadingResultId = nil
		errorMessage = nil
	}

	// MARK: - Late-arriving data pushes (from JS)

	func updateSegments(_ newSegments: [MediaSegmentRecord]) {
		segments = newSegments
		// A new set: auto-skip runs again and re-earns its arming delay.
		autoSkippedSegmentIds.removeAll()
		autoSkipStableSince = nil
	}

	func updateNextEpisode(_ next: NextEpisodeRecord?) {
		nextEpisode = next
	}

	func updateChapters(_ newChapters: [ChapterRecord]) {
		chapters = newChapters.sorted { $0.startSec < $1.startSec }
	}

	func updateTrickplay(_ config: TrickplayRecord?) {
		trickplay = config.map { TrickplayProvider(config: $0) }
	}

	func updateTrackMenus(_ menus: TrackMenusRecord) {
		subtitleMenu = menus.subtitles
		audioMenu = menus.audio
		qualityMenu = menus.quality
	}

	func updateMetadata(_ newMetadata: MetadataRecord) {
		metadata = newMetadata
	}

	func updateEpisodeList(_ episodes: [EpisodeListItemRecord]) {
		episodeList = episodes
	}

	// MARK: - User intents

	func toggleControls() {
		if controlsLocked {
			// Locked chrome swallows taps; they only toggle the unlock pill.
			if unlockButtonRevealed {
				unlockRevealTask?.cancel()
				unlockButtonRevealed = false
			} else {
				revealUnlockButton()
			}
			return
		}
		if controlsVisible {
			controlsVisible = false
			autoHideTask?.cancel()
		} else {
			showControls()
		}
	}

	/// Locked controls stay locked whatever asks for them (a pause, which an
	/// unplugged display or headphones cause, a new item, an error, whose card
	/// shows on its own): only unlocking shows them.
	func showControls() {
		guard !controlsLocked else { return }
		controlsVisible = true
		scheduleAutoHide()
	}

	/// Every control interaction calls this to keep the overlay up.
	func scheduleAutoHide(delay: TimeInterval? = nil) {
		autoHideTask?.cancel()
		let effectiveDelay = delay ?? autoHideDelay
		autoHideTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: UInt64(effectiveDelay * 1_000_000_000))
			guard !Task.isCancelled, let self else { return }
			await MainActor.run {
				if self.canAutoHide {
					self.controlsVisible = false
				} else {
					self.scheduleAutoHide()
				}
			}
		}
	}

	private var canAutoHide: Bool {
		#if os(iOS)
		// Controls that leave mid-read take the reader's place on the screen with them.
		if panel != nil || UIAccessibility.isVoiceOverRunning { return false }
		#endif
		return isPlaying && !isScrubbing && !isBuffering && !showEpisodeList
			&& !showSyncPlayQueue && !showSubtitleScaleControl && !showTechnicalInfo && errorMessage == nil
	}

	#if os(iOS)
	/// Lifts the subtitles clear of the controls: up at once, down only when those have faded.
	func placeSubtitles(_ place: SubtitlePlace) {
		subtitleDropTask?.cancel()
		let lower = place.clearance < subtitlePlace.clearance
		subtitleDropTask = Task { @MainActor [weak self] in
			if lower { try? await Task.sleep(nanoseconds: 320_000_000) }
			guard !Task.isCancelled, let self else { return }
			self.subtitlePlace = place
			self.rendering?.setSubtitleClearance(place.clearance)
			self.applySubtitleScale()
		}
	}
	#endif

	func menuInteractionStarted() {
		scheduleAutoHide(delay: menuAutoHideDelay)
	}

	/// Re-arms auto-hide at touch-down: the per-action calls fire on touch-up, so the
	/// chrome could vanish mid-press. Throttled, as drags send a touch every frame.
	func touchInteractionOccurred() {
		guard controlsVisible, !controlsLocked else { return }
		let now = CACurrentMediaTime()
		guard now - lastTouchResetTime > 0.5 else { return }
		lastTouchResetTime = now
		scheduleAutoHide()
	}

	func togglePlayPause() {
		guard let engine else { return }
		haptic()
		if isSyncPlayActive {
			syncPlayAction(engine.isPaused() ? "play" : "pause")
			return
		}
		if engine.isPaused() {
			engine.play()
		} else {
			engine.pause()
		}
		scheduleAutoHide()
	}

	// MARK: - Sync offsets, volume boost, rotation

	func setSubtitleDelay(_ seconds: Double) {
		subtitleDelay = seconds
		rendering?.setSubtitleDelay(seconds)
		scheduleAutoHide()
	}

	func setAudioDelay(_ seconds: Double) {
		audioDelay = seconds
		engine?.setAudioDelay(seconds)
		scheduleAutoHide()
	}

	func setVolumeBoost(_ percent: Int) {
		volumeBoostPercent = percent
		engine?.setVolumeBoost(percent)
		scheduleAutoHide()
	}

	func toggleDialogueBoost() {
		haptic()
		dialogueBoostEnabled.toggle()
		engine?.setDialogueBoost(dialogueBoostEnabled)
		scheduleAutoHide()
	}

	func toggleMonoAudio() {
		haptic()
		monoAudioEnabled.toggle()
		engine?.setMonoDownmix(monoAudioEnabled)
		scheduleAutoHide()
	}

	func requestRotate() {
		haptic()
		onRotateRequested?()
		scheduleAutoHide()
	}

	// MARK: - Lock mode

	func lockControls() {
		haptic()
		controlsLocked = true
		controlsVisible = false
		autoHideTask?.cancel()
		// Brief confirmation so the lock doesn't look like a plain hide.
		revealUnlockButton()
	}

	func unlockControls() {
		haptic()
		unlockRevealTask?.cancel()
		unlockButtonRevealed = false
		controlsLocked = false
		showControls()
	}

	private func revealUnlockButton() {
		unlockButtonRevealed = true
		unlockRevealTask?.cancel()
		unlockRevealTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 2_500_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.unlockButtonRevealed = false }
		}
	}

	// MARK: Zoom to fill

	func toggleZoomToFill() {
		guard capabilities.zoom else { return }
		haptic()
		isZoomedToFill.toggle()
		applyZoomState()
		scheduleAutoHide()
	}

	// MARK: Pinch to zoom

	/// The surface drag stands down while set, so a pinch's spread does not scrub or
	/// change volume. Not @Published: no view renders it.
	private(set) var isPinching = false
	/// One zoom flip per pinch.
	private var pinchActionTaken = false

	func pinchBegan() {
		guard pinchToZoomEnabled, capabilities.zoom, !controlsLocked, !showStillWatching,
			errorMessage == nil
		else { return }
		isPinching = true
		pinchActionTaken = false
		// The second finger lands after the first moved: drop the scrub that may have started.
		cancelScrub()
	}

	func pinchChanged(scale: Double) {
		guard isPinching, !pinchActionTaken else { return }
		if scale > 1.12, !isZoomedToFill {
			pinchActionTaken = true
			toggleZoomToFill()
		} else if scale < 0.88, isZoomedToFill {
			pinchActionTaken = true
			toggleZoomToFill()
		}
	}

	func pinchEnded() {
		isPinching = false
		pinchActionTaken = false
	}

	// MARK: Volume slider reveal

	/// The hidden MPVolumeView suppresses the system HUD, so this is the only feedback.
	func revealVolumeSliderTransiently() {
		guard showVolumeSlider, !isTearingDown else { return }
		volumeSliderRevealed = true
		volumeRevealTask?.cancel()
		volumeRevealTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 1_000_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.volumeSliderRevealed = false }
		}
	}

	func revealBrightnessSliderTransiently() {
		guard showBrightnessSlider, capabilities.brightness, !isTearingDown else { return }
		brightnessSliderRevealed = true
		brightnessRevealTask?.cancel()
		brightnessRevealTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 1_000_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.brightnessSliderRevealed = false }
		}
	}

	// MARK: PiP / close

	func togglePictureInPicture() {
		guard let rendering else {
			Logger.shared.log("PiP: button pressed without a local engine", type: "Error")
			return
		}
		Logger.shared.log(
			"PiP: button pressed (active=\(rendering.isPictureInPictureActive()))", type: "Info")
		if rendering.isPictureInPictureActive() {
			rendering.stopPictureInPicture()
		} else {
			rendering.startPictureInPicture()
		}
		scheduleAutoHide()
	}

	func close() {
		haptic()
		onDismissRequested?(.closeButton)
	}

	func dismissError() {
		onDismissRequested?(.error)
	}

	// MARK: - Sleep timer

	/// Survives swaps: falling asleep in autoplay is the point. The deadline is
	/// wall-clock, so a stint in the background fires on return instead of drifting.
	func setSleepTimer(minutes: Int) {
		guard !isSyncPlayActive else { return }
		haptic()
		sleepTimerTask?.cancel()
		sleepTimerMinutes = minutes
		sleepTimerEndDate = Date().addingTimeInterval(TimeInterval(minutes) * 60)
		sleepTimerTask = Task { [weak self] in
			while !Task.isCancelled {
				try? await Task.sleep(nanoseconds: 1_000_000_000)
				guard !Task.isCancelled, let self else { return }
				let fired: Bool = await MainActor.run {
					guard let end = self.sleepTimerEndDate else { return true }
					guard Date() >= end else { return false }
					self.sleepTimerMinutes = nil
					self.sleepTimerEndDate = nil
					self.sleepTimerTask = nil
					// Dismiss, not pause, so the idle timer lets the phone lock.
					self.onDismissRequested?(.programmatic)
					return true
				}
				if fired { return }
			}
		}
		scheduleAutoHide()
	}

	func cancelSleepTimer() {
		haptic()
		clearSleepTimer()
		scheduleAutoHide()
	}

	/// Without the feedback of a press: a group taking over clears it too.
	func clearSleepTimer() {
		sleepTimerTask?.cancel()
		sleepTimerTask = nil
		sleepTimerEndDate = nil
		sleepTimerMinutes = nil
	}

	// MARK: - Teardown

	func willTeardown() {
		cancelSyncPlayCommands()
		isTearingDown = true
		isHoldSpeedActive = false
		speedBeforeHold = nil
		autoHideTask?.cancel()
		cancelCountdownTask()
		sleepTimerTask?.cancel()
		volumeRevealTask?.cancel()
		brightnessRevealTask?.cancel()
		unlockRevealTask?.cancel()
		#if os(iOS)
		subtitleDropTask?.cancel()
		#endif
		stopDisplayLink()
	}

	// MARK: - Display-position interpolation

	func updateDisplayLinkState() {
		if isPlaying && !isTearingDown {
			startDisplayLink()
		} else {
			stopDisplayLink()
		}
	}

	private func startDisplayLink() {
		guard displayLink == nil else { return }
		let link = CADisplayLink(target: self, selector: #selector(displayLinkTick))
		link.preferredFrameRateRange = CAFrameRateRange(minimum: 10, maximum: 30, preferred: 30)
		link.add(to: .main, forMode: .common)
		displayLink = link
		lastTickTimestamp = CACurrentMediaTime()
	}

	private func stopDisplayLink() {
		displayLink?.invalidate()
		displayLink = nil
	}

	@objc private func displayLinkTick() {
		// Advance even while gated, or the gated span lands in one step.
		let now = CACurrentMediaTime()
		let elapsed = now - lastTickTimestamp
		lastTickTimestamp = now
		// Still while loading or rebuffering, or it drifts ahead and snaps back.
		guard isPlaying, !isScrubbing, !isBuffering, hasAuthoritativePosition else { return }
		var next = displayPosition + elapsed * speed
		if duration > 0 {
			next = min(next, duration)
		}
		displayPosition = next
	}
}
