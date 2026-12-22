#if os(iOS)
import SwiftUI

/// Hand-rolled: SwiftUI's Slider has no buffered range, chapter ticks or preview bubble.
struct ScrubberView: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var time: PlaybackTimeModel

	/// One step of VoiceOver's swipe, in seconds.
	private static let accessibilityStep: Double = 10

	private var trackHeight: CGFloat { viewModel.isScrubbing ? 8 : 4 }
	private var knobSize: CGFloat { viewModel.isScrubbing ? 20 : 14 }
	private var position: Double {
		viewModel.isScrubbing ? viewModel.scrubPosition : time.displayPosition
	}

	var body: some View {
		GeometryReader { geometry in
			let width = geometry.size.width
			let played = width * fraction(of: position)

			ZStack(alignment: .leading) {
				ZStack(alignment: .leading) {
					Color.white.opacity(0.28)
					Color.white.opacity(0.28)
						.frame(width: width * fraction(of: time.displayPosition + time.cacheSeconds))
					viewModel.accent.fill
						.frame(width: played)
					ForEach(Array(viewModel.chapters.enumerated()), id: \.offset) { _, chapter in
						if chapter.startSec > 0 {
							Color.black.opacity(0.6)
								.frame(width: 2)
								.offset(x: width * fraction(of: chapter.startSec) - 1)
						}
					}
				}
				.frame(height: trackHeight)
				.clipShape(Capsule())

				Circle()
					.fill(PlayerTheme.text)
					.shadow(color: .black.opacity(0.35), radius: 3, y: 1)
					.frame(width: knobSize, height: knobSize)
					.offset(x: played - knobSize / 2)
			}
			.frame(maxHeight: .infinity, alignment: .center)
			.contentShape(Rectangle())
			.gesture(
				DragGesture(minimumDistance: 0)
					.onChanged { value in
						// A zero width would make the fraction NaN.
						guard width > 0 else { return }
						if !viewModel.isScrubbing {
							viewModel.beginScrub()
						}
						viewModel.updateScrub(fraction: value.location.x / width)
					}
					.onEnded { _ in
						viewModel.endScrub()
					}
			)
			.overlay(alignment: .bottomLeading) {
				if viewModel.isScrubbing {
					let previewWidth = ScrubPreviewView.width(for: viewModel.trickplay)
					ScrubPreviewView(
						provider: viewModel.trickplay,
						positionSec: viewModel.scrubPosition,
						chapterName: viewModel.chapterName(at: viewModel.scrubPosition)
					)
					.offset(
						x: min(max(played - previewWidth / 2, 0), max(width - previewWidth, 0)),
						y: -PlayerTheme.target - 4
					)
					.allowsHitTesting(false)
				}
			}
		}
		.frame(height: PlayerTheme.target)
		.animation(.easeOut(duration: 0.16), value: viewModel.isScrubbing)
		.accessibilityElement(children: .ignore)
		.accessibilityLabel(viewModel.str("position", "Position"))
		.accessibilityValue("\(formatTime(position)) / \(formatTime(viewModel.duration))")
		.accessibilityAdjustableAction { direction in
			switch direction {
			case .increment: viewModel.seek(to: time.displayPosition + Self.accessibilityStep)
			case .decrement: viewModel.seek(to: time.displayPosition - Self.accessibilityStep)
			@unknown default: break
			}
		}
	}

	private func fraction(of position: Double) -> CGFloat {
		guard viewModel.duration > 0 else { return 0 }
		return CGFloat(min(max(position / viewModel.duration, 0), 1))
	}
}
#endif
