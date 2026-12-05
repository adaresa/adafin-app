import ExpoModulesCore
import UIKit

enum PlayerDismissReason: String {
	case closeButton
	case programmatic
	case playbackEnded
	case error
}

internal final class NoPresenterException: Exception, @unchecked Sendable {
	override var reason: String {
		"Could not find a view controller to present the native player from"
	}
}

/// One presentation: owns the engine, the view controller and the view model.
final class NativePlayerSession {
	let engine: ChromeEngine
	/// nil for an engine without a screen, whose surface paths do not run.
	private var rendering: RenderingEngine? { engine as? RenderingEngine }
	let viewModel = PlayerViewModel()

	private var viewController: NativePlayerViewController?
	private let emit: (String, [String: Any]) -> Void
	private let onTornDown: () -> Void
	private let presenterProvider: () -> UIViewController?
	private var isDismissing = false
	private var backgroundObserver: NSObjectProtocol?

	init(
		engine: ChromeEngine,
		emit: @escaping (String, [String: Any]) -> Void,
		onTornDown: @escaping () -> Void,
		presenterProvider: @escaping () -> UIViewController? = { nil }
	) {
		self.engine = engine
		self.emit = emit
		self.onTornDown = onTornDown
		self.presenterProvider = presenterProvider

		viewModel.engine = engine
		viewModel.emit = emit
		viewModel.onDismissRequested = { [weak self] reason in
			self?.dismiss(reason: reason)
		}
		engine.delegate = viewModel
		backgroundObserver = NotificationCenter.default.addObserver(
			forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
		) { [weak self] _ in self?.viewModel.syncPlayDidEnterBackground() }
	}

	deinit {
		if let backgroundObserver { NotificationCenter.default.removeObserver(backgroundObserver) }
	}

	// MARK: - Presentation

	func present(config: PlayerPresentConfigRecord, promise: Promise) throws {
		guard let presenter = resolvePresenter() else {
			throw NoPresenterException()
		}

		try engine.start()

		viewModel.apply(config: config)

		let vc = NativePlayerViewController(
			engine: engine,
			viewModel: viewModel,
			lockLandscape: config.ui.orientationLock == "landscape"
		)
		vc.modalPresentationStyle = .fullScreen
		vc.modalTransitionStyle = .crossDissolve
		#if os(iOS)
		vc.modalPresentationCapturesStatusBarAppearance = true
		#endif
		viewController = vc

		// Load now, so it races the rotation wait and the fade.
		startStream(config: config)

		presentAfterRotation(
			vc,
			from: presenter,
			waitingForLandscape: config.ui.orientationLock == "landscape",
			promise: promise
		)
	}

