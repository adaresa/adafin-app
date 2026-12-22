#if os(iOS)
import SwiftUI

/// A level at the side of the video: drag anywhere on it to set the value.
struct VerticalSliderPill: View {
	let systemImage: String
	let label: String
	/// 0–1.
	let value: Double
	let onChanged: (Double) -> Void
	let onEditingChanged: (Bool) -> Void

	@State private var isDragging = false

	private static let trackHeight: CGFloat = 130
	private static let trackWidth: CGFloat = 6

	var body: some View {
		VStack(spacing: 10) {
			GeometryReader { geometry in
				let height = geometry.size.height
				ZStack(alignment: .bottom) {
					Capsule()
						.fill(.white.opacity(0.28))
					Capsule()
						.fill(PlayerTheme.text)
						.frame(height: max(Self.trackWidth, height * value))
				}
				.frame(width: Self.trackWidth)
				.frame(maxWidth: .infinity)
			}
			.frame(width: 44, height: Self.trackHeight)
			.contentShape(Rectangle())
			.gesture(
				DragGesture(minimumDistance: 0)
					.onChanged { drag in
						if !isDragging {
							isDragging = true
							onEditingChanged(true)
						}
						let fraction = 1 - drag.location.y / Self.trackHeight
						onChanged(min(max(fraction, 0), 1))
					}
					.onEnded { _ in
						isDragging = false
						onEditingChanged(false)
					}
			)

			Image(systemName: systemImage)
				.font(.system(size: 14, weight: .semibold))
				.foregroundStyle(PlayerTheme.text)
		}
		.padding(.vertical, 14)
		.frame(width: 44)
		.background(PlayerTheme.pill, in: Capsule())
		.accessibilityElement(children: .ignore)
		.accessibilityLabel(label)
		.accessibilityValue("\(Int((value * 100).rounded())) %")
		.accessibilityAdjustableAction { direction in
			onChanged(min(max(value + (direction == .increment ? 0.1 : -0.1), 0), 1))
		}
	}
}

struct VolumeSliderView: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var controller: SystemVolumeController

	var body: some View {
		VerticalSliderPill(
			systemImage: volumeSymbol,
			label: viewModel.str("volume", "Volume"),
			value: controller.volume,
			onChanged: { newValue in
				controller.setVolume(newValue)
				viewModel.revealVolumeSliderTransiently()
			},
			onEditingChanged: { editing in
				controller.isUserInteracting = editing
				if editing {
					viewModel.menuInteractionStarted()
				} else {
					viewModel.scheduleAutoHide()
				}
			}
		)
	}

	private var volumeSymbol: String {
		if controller.volume <= 0.001 { return "speaker.slash.fill" }
		return controller.volume < 0.5 ? "speaker.wave.1.fill" : "speaker.wave.2.fill"
	}
}

struct BrightnessSliderView: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var controller: SystemBrightnessController

	var body: some View {
		VerticalSliderPill(
			systemImage: controller.brightness < 0.4 ? "sun.min.fill" : "sun.max.fill",
			label: viewModel.str("brightness", "Brightness"),
			value: controller.brightness,
			onChanged: { controller.setBrightness($0) },
			onEditingChanged: { editing in
				controller.isUserInteracting = editing
				if editing {
					viewModel.menuInteractionStarted()
				} else {
					viewModel.scheduleAutoHide()
				}
			}
		)
	}
}
#endif
