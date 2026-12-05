#if os(iOS)
import AVFoundation
import Combine
import ExpoModulesCore
import MediaPlayer
import UIKit

/// A hidden MPVolumeView suppresses the system HUD, and its UISlider is the only
/// sanctioned way to set the volume. Hardware presses arrive by KVO on outputVolume.
final class SystemVolumeController: NSObject, ObservableObject {
	@Published var volume: Double = 0.5

	let volumeView = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))

	/// So KVO echoes of our own writes are not taken for hardware presses.
	var isUserInteracting = false

	var onExternalChange: (() -> Void)?

	private var observation: NSKeyValueObservation?
	/// KVO lags our writes by a few hundred ms; late echoes would snap the slider back
	/// after the finger lifts, so echoes in a grace window are dropped too.
	private var lastSelfWriteAt: Date = .distantPast
	private let selfWriteGraceInterval: TimeInterval = 0.5

	override init() {
		super.init()
		volume = Double(AVAudioSession.sharedInstance().outputVolume)
		observation = AVAudioSession.sharedInstance().observe(
			\.outputVolume, options: [.new]
		) { [weak self] _, change in
			DispatchQueue.main.async {
				guard let self, let newValue = change.newValue else { return }
				guard !self.isUserInteracting,
					Date().timeIntervalSince(self.lastSelfWriteAt) > self.selfWriteGraceInterval
				else { return }
				self.volume = Double(newValue)
				self.onExternalChange?()
			}
		}
	}

	func setVolume(_ value: Double) {
		let clamped = min(max(value, 0), 1)
		volume = clamped
		lastSelfWriteAt = Date()
		guard
			let slider = volumeView.subviews.compactMap({ $0 as? UISlider }).first
		else { return }
		slider.value = Float(clamped)
	}

	deinit {
		observation?.invalidate()
	}
}

final class SystemBrightnessController: ObservableObject {
	// 0.5 only until a scene is connected.
	@Published var brightness: Double = SystemBrightnessController.screenBrightness ?? 0.5

	/// A drag start reads the screen first: the scene can move to another display
	/// (iOS 27) with no brightness notification.
	var isUserInteracting = false {
		didSet {
			guard isUserInteracting, !oldValue,
				let brightness = SystemBrightnessController.screenBrightness
			else { return }
			self.brightness = brightness
		}
	}

	private var observer: NSObjectProtocol?

	init() {
		observer = NotificationCenter.default.addObserver(
			forName: UIScreen.brightnessDidChangeNotification,
			object: nil,
			queue: .main
		) { [weak self] _ in
			guard let self, !self.isUserInteracting,
				let brightness = SystemBrightnessController.screenBrightness
			else { return }
			self.brightness = brightness
		}
	}

	func setBrightness(_ value: Double) {
		let clamped = min(max(value, 0), 1)
		brightness = clamped
		SystemBrightnessController.screen?.brightness = CGFloat(clamped)
	}

	deinit {
		if let observer {
			NotificationCenter.default.removeObserver(observer)
		}
	}

	/// The scene's screen, not `UIScreen.main`.
	private static var screen: UIScreen? {
		SceneGeometry.windowScene()?.screen
	}

	private static var screenBrightness: Double? {
		screen.map { Double($0.brightness) }
	}
}
#endif
