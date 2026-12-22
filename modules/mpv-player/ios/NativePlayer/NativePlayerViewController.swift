import Combine
import ExpoModulesCore
import SwiftUI
import UIKit
#if os(tvOS)
import AVKit
import CoreMedia
#endif

/// The presented player: the engine's display layer under a SwiftUI overlay. On tvOS
/// the overlay is stacked layer hosts; SwiftUI moves focus within a layer and
/// TVFocusCoordinator decides between layers.
final class NativePlayerViewController: UIViewController {
	private let engine: ChromeEngine
	/// nil for an engine without a screen, which shows no video layer.
	private var rendering: RenderingEngine? { engine as? RenderingEngine }
	private let viewModel: PlayerViewModel
	#if os(iOS)
	/// Starts from the config's lock and changes when the user taps Rotate.
	private var orientationMask: UIInterfaceOrientationMask
	#endif

	private let videoContainerView = UIView()
	#if os(tvOS)
	private let focusCoordinator = TVFocusCoordinator()
	#else
	private var hostingController: UIHostingController<PlayerControlsRootView>?
	#endif
	private var cancellables: Set<AnyCancellable> = []
	private var isViewVisible = false
	#if os(tvOS)
	/// A pan that only revealed the chrome must not scrub.
	private var panIsScrubbing = false
	/// Disabled while a focusable layer is up: one firing on .select would eat the
	/// press before the focused Button gets it.
	private var remoteRecognizers: [UIGestureRecognizer] = []
	#endif

	init(engine: ChromeEngine, viewModel: PlayerViewModel, lockLandscape: Bool) {
		self.engine = engine
		self.viewModel = viewModel
		#if os(iOS)
		self.orientationMask = lockLandscape ? .landscape : .allButUpsideDown
		#endif
		super.init(nibName: nil, bundle: nil)
	}

	@available(*, unavailable)
	required init?(coder: NSCoder) {
		fatalError("init(coder:) is not supported")
	}

	// MARK: - System chrome (iOS only — tvOS has no status bar / orientation)

