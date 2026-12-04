import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

/// The ~30Hz clock, kept off PlayerViewModel: rebuilding the button behind an open UIMenu
/// greys out its items. The menu-bearing bars must never observe this object.
final class PlaybackTimeModel: ObservableObject {
	/// Interpolated between the renderer's 1Hz ticks, seconds. Never weaken the
	/// renderer's progress throttle instead: it is battery-critical.
	@Published var displayPosition: Double = 0
	@Published var cacheSeconds: Double = 0
}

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
	private var rendering: RenderingEngine? { engine as? RenderingEngine }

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
	private(set) var position: Double = 0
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
	@Published var syncPlay: SyncPlayStateRecord?
	@Published var showSyncPlayQueue = false
	private let syncPlayScheduler = SyncPlayCommandScheduler()
	private var pendingSeekTarget: Double?
	var isSyncPlayActive: Bool { syncPlay != nil }
	@Published var showSubtitleScaleControl = false
	#if os(tvOS)
	/// See flashSeekFeedback().
	@Published var seekFeedbackVisible = false
	private var seekFeedbackTask: Task<Void, Never>?
	#endif
	#if os(iOS)
	/// The last double-tap jump (true = forward) while its pill shows, over clean video too.
	@Published var doubleTapSeekForward: Bool?
	private var doubleTapSeekFeedbackTask: Task<Void, Never>?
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
	private var autoSkippedSegmentIds: Set<String> = []
	/// Seeking a transcode at its first frame asks for a segment it has not made
	/// yet and stalls, so auto-skip waits for stable playback (AUTO_SKIP_ARM_DELAY_MS in JS).
	private var autoSkipStableSince: Date?
	private var noticeDismissTask: Task<Void, Never>?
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

	private var autoHideTask: Task<Void, Never>?
	private var countdownTask: Task<Void, Never>?
	private var volumeRevealTask: Task<Void, Never>?
	private var brightnessRevealTask: Task<Void, Never>?
	private var unlockRevealTask: Task<Void, Never>?
	private var sleepTimerTask: Task<Void, Never>?
	/// Read at render time; not @Published, as a 1Hz tick would rebuild menu views.
	private(set) var sleepTimerEndDate: Date?
	/// Throttle for touchInteractionOccurred.
	private var lastTouchResetTime: CFTimeInterval = 0
	/// A haptic tick fires when the chapter under the thumb changes.
	private var lastScrubChapterIndex: Int?
	#if os(iOS)
	private lazy var selectionGenerator = UISelectionFeedbackGenerator()
	#endif
	private var displayLink: CADisplayLink?
	private var lastTickTimestamp: CFTimeInterval = 0
	/// mpv reports unpaused while still loading; without this the clock counts up
	/// from the seed position and snaps back on the first real tick.
	private var hasAuthoritativePosition = false
	/// Sticky until the next load().
	private var countdownCanceled = false
	/// An episode change was already emitted for this item. Without it the next tick
	/// re-arms while JS negotiates and a second onNextEpisodeRequested fires mid-swap.
	private var countdownFired = false
	/// The next progress tick reports didSeek, so JS reports at once.
	private var pendingSeekReport = false
	private var speedBeforeHold: Double?
	/// Gates the countdownCanceled reset.
	private var currentItemId: String?
	private var isTearingDown = false
	private var wasPlayingBeforeScrub = false
	/// The group's last command left this decoder playing; a pause now did not come from the group.
	private var syncPlayExpectsPlaying = false
	/// A pause from the PiP window, held until it is clear the window is not closing.
	private var pendingPipPause: DispatchWorkItem?
	/// Long enough for AVKit to announce the stop, short enough to pass as a press.
	private static let pipPauseHold: TimeInterval = 0.4
	/// See SyncPlayPipSkipBracket: the pauses AVKit sends with a PiP skip.
	private var pipSkipBracket = SyncPlayPipSkipBracket()
	#if os(iOS)
	private lazy var impactGenerator = UIImpactFeedbackGenerator(style: .light)
	#endif

	private let autoHideDelay: TimeInterval = 4
	/// SwiftUI cannot see a UIMenu open, and hiding unmounts the bar and greys the
	/// menu, so opening one buys a long grace.
	private let menuAutoHideDelay: TimeInterval = 15
	/// Mirrors utils/subtitles.ts for mobile iOS MPV.
	private let subtitleScaleMultiplier = 0.6 * 1.25 * 1.35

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

	private func withdrawFromSyncPlay() {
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
		subtitleSearchEnabled = config.ui.subtitleSearchEnabled
		subtitleSearchLanguages = config.ui.subtitleSearchLanguages
		subtitleScale = config.subtitleStyle?.scale ?? 1.0
		subtitleScaleLocked = config.subtitleStyle?.scaleLocked ?? false
		subtitlesAtTop = config.subtitleStyle?.alignY == "top"
		uiStrings = config.ui.strings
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

	func showControls() {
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
		isPlaying && !isScrubbing && !isBuffering && !showEpisodeList
			&& !showSyncPlayQueue && !showSubtitleScaleControl && !showTechnicalInfo && errorMessage == nil
	}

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

	func seek(to target: Double) {
		guard target.isFinite else { return }
		if isSyncPlayActive {
			let clamped = max(0, duration > 0 ? min(target, duration) : target)
			syncPlayAction("seek", ["positionSec": clamped])
			return
		}
		seekLocally(to: target, trackOnly: true)
	}

	private func seekLocally(to target: Double, trackOnly: Bool, exact: Bool = false) {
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
	/// Right half jumps forward, left half back. Same guards as the surface drag.
	func doubleTapSeek(forward: Bool) {
		guard doubleTapToSeekEnabled, !controlsLocked, !showStillWatching,
			errorMessage == nil, duration > 0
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

	func applyZoomState() {
		guard let rendering else { return }
		rendering.setZoomedToFill(isZoomedToFill)
		applySubtitleScale()
	}

	/// mpv renders subtitles in source pixels: compensate when a larger video is fitted
	/// down, capped at 3×, to match the embedded player's size.
	func applySubtitleScale() {
		guard let rendering else { return }
		#if os(iOS)
		var effectiveScale = subtitleScale * subtitleScaleMultiplier
		if let videoWidth, let videoHeight, videoWidth > 0, videoHeight > 0 {
			let surface = playerSurfaceSize
			let pixelScale = SceneGeometry.displayScale()
			let width = Double(surface.width * pixelScale)
			let height = Double(surface.height * pixelScale)
			let widthScale = width / Double(videoWidth)
			let heightScale = height / Double(videoHeight)
			let containScale = min(widthScale, heightScale)
			if containScale > 0, containScale < 1 {
				effectiveScale *= min(1 / containScale, 3)
			}
		}
		rendering.setSubtitleScale((effectiveScale * 100).rounded() / 100)
		#else
		rendering.setSubtitleScale(subtitleScale)
		#endif
	}

	private var playerSurfaceSize: CGSize {
		guard let rendering else { return SceneGeometry.bounds().size }
		let size = rendering.displayLayer.bounds.size
		return size.width > 0 && size.height > 0 ? size : SceneGeometry.bounds().size
	}

	// MARK: Volume slider reveal

	/// The hidden MPVolumeView suppresses the system HUD, so this is the only feedback.
	func revealVolumeSliderTransiently() {
		guard showVolumeSlider, !controlsVisible, !isTearingDown else { return }
		volumeSliderRevealed = true
		volumeRevealTask?.cancel()
		volumeRevealTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 1_000_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.volumeSliderRevealed = false }
		}
	}

	func revealBrightnessSliderTransiently() {
		guard showBrightnessSlider, capabilities.brightness, !controlsVisible, !isTearingDown else { return }
		brightnessSliderRevealed = true
		brightnessRevealTask?.cancel()
		brightnessRevealTask = Task { [weak self] in
			try? await Task.sleep(nanoseconds: 1_000_000_000)
			guard !Task.isCancelled, let self else { return }
			await MainActor.run { self.brightnessSliderRevealed = false }
		}
	}

	// MARK: Tracks / speed

	func selectSubtitle(_ item: TrackMenuItemRecord) {
		// JS owns selection. Checkmark at once only what needs no reload; JS pushes
		// the real menus either way.
		if !item.requiresReload {
			setSelected(index: item.jellyfinIndex, in: &subtitleMenu)
		}
		emit?("onTrackSelectionRequested", [
			"kind": "subtitle",
			"jellyfinIndex": item.jellyfinIndex,
			"positionSec": displayPosition,
		])
		scheduleAutoHide()
	}

	func selectAudio(_ item: TrackMenuItemRecord) {
		if !item.requiresReload {
			setSelected(index: item.jellyfinIndex, in: &audioMenu)
		}
		emit?("onTrackSelectionRequested", [
			"kind": "audio",
			"jellyfinIndex": item.jellyfinIndex,
			"positionSec": displayPosition,
		])
		scheduleAutoHide()
	}

	// MARK: Subtitle search

	/// Searches at once when there is nothing to show (fresh item or an error).
	func openSubtitleSearch() {
		haptic()
		showSubtitleSearch = true
		scheduleAutoHide()
		if subtitleSearchStatus == "idle" || subtitleSearchStatus == "error" {
			requestSubtitleSearch(language: subtitleSearchLanguage)
		}
	}

	#if os(tvOS)
	/// The panel opens with the chrome hidden, so closing gives the remote back to it.
	func closeSubtitleSearch() {
		showSubtitleSearch = false
		showControls()
	}
	#endif

	func requestSubtitleSearch(language: String) {
		// Not mid-download: the answer would re-enable the rows under it.
		guard downloadingResultId == nil else { return }
		subtitleSearchLanguage = language
		subtitleSearchStatus = "searching"
		subtitleSearchResults = []
		subtitleSearchError = nil
		emit?("onSubtitleSearchRequested", ["language": language])
	}

	func downloadSubtitleResult(_ result: SubtitleSearchResultRecord) {
		// One at a time: it ends in a swap or a pushed terminal state.
		guard downloadingResultId == nil else { return }
		haptic()
		downloadingResultId = result.id
		subtitleSearchStatus = "downloading"
		emit?("onSubtitleDownloadRequested", [
			"resultId": result.id,
			"positionSec": displayPosition,
		])
	}

	/// "applied" closes the sheet and resets, so the next open searches afresh.
	func updateSubtitleSearch(_ state: SubtitleSearchStateRecord) {
		subtitleSearchError = state.errorMessage
		if state.status != "downloading" {
			downloadingResultId = nil
		}
		if state.status == "applied" {
			showSubtitleSearch = false
			subtitleSearchStatus = "idle"
			subtitleSearchResults = []
		} else {
			subtitleSearchStatus = state.status
			subtitleSearchResults = state.results
		}
	}

	private func setSelected(index: Int, in menu: inout [TrackMenuItemRecord]) {
		// Expo's @Field is a class, so mutating `selected` is invisible to @Published.
		objectWillChange.send()
		for i in menu.indices {
			menu[i].selected = menu[i].jellyfinIndex == index
		}
	}

	func setSpeed(_ newSpeed: Double) {
		guard capabilities.speed else { return }
		guard !isSyncPlayActive else { return }
		// A deliberate choice wins over a hold.
		isHoldSpeedActive = false
		speedBeforeHold = nil
		speed = newSpeed
		engine?.setSpeed(speed: newSpeed)
		emit?("onSpeedChange", ["speed": newSpeed])
		scheduleAutoHide()
	}

	// MARK: Press-and-hold 2×

	/// 2.0 reads "2×", 1.5 reads "1.5×".
	var holdSpeedLabel: String {
		let trimmed = holdToSpeedRate.truncatingRemainder(dividingBy: 1) == 0
			? String(Int(holdToSpeedRate))
			: String(holdToSpeedRate)
		return "\(trimmed)×"
	}

	/// Never emits onSpeedChange: the held rate must not persist as the user's speed.
	func beginHoldSpeed() {
		guard !isSyncPlayActive else { return }
		guard holdToSpeedEnabled, capabilities.speed, holdToSpeedRate > 0, !isHoldSpeedActive,
			isPlaying, !controlsLocked, !showStillWatching, errorMessage == nil
		else { return }
		speedBeforeHold = speed
		isHoldSpeedActive = true
		haptic()
		speed = holdToSpeedRate
		engine?.setSpeed(speed: holdToSpeedRate)
	}

	func endHoldSpeed() {
		guard isHoldSpeedActive else { return }
		isHoldSpeedActive = false
		let restore = speedBeforeHold ?? 1.0
		speedBeforeHold = nil
		speed = restore
		engine?.setSpeed(speed: restore)
	}

	/// Always renegotiates in JS, so no optimistic checkmark.
	func selectQuality(_ item: TrackMenuItemRecord) {
		emit?("onQualitySelected", [
			"bitrateValue": item.jellyfinIndex,
			"positionSec": displayPosition,
		])
		scheduleAutoHide()
	}

	/// JS persists it as the global subtitleSize setting.
	func setSubtitleScale(_ scale: Double) {
		guard !subtitleScaleLocked else { return }
		subtitleScale = min(max((scale * 10).rounded() / 10, 0.1), 3)
		applySubtitleScale()
		emit?("onSubtitleScaleChange", ["scale": subtitleScale])
		scheduleAutoHide()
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
	private func clearSleepTimer() {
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
		stopDisplayLink()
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

	private func cancelCountdownTask() {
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

	private func updateActiveSegment(for currentPosition: Double) {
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

	// MARK: - Display-position interpolation

	private func updateDisplayLinkState() {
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
		guard !isTearingDown else { return }
		// mpv does not reliably pause on a fatal error: release the idle timer by hand.
		isPlaying = false
		updateDisplayLinkState()
		errorMessage = message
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
