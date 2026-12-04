#if os(tvOS)
import SwiftUI

// One root per layer host; NativePlayerViewController stacks them.

/// Never focusable: the pill and card act through the VC's Select recognizer.
@available(tvOS 26.0, *)
struct TVStatusLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel

	var body: some View {
		ZStack {
			if viewModel.isBuffering && viewModel.errorMessage == nil {
				ProgressView()
					.progressViewStyle(.circular)
					.tint(.white)
					.scaleEffect(1.6)
			}

			// The shared overlay is phone-sized; scaled up for viewing distance.
			if viewModel.showTechnicalInfo {
				VStack {
					HStack {
						TechnicalInfoOverlay(viewModel: viewModel)
							.scaleEffect(1.5, anchor: .topLeading)
						Spacer()
					}
					Spacer()
				}
				.padding(.top, TVChromeMetrics.insetV)
				.padding(.leading, TVChromeMetrics.insetH)
			}

			// In the full chrome the row's focusable buttons replace these.
			if !viewModel.controlsVisible, !viewModel.showEpisodeList,
				!viewModel.showSubtitleSearch, !viewModel.showSyncPlayQueue {
				VStack {
					Spacer()
					HStack {
						Spacer()
						if let countdown = viewModel.countdownRemaining,
							let next = viewModel.nextEpisode {
							TVCountdownCard(
								viewModel: viewModel, next: next, remaining: countdown)
						} else if let segment = viewModel.activeSegment,
							!viewModel.isScrubbing {
							TVSkipPill(viewModel: viewModel, segment: segment)
						}
					}
				}
				.padding(.trailing, TVChromeMetrics.insetH)
				.padding(.bottom, TVChromeMetrics.floatingBottomInset)
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.animation(.easeInOut(duration: 0.2), value: viewModel.controlsVisible)
		.animation(.easeInOut(duration: 0.2), value: viewModel.activeSegment?.startSec)
		.animation(.easeInOut(duration: 0.2), value: viewModel.countdownRemaining != nil)
		.animation(.easeInOut(duration: 0.25), value: viewModel.showEpisodeList)
		.animation(.easeInOut(duration: 0.2), value: viewModel.showSubtitleSearch)
		.animation(.easeInOut(duration: 0.2), value: viewModel.showSyncPlayQueue)
	}
}

@available(tvOS 26.0, *)
struct TVShelfLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator

	var body: some View {
		ZStack {
			if viewModel.showEpisodeList {
				VStack {
					Spacer()
					TVEpisodeShelf(viewModel: viewModel, focusCoordinator: focusCoordinator)
				}
				.transition(.move(edge: .bottom).combined(with: .opacity))
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.animation(.easeInOut(duration: 0.25), value: viewModel.showEpisodeList)
	}
}

@available(tvOS 26.0, *)
struct TVSubtitleSearchLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator

	var body: some View {
		ZStack {
			if viewModel.showSubtitleSearch {
				TVSubtitleSearchPanel(viewModel: viewModel, focusCoordinator: focusCoordinator)
					.transition(.opacity)
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.animation(.easeInOut(duration: 0.2), value: viewModel.showSubtitleSearch)
	}
}

@available(tvOS 26.0, *)
struct TVSyncPlayLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator

	var body: some View {
		ZStack {
			if viewModel.showSyncPlayQueue {
				TVSyncPlayPanel(viewModel: viewModel, focusCoordinator: focusCoordinator)
					.transition(.opacity)
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.animation(.easeInOut(duration: 0.2), value: viewModel.showSyncPlayQueue)
	}
}

@available(tvOS 26.0, *)
struct TVStillWatchingLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator

	var body: some View {
		ZStack {
			if viewModel.showStillWatching {
				TVStillWatchingCard(viewModel: viewModel, focusCoordinator: focusCoordinator)
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
	}
}

/// Display-only: Menu dismisses through the VC recognizer.
@available(tvOS 26.0, *)
struct TVErrorLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel

	var body: some View {
		ZStack {
			if let message = viewModel.errorMessage {
				VStack(spacing: 20) {
					Image(systemName: "exclamationmark.triangle.fill")
						.font(.system(size: 56))
						.foregroundStyle(.yellow)
					Text(viewModel.str("playbackError", "Playback error"))
						.font(.title3)
						.foregroundStyle(.white)
					Text(message)
						.font(.body)
						.foregroundStyle(.white.opacity(0.8))
						.multilineTextAlignment(.center)
						.lineLimit(4)
				}
				.padding(48)
				.frame(maxWidth: 720)
				.background(.black.opacity(0.85), in: RoundedRectangle(cornerRadius: 24))
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
	}
}
#endif