	/// JS locks the window to landscape just before present. Presenting mid-rotation
	/// rotates twice and can lay the overlay out with portrait safe-area insets.
	private func presentAfterRotation(
		_ vc: NativePlayerViewController,
		from presenter: UIViewController,
		waitingForLandscape: Bool,
		promise: Promise
	) {
		#if os(tvOS)
		presenter.present(vc, animated: true) {
			promise.resolve()
		}
		#else
		guard waitingForLandscape, presenter.view.window?.windowScene != nil,
			!SceneGeometry.interfaceOrientation(for: presenter.view).isLandscape
		else {
			presenter.present(vc, animated: true) {
				promise.resolve()
			}
			return
		}

		// ~1.5s at 30Hz, then present anyway.
		var attemptsLeft = 45
		func poll() {
			if SceneGeometry.interfaceOrientation(for: presenter.view).isLandscape || attemptsLeft <= 0 {
				// The orientation flips at the start of the rotation animation.
				DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
					// The session can die during the wait; never present over a shut-down engine.
					guard let self, !self.isDismissing, self.viewController === vc else {
						promise.resolve()
						return
					}
					presenter.present(vc, animated: true) {
						promise.resolve()
					}
				}
			} else {
				attemptsLeft -= 1
				DispatchQueue.main.asyncAfter(deadline: .now() + 1.0 / 30.0) {
					poll()
				}
			}
		}
		poll()
		#endif
	}

	/// In-place swap on the live mpv handle.
	func load(config: PlayerPresentConfigRecord) {
		viewModel.prepareForReload()
		viewModel.apply(config: config)
		startStream(config: config, force: true)
	}

	private func startStream(config: PlayerPresentConfigRecord, force: Bool = false) {
		guard let loadConfig = config.stream.toVideoLoadConfig() else { return }
		engine.loadVideo(config: loadConfig, force: force)
		rendering?.setPictureInPictureAutoStartEnabled(config.ui.allowPip)
		engine.setSkipIntervals(forward: viewModel.seekForwardSec, backward: viewModel.seekBackwardSec)
		// Written on every swap: mpv properties persist on the handle across loadfile.
		if viewModel.capabilities.speed {
			let speed = config.syncPlay == nil ? config.ui.initialPlaybackSpeed : 1.0
			engine.setSpeed(speed: speed)
			viewModel.speed = speed
		}
		rendering?.setSubtitleDelay(viewModel.subtitleDelay)
		engine.setAudioDelay(viewModel.audioDelay)
		engine.setVolumeBoost(viewModel.volumeBoostPercent)
		engine.setDialogueBoost(viewModel.dialogueBoostEnabled)
		engine.setMonoDownmix(viewModel.monoAudioEnabled)
		if let style = config.subtitleStyle {
			applySubtitleStyle(style)
		}
		// The subtitle compensation depends on the new video's aspect ratio.
		viewModel.applyZoomState()
		if let metadata = config.metadata {
			applyNowPlayingMetadata(metadata)
		}
	}

	private func applySubtitleStyle(_ style: SubtitleStyleRecord) {
		guard let rendering else { return }
		if let marginY = style.marginY { rendering.setSubtitleMarginY(marginY) }
		if let alignX = style.alignX { rendering.setSubtitleAlignX(alignX) }
		if let alignY = style.alignY { rendering.setSubtitleAlignY(alignY) }

		var appearance: [String: Any] = [:]
		if let color = style.color { appearance["color"] = color }
		if let font = style.font { appearance["font"] = font }
		if let background = style.background { appearance["background"] = background }
		if let padding = style.backgroundPadding { appearance["backgroundPadding"] = padding }
		if !appearance.isEmpty { rendering.setSubtitleStyle(config: appearance) }

		if let assOverride = style.assOverride { rendering.setSubtitleAssOverride(assOverride) }
	}

	func applyNowPlayingMetadata(_ metadata: MetadataRecord) {
		var dict: [String: String] = [:]
		if let title = metadata.title { dict["title"] = title }
		if let subtitle = metadata.subtitle { dict["artist"] = subtitle }
		if let artworkUri = metadata.artworkUri { dict["artworkUri"] = artworkUri }
		if !dict.isEmpty {
			engine.setNowPlayingMetadata(dict, artworkHeaders: metadata.artworkHeaders)
		}
	}

	private func resolvePresenter() -> UIViewController? {
		if let fromContext = presenterProvider(), fromContext.presentedViewController == nil {
			return fromContext
		}
		var top = SceneGeometry.keyWindow()?.rootViewController
		while let presented = top?.presentedViewController, !presented.isBeingDismissed {
			top = presented
		}
		return top
	}

	// MARK: - Teardown

	/// Every dismissal comes here. onDismiss is emitted before engine teardown so JS
	/// reports the final position; the engine shuts down after the fade.
	func dismiss(reason: PlayerDismissReason, completion: (() -> Void)? = nil) {
		guard !isDismissing else {
			completion?()
			return
		}
		isDismissing = true

		viewModel.willTeardown()
		rendering?.setPictureInPictureAutoStartEnabled(false)
		if rendering?.isPictureInPictureActive() == true {
			rendering?.stopPictureInPicture()
		}

		let duration = engine.getDuration()
		// The view model's position, not the engine's: the engine reads 0 until mpv's
		// first time-pos, which lost the resume point on an early exit.
		emit("onDismiss", [
			"positionSec": viewModel.position,
			"durationSec": duration,
			"reason": reason.rawValue,
		])

		let finish = { [weak self] in
			guard let self else { return }
			// Never before the dismissal completes.
			self.engine.shutdown()
			self.viewController = nil
			self.onTornDown()
			completion?()
		}

		if let vc = viewController, let presenter = vc.presentingViewController {
			presenter.dismiss(animated: true) {
				// JS unlocked while this VC was still up, and iOS does not re-read the
				// orientations after a dismissal: the app stayed stuck in landscape.
				#if os(iOS)
				presenter.setNeedsUpdateOfSupportedInterfaceOrientations()
				#endif
				finish()
			}
		} else {
			finish()
		}
	}

	/// For module destruction (app reload): no events, JS is going away too.
	func teardownImmediately() {
		guard !isDismissing else { return }
		isDismissing = true
		viewModel.willTeardown()
		let presenter = viewController?.presentingViewController
		presenter?.dismiss(animated: false)
		#if os(iOS)
		presenter?.setNeedsUpdateOfSupportedInterfaceOrientations()
		#endif
		engine.shutdown()
		viewController = nil
	}
}