	#if os(iOS)
	// JS locks the window's orientation before presenting: a landscape-only VC over a
	// portrait-only window mask crashes with UIApplicationInvalidInterfaceOrientation.
	override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
		orientationMask
	}

	/// iOS has no "unlock and rotate once", so this forces the opposite orientation and locks it.
	private func rotateInterface() {
		guard let scene = view.window?.windowScene else { return }
		let toPortrait = SceneGeometry.interfaceOrientation(for: view).isLandscape
		orientationMask = toPortrait ? .portrait : .landscape
		setNeedsUpdateOfSupportedInterfaceOrientations()
		scene.requestGeometryUpdate(
			.iOS(interfaceOrientations: orientationMask)
		)
		// JS may hold a window-level landscape mask that outvotes this; it re-locks to match.
		viewModel.emit?("onOrientationChangeRequested", [
			"orientation": toPortrait ? "portrait" : "landscape",
		])
	}

	override var prefersStatusBarHidden: Bool {
		!viewModel.controlsVisible
	}

	override var preferredStatusBarStyle: UIStatusBarStyle {
		.lightContent
	}

	override var prefersHomeIndicatorAutoHidden: Bool {
		!viewModel.controlsVisible
	}
	#endif

	// MARK: - Lifecycle

	override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = .black

		#if os(iOS)
		viewModel.onRotateRequested = { [weak self] in
			self?.rotateInterface()
		}
		#endif

		videoContainerView.backgroundColor = .black
		videoContainerView.clipsToBounds = true
		view.addSubview(videoContainerView)

		if let rendering {
			rendering.displayLayer.frame = view.bounds
			videoContainerView.layer.addSublayer(rendering.displayLayer)
		}

		#if os(tvOS)
		// The TV chrome needs tvOS 26; JS never routes older boxes here, so the else is
		// a fallback only. One host per layer, back to front.
		if #available(tvOS 26.0, *) {
			addOverlayLayer(
				AnyView(
					TVChromeLayerView(viewModel: viewModel, focusCoordinator: focusCoordinator)),
				zone: .chrome)
			addOverlayLayer(AnyView(TVStatusLayerView(viewModel: viewModel)), zone: nil)
			addOverlayLayer(
				AnyView(
					TVShelfLayerView(viewModel: viewModel, focusCoordinator: focusCoordinator)),
				zone: .shelf)
			addOverlayLayer(
				AnyView(
					TVSubtitleSearchLayerView(
						viewModel: viewModel, focusCoordinator: focusCoordinator)),
				zone: .subtitleSearch)
			addOverlayLayer(
				AnyView(
					TVSyncPlayLayerView(viewModel: viewModel, focusCoordinator: focusCoordinator)),
				zone: .syncPlay)
			addOverlayLayer(
				AnyView(
					TVStillWatchingLayerView(
						viewModel: viewModel, focusCoordinator: focusCoordinator)),
				zone: .stillWatching)
			addOverlayLayer(AnyView(TVErrorLayerView(viewModel: viewModel)), zone: nil)
		} else {
			addOverlayLayer(AnyView(EmptyView()), zone: nil)
		}
		#else
		let hosting = UIHostingController(rootView: PlayerControlsRootView(viewModel: viewModel))
		hosting.view.backgroundColor = .clear
		addChild(hosting)
		hosting.view.translatesAutoresizingMaskIntoConstraints = false
		view.addSubview(hosting.view)
		NSLayoutConstraint.activate([
			hosting.view.topAnchor.constraint(equalTo: view.topAnchor),
			hosting.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
			hosting.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
			hosting.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
		])
		hosting.didMove(toParent: self)
		hostingController = hosting
		#endif

		#if os(iOS)
		viewModel.$controlsVisible
			.removeDuplicates()
			.receive(on: DispatchQueue.main)
			.sink { [weak self] visible in
				guard let self else { return }
				// Deprecated, knowingly: RN's UIViewControllerBasedStatusBarAppearance=false
				// disables prefersStatusBarHidden, so this is the only working control.
				UIApplication.shared.setStatusBarHidden(!visible, with: .fade)
				UIView.animate(withDuration: 0.2) {
					self.setNeedsStatusBarAppearanceUpdate()
					self.setNeedsUpdateOfHomeIndicatorAutoHidden()
				}
			}
			.store(in: &cancellables)
		#endif

		// Keep-awake follows playback, so a paused screen can sleep.
		viewModel.$isPlaying
			.removeDuplicates()
			.receive(on: DispatchQueue.main)
			.sink { [weak self] isPlaying in
				guard let self, self.isViewVisible else { return }
				UIApplication.shared.isIdleTimerDisabled = isPlaying
			}
			.store(in: &cancellables)

		#if os(iOS)
		// A hidden MPVolumeView suppresses the system volume HUD; the player draws its own.
		if viewModel.showVolumeSlider {
			view.addSubview(viewModel.volumeController.volumeView)
		}
		// UIKit, not SwiftUI, so the pinch does not fight the surface drag for touches.
		let pinch = UIPinchGestureRecognizer(target: self, action: #selector(handlePinch(_:)))
		pinch.cancelsTouchesInView = false
		// Without simultaneous recognition the surface drag usually starves the pinch;
		// the overlay stands down through isPinching instead.
		pinch.delegate = self
		view.addGestureRecognizer(pinch)
		#endif

		#if os(tvOS)
		setupRemotePressRecognizers()
		// The layer frame carries the fill.
		viewModel.$isZoomedToFill
			.removeDuplicates()
			.receive(on: DispatchQueue.main)
			.sink { [weak self] _ in
				self?.view.setNeedsLayout()
				self?.view.layoutIfNeeded()
			}
			.store(in: &cancellables)
		// Without matching display criteria HDR plays as SDR.
		viewModel.onHDRModeDetected = { [weak self] mode, fps in
			self?.applyDisplayCriteria(for: mode, fps: Float(fps))
		}
		#endif
	}

	// MARK: - tvOS layer hosting & focus orchestration

	#if os(tvOS)
	/// Later calls stack on top. A layer with a zone is enabled only while that zone is
	/// active; `zone: nil` layers are display-only and never join the focus system.
	private func addOverlayLayer(_ root: AnyView, zone: TVFocusZone?) {
		let hosting = UIHostingController(rootView: root)
		hosting.view.backgroundColor = .clear
		hosting.view.isUserInteractionEnabled = false
		addChild(hosting)
		hosting.view.translatesAutoresizingMaskIntoConstraints = false
		view.addSubview(hosting.view)
		NSLayoutConstraint.activate([
			hosting.view.topAnchor.constraint(equalTo: view.topAnchor),
			hosting.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
			hosting.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
			hosting.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
		])
		hosting.didMove(toParent: self)
		if let zone {
			focusCoordinator.register(hosting.view, for: zone)
		}
	}

	/// System focus updates (window attach, an alert dismissed) land in the active layer.
	override var preferredFocusEnvironments: [UIFocusEnvironment] {
		let environments = focusCoordinator.preferredEnvironments
		return environments.isEmpty ? super.preferredFocusEnvironments : environments
	}
	#endif

	#if os(iOS)
	@objc private func handlePinch(_ recognizer: UIPinchGestureRecognizer) {
		switch recognizer.state {
		case .began:
			viewModel.pinchBegan()
		case .changed:
			viewModel.pinchChanged(scale: Double(recognizer.scale))
		case .ended, .cancelled, .failed:
			viewModel.pinchEnded()
		default:
			break
		}
	}
	#endif

	override func viewDidLayoutSubviews() {
		super.viewDidLayoutSubviews()
		// The video fills the screen, not the safe area; the overlay reads safe areas itself.
		CATransaction.begin()
		CATransaction.setDisableActions(true)
		videoContainerView.frame = view.bounds
		if let rendering {
			rendering.displayLayer.frame = zoomAwareLayerFrame()
			rendering.displayLayer.contentsScale = SceneGeometry.displayScale(for: view)
			rendering.syncSubtitleLayerFrame()
		}
		CATransaction.commit()
		viewModel.applySubtitleScale()
	}

	/// tvOS fills by sizing the layer to the aspect-fill rect, clipped by the container:
	/// videoGravity silently fails to apply there. iOS keeps gravity, which PiP relies on.
	private func zoomAwareLayerFrame() -> CGRect {
		let bounds = videoContainerView.bounds
		#if os(tvOS)
		guard viewModel.isZoomedToFill, bounds.width > 0, bounds.height > 0 else {
			return bounds
		}
		let videoAR =
			CGFloat(viewModel.videoWidth ?? 1920)
			/ CGFloat(max(viewModel.videoHeight ?? 1080, 1))
		let screenAR = bounds.width / bounds.height
		let size: CGSize =
			videoAR > screenAR
			? CGSize(width: bounds.height * videoAR, height: bounds.height)
			: CGSize(width: bounds.width, height: bounds.width / videoAR)
		return CGRect(
			x: (bounds.width - size.width) / 2,
			y: (bounds.height - size.height) / 2,
			width: size.width,
			height: size.height
		)
		#else
		return bounds
		#endif
	}

	override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		isViewVisible = true
		rendering?.setPictureInPictureHostVisible(true)
		UIApplication.shared.isIdleTimerDisabled = viewModel.isPlaying
		#if os(iOS)
		becomeFirstResponder()
		UIApplication.shared.setStatusBarHidden(!viewModel.controlsVisible, with: .none)
		#endif
		#if os(tvOS)
		// The first activation ran before the view had a window and was dropped.
		focusCoordinator.refresh()
		#endif
	}

	#if os(iOS)
	// MARK: - Hardware keyboard

	// Keys only reach this controller in the responder chain, so it claims first responder.
	override var canBecomeFirstResponder: Bool { true }

	/// A responder that keeps a press from super must keep its end and cancel too.
	private var handledPresses = Set<UIPress>()

	override var keyCommands: [UIKeyCommand]? {
		// Arrows are key commands, which repeat; space is a press. A priority command
		// swallows the arrow before focus sees it, so only while nothing else wants arrows.
		guard PlayerKeyboardPolicy.registersArrowCommands(in: keyboardState) else { return [] }
		let commands = [
			UIKeyCommand(input: UIKeyCommand.inputLeftArrow, modifierFlags: [], action: #selector(handleLeftArrowCommand)),
			UIKeyCommand(input: UIKeyCommand.inputRightArrow, modifierFlags: [], action: #selector(handleRightArrowCommand)),
		]
		for command in commands {
			command.wantsPriorityOverSystemBehavior = true
			// Mirroring would swap the arrows in a right-to-left interface.
			command.allowsAutomaticMirroring = false
		}
		return commands
	}

	override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
		var forwarded = Set<UIPress>()
		for press in presses {
			if let action = pressAction(for: press) {
				handledPresses.insert(press)
				perform(action)
			} else {
				forwarded.insert(press)
			}
		}
		// Space under an overlay goes up too, to activate the focused button there.
		if !forwarded.isEmpty { super.pressesBegan(forwarded, with: event) }
	}

	override func pressesChanged(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
		let forwarded = presses.subtracting(handledPresses)
		if !forwarded.isEmpty { super.pressesChanged(forwarded, with: event) }
	}

	override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
		let forwarded = releaseHandledPresses(presses)
		if !forwarded.isEmpty { super.pressesEnded(forwarded, with: event) }
	}

	override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
		let forwarded = releaseHandledPresses(presses)
		if !forwarded.isEmpty { super.pressesCancelled(forwarded, with: event) }
	}

	private func releaseHandledPresses(_ presses: Set<UIPress>) -> Set<UIPress> {
		let forwarded = presses.subtracting(handledPresses)
		handledPresses.subtract(presses)
		return forwarded
	}

	/// An overlay left out here leaves the arrows seeking under it.
	private var keyboardState: PlayerKeyboardState {
		#if os(iOS)
		let panelShown = viewModel.panel != nil
		#else
		let panelShown = false
		#endif
		return PlayerKeyboardState(
			overlayOwnsInput: panelShown || viewModel.showStillWatching || viewModel.showEpisodeList
				|| viewModel.showSubtitleSearch || viewModel.showSyncPlayQueue
				|| viewModel.controlsLocked || viewModel.errorMessage != nil,
			subtitleScaleShown: viewModel.showSubtitleScaleControl,
			isScrubbing: viewModel.isScrubbing,
			canSeek: viewModel.isReadyToSeek && viewModel.duration > 0,
			syncPlayActive: viewModel.isSyncPlayActive
		)
	}

	private func pressAction(for press: UIPress) -> PlayerKeyAction? {
		guard let key = press.key else { return nil }
		let playerKey: PlayerKey
		switch key.keyCode {
		case .keyboardSpacebar: playerKey = .space
		case .keyboardLeftArrow: playerKey = .leftArrow
		case .keyboardRightArrow: playerKey = .rightArrow
		default: return nil
		}
		// Not .numericPad: most keyboards report it on the arrows.
		let modified = !key.modifierFlags.isDisjoint(with: [.shift, .control, .alternate, .command])
		return PlayerKeyboardPolicy.pressAction(for: playerKey, modified: modified, in: keyboardState)
	}

	@objc private func handleLeftArrowCommand() {
		if let action = PlayerKeyboardPolicy.commandAction(for: .leftArrow, in: keyboardState) {
			perform(action)
		}
	}

	@objc private func handleRightArrowCommand() {
		if let action = PlayerKeyboardPolicy.commandAction(for: .rightArrow, in: keyboardState) {
			perform(action)
		}
	}

	private func perform(_ action: PlayerKeyAction) {
		// As a touch: shows hidden controls, only keeps shown ones up.
		if viewModel.controlsVisible {
			viewModel.scheduleAutoHide()
		} else {
			viewModel.showControls()
		}
		switch action {
		case .togglePlayPause: viewModel.togglePlayPause()
		case .seekBackward: viewModel.seekBackward()
		case .seekForward: viewModel.seekForward()
		}
	}
	#endif

	override func viewWillDisappear(_ animated: Bool) {
		super.viewWillDisappear(animated)
		isViewVisible = false
		rendering?.setPictureInPictureHostVisible(false)
		UIApplication.shared.isIdleTimerDisabled = false
		#if os(iOS)
		// App-level state outlives this VC; the screens underneath expect the bar.
		UIApplication.shared.setStatusBarHidden(false, with: .fade)
		#endif
		#if os(tvOS)
		resetDisplayCriteria()
		#endif
	}

	// MARK: - tvOS remote input

	#if os(tvOS)
	/// These own the remote while no focusable layer is up. An unhandled Menu press on
	/// a presented VC suspends the app, so Menu always stays enabled.
	private func setupRemotePressRecognizers() {
		addPressRecognizer(
			for: .menu, action: #selector(handleMenuPress), disabledWhilePanelOpen: false)
		// Pause must work with the chrome up, without finding the pause button.
		addPressRecognizer(
			for: .playPause, action: #selector(handlePlayPausePress),
			disabledWhilePanelOpen: false)
		addPressRecognizer(for: .select, action: #selector(handleSelectPress))
		addPressRecognizer(for: .leftArrow, action: #selector(handleLeftPress))
		addPressRecognizer(for: .rightArrow, action: #selector(handleRightPress))
		addPressRecognizer(for: .downArrow, action: #selector(handleDownPress))
		addPressRecognizer(for: .upArrow, action: #selector(handleDownPress))

		let pan = UIPanGestureRecognizer(target: self, action: #selector(handlePan(_:)))
		view.addGestureRecognizer(pan)
		remoteRecognizers.append(pan)

		// While a focusable layer is up SwiftUI focus owns the remote. Scrubbing keeps
		// the recognizers live: the bar has nothing focusable then.
		Publishers.CombineLatest4(
			viewModel.$controlsVisible, viewModel.$isScrubbing,
			viewModel.$showEpisodeList, viewModel.$showStillWatching
		)
		.combineLatest(viewModel.$showSubtitleSearch, viewModel.$showSyncPlayQueue)
		.map { state, subtitleSearch, syncPlayQueue -> TVFocusZone in
			let (visible, scrubbing, shelf, stillWatching) = state
			// Top-most layer wins, as the hosts' z-order.
			if stillWatching { return .stillWatching }
			if syncPlayQueue { return .syncPlay }
			if subtitleSearch { return .subtitleSearch }
			if shelf { return .shelf }
			if visible && !scrubbing { return .chrome }
			return .none
		}
		.removeDuplicates()
		.receive(on: DispatchQueue.main)
		.sink { [weak self] zone in
			guard let self else { return }
			for recognizer in self.remoteRecognizers {
				recognizer.isEnabled = zone == TVFocusZone.none
			}
			self.focusCoordinator.activate(zone)
		}
		.store(in: &cancellables)
	}

	private func addPressRecognizer(
		for pressType: UIPress.PressType, action: Selector,
		disabledWhilePanelOpen: Bool = true
	) {
		let recognizer = UITapGestureRecognizer(target: self, action: action)
		recognizer.allowedPressTypes = [NSNumber(value: pressType.rawValue)]
		view.addGestureRecognizer(recognizer)
		if disabledWhilePanelOpen {
			remoteRecognizers.append(recognizer)
		}
	}

	@objc private func handleMenuPress() {
		// Peels one layer per press; only bare video asks to leave.
		if viewModel.showSyncPlayQueue {
			viewModel.closeSyncPlayQueue()
		} else if viewModel.showSubtitleSearch {
			viewModel.closeSubtitleSearch()
		} else if viewModel.showEpisodeList {
			viewModel.showEpisodeList = false
		} else if viewModel.isScrubbing {
			viewModel.cancelScrub()
		} else if viewModel.controlsVisible {
			viewModel.toggleControls()
		} else if viewModel.countdownRemaining != nil {
			// After chrome and scrub: the card hides while either is up.
			viewModel.cancelCountdown()
		} else if viewModel.seekFeedbackVisible {
			viewModel.hideSeekFeedback()
		} else {
			presentExitConfirmation()
		}
	}

	@objc private func handlePlayPausePress() {
		if viewModel.isScrubbing {
			// An armed scrub outranks a segment, and means "jump there and play".
			viewModel.endScrub()
			if engine.isPaused() {
				// In SyncPlay only the group's command starts the decoder.
				engine.requestPlaying(true)
			}
		} else {
			// Playback only: pills and cards are Select's.
			viewModel.togglePlayPause()
		}
	}

	@objc private func handleSelectPress() {
		// Reached only with the chrome hidden or a scrub armed.
		if viewModel.countdownRemaining != nil {
			viewModel.playNextEpisode()
		} else if viewModel.isScrubbing {
			viewModel.endScrub()
		} else if viewModel.activeSegment != nil {
			viewModel.skipActiveSegment()
		} else {
			viewModel.showControls()
		}
	}

	/// Jumps without summoning the chrome, which would switch the remote to focus
	/// mid-jump. With a scrub armed it nudges the target.
	@objc private func handleLeftPress() {
		if viewModel.isScrubbing {
			nudgeScrub(by: -viewModel.seekBackwardSec)
		} else {
			viewModel.seekBackward()
			viewModel.flashSeekFeedback()
		}
	}

	@objc private func handleRightPress() {
		if viewModel.isScrubbing {
			nudgeScrub(by: viewModel.seekForwardSec)
		} else {
			viewModel.seekForward()
			viewModel.flashSeekFeedback()
		}
	}

	@objc private func handleDownPress() {
		guard viewModel.errorMessage == nil, !viewModel.isScrubbing else { return }
		viewModel.showControls()
	}

	// MARK: tvOS scrubbing: pan to arm, Select or Play to commit, Menu to abandon

	/// Seconds per pan point at rest.
	private static let panBaseSecondsPerPoint: Double = 0.05
	/// Points per second at which the rate doubles.
	private static let panAccelerationReferenceVelocity: Double = 1000
	private static let panAccelerationPower: Double = 1.5
	/// So a flick cannot cross a whole film.
	private static let panMaxSecondsPerPoint: Double = 1.0

	@objc private func handlePan(_ gesture: UIPanGestureRecognizer) {
		switch gesture.state {
		case .began:
			// A mostly vertical swipe summons the chrome instead.
			let velocity = gesture.velocity(in: view)
			if !viewModel.isScrubbing, abs(velocity.y) > abs(velocity.x) {
				panIsScrubbing = false
				if viewModel.errorMessage == nil {
					viewModel.showControls()
				}
				return
			}
			guard viewModel.isReadyToSeek,
				viewModel.duration > 0, viewModel.errorMessage == nil
			else {
				panIsScrubbing = false
				return
			}
			panIsScrubbing = true
			if !viewModel.isScrubbing {
				viewModel.beginScrub()
			}
			gesture.setTranslation(.zero, in: view)
		case .changed:
			guard panIsScrubbing, viewModel.duration > 0 else { return }
			// Deltas scaled by finger velocity, as the system player.
			let dx = Double(gesture.translation(in: view).x)
			gesture.setTranslation(.zero, in: view)
			let speed = abs(Double(gesture.velocity(in: view).x))
			let boost = pow(speed / Self.panAccelerationReferenceVelocity, Self.panAccelerationPower)
			let rate = min(Self.panBaseSecondsPerPoint * (1 + boost), Self.panMaxSecondsPerPoint)
			viewModel.updateScrub(
				fraction: (viewModel.scrubPosition + dx * rate) / viewModel.duration)
		case .ended, .cancelled, .failed:
			// The scrub stays armed; the next pan continues from it.
			panIsScrubbing = false
		default:
			break
		}
	}

	private func nudgeScrub(by delta: Double) {
		guard viewModel.duration > 0 else { return }
		viewModel.updateScrub(
			fraction: (viewModel.scrubPosition + delta) / viewModel.duration)
	}

	/// While the alert is up the system routes presses to it.
	private func presentExitConfirmation() {
		guard presentedViewController == nil else { return }
		// The countdown must not swap the episode under the alert.
		viewModel.cancelCountdown()

		guard viewModel.confirmExitEnabled else {
			viewModel.close()
			return
		}

		let message: String
		if let itemTitle = viewModel.metadata?.title, !itemTitle.isEmpty {
			let template = viewModel.str("stopPlayingTitle", "Stop playing \"%TITLE%\"?")
			message = template.contains("%TITLE%")
				? template.replacingOccurrences(of: "%TITLE%", with: itemTitle)
				: template
		} else {
			message = viewModel.str("stopPlayingConfirm", "Are you sure you want to stop playback?")
		}

		let alert = UIAlertController(
			title: viewModel.str("stopPlayback", "Stop playback"),
			message: message,
			preferredStyle: .alert
		)
		alert.addAction(UIAlertAction(title: viewModel.str("cancel", "Cancel"), style: .cancel))
		alert.addAction(
			UIAlertAction(title: viewModel.str("stop", "Stop"), style: .destructive) { [weak self] _ in
				self?.viewModel.close()
			})
		present(alert, animated: true)
	}

	// MARK: tvOS HDR display criteria

	private func applyDisplayCriteria(for hdrMode: HDRMode, fps: Float) {
		guard #available(tvOS 17.0, *), let window = view.window else { return }
		let manager = window.avDisplayManager
		if hdrMode == .sdr {
			manager.preferredDisplayCriteria = nil
			return
		}
		guard let formatDescription = createHDRFormatDescription(hdrMode: hdrMode) else {
			return
		}
		manager.preferredDisplayCriteria = AVDisplayCriteria(
			refreshRate: fps,
			formatDescription: formatDescription
		)
	}

	private func resetDisplayCriteria() {
		guard #available(tvOS 17.0, *), let window = view.window else { return }
		window.avDisplayManager.preferredDisplayCriteria = nil
	}

	private func createHDRFormatDescription(hdrMode: HDRMode) -> CMFormatDescription? {
		var formatDescription: CMFormatDescription?
		var extensions: [String: Any] = [
			kCMFormatDescriptionExtension_FullRangeVideo as String: true
		]
		switch hdrMode {
		case .hdr10, .dolbyVision:
			extensions[kCMFormatDescriptionExtension_ColorPrimaries as String] =
				kCMFormatDescriptionColorPrimaries_ITU_R_2020
			extensions[kCMFormatDescriptionExtension_TransferFunction as String] =
				kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ
			extensions[kCMFormatDescriptionExtension_YCbCrMatrix as String] =
				kCMFormatDescriptionYCbCrMatrix_ITU_R_2020
		case .hlg:
			extensions[kCMFormatDescriptionExtension_ColorPrimaries as String] =
				kCMFormatDescriptionColorPrimaries_ITU_R_2020
			extensions[kCMFormatDescriptionExtension_TransferFunction as String] =
				kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG
			extensions[kCMFormatDescriptionExtension_YCbCrMatrix as String] =
				kCMFormatDescriptionYCbCrMatrix_ITU_R_2020
		case .sdr:
			return nil
		}
		let status = CMVideoFormatDescriptionCreate(
			allocator: kCFAllocatorDefault,
			codecType: kCMVideoCodecType_HEVC,
			width: 3840,
			height: 2160,
			extensions: extensions as CFDictionary,
			formatDescriptionOut: &formatDescription
		)
		return status == noErr ? formatDescription : nil
	}
	#endif
}
#if os(iOS)
// For the pinch. The tvOS recognizers keep default exclusivity.
extension NativePlayerViewController: UIGestureRecognizerDelegate {
	func gestureRecognizer(
		_ gestureRecognizer: UIGestureRecognizer,
		shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
	) -> Bool {
		true
	}
}
#endif
