#if os(iOS)
import Combine
import SwiftUI
import UIKit

/// mpv burns subtitles into the frames (avfoundation-composite-osd), so the controls cannot
/// stand under them: the engine lifts them clear instead (`subtitleClearance`).
struct PlayerControlsRootView: View {
	@ObservedObject var viewModel: PlayerViewModel

	private enum DragAxis { case horizontal, vertical }

	// The axis locks on the first movement for the whole drag, as useGestureDetection.
	@State private var dragAxis: DragAxis?
	@State private var dragOnLeftHalf = false
	@State private var dragStartLevel: Double = 0
	@State private var topHeight: CGFloat = 0
	@State private var bottomHeight: CGFloat = 0
	@State private var cardHeight: CGFloat = 0
	@Environment(\.accessibilityReduceMotion) private var reduceMotion
	/// Dead until the fingers lift, or the spread or drift would act on a stale baseline.
	@State private var dragSuppressed = false

	/// Points of vertical travel for a full 0→1 swing.
	private let verticalDragRange: CGFloat = 280

	/// How far the controls keep from the screen's edge where no notch pushes them in.
	private static let side: CGFloat = 20
	/// What a card keeps from the controls, or from the foot of clean video.
	private static let cardGap: CGFloat = 8
	private static let cardFoot: CGFloat = 20
	/// At most this far above the middle, so two lines of subtitles fit under the center controls.
	private static let centerLiftMax: CGFloat = 24

	var body: some View {
		GeometryReader { geometry in
			content(size: geometry.size, insets: geometry.safeAreaInsets)
		}
	}

	private func content(size: CGSize, insets: EdgeInsets) -> some View {
		let wide = size.width > size.height
		return ZStack {
			// Behind every control, so drags here only start on empty video.
			tapSurface(size: size)
				.gesture(surfaceDragGesture(size: size))
				.gesture(holdSpeedGesture)
				.accessibilityElement()
				.accessibilityLabel(
					viewModel.controlsVisible
						? viewModel.str("hideControls", "Hide controls")
						: viewModel.str("showControls", "Show controls")
				)
				.accessibilityAddTraits(.isButton)
				.accessibilityAction { viewModel.toggleControls() }
				.accessibilitySortPriority(-1)

			if viewModel.controlsVisible {
				PlayerScrim(
					topHeight: topHeight + insets.top, bottomHeight: textHeight + insets.bottom
				)
				.transition(.opacity)
			}

			levels
			waiting

			if viewModel.controlsVisible {
				chrome(wide: wide)
					.transition(.opacity)
					.zIndex(1)
			}

			notices
				.zIndex(1)

			if viewModel.showSubtitleScaleControl {
				SubtitleScaleOverlay(viewModel: viewModel, onClose: closeSubtitleScaleControl)
					.frame(maxWidth: 380)
					.frame(
						maxHeight: .infinity,
						alignment: viewModel.subtitlesAtTop ? .bottom : .top
					)
					.padding(.vertical, topHeight + 12)
					.padding(.horizontal, Self.side)
					.transition(.opacity)
					.zIndex(2)
			}

			if viewModel.showTechnicalInfo && viewModel.capabilities.technicalInfo {
				TechnicalInfoOverlay(viewModel: viewModel)
					.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
					.padding(.top, viewModel.controlsVisible ? topHeight + 8 : 12)
					.padding(.leading, Self.side)
					.zIndex(1)
			}

			if viewModel.panel != nil {
				PlayerPanelDim(viewModel: viewModel)
					.zIndex(3)
			}
			if let panel = viewModel.panel {
				PlayerPanel(viewModel: viewModel, kind: panel, size: size, insets: insets)
					.zIndex(3)
			}

			if viewModel.showStillWatching {
				// Shown in lock mode too: it is the only way forward.
				StillWatchingOverlay(viewModel: viewModel)
					.transition(.opacity)
					.zIndex(4)
			}

			if let message = viewModel.errorMessage {
				PlayerMessage(
					title: viewModel.str("errorTitle", "This video couldn't play"),
					message: message,
					backdrop: 1
				) {
					PlayerMessageButton(
						label: viewModel.str("goBack", "Go back"), accent: viewModel.accent,
						prominent: true
					) { viewModel.dismissError() }
				}
				.zIndex(5)
			}
		}
		// Simultaneous, so it never steals a button's tap.
		.simultaneousGesture(
			DragGesture(minimumDistance: 0)
				.onChanged { _ in viewModel.touchInteractionOccurred() }
		)
		.animation(.easeInOut(duration: 0.2), value: viewModel.showStillWatching)
		.animation(.easeInOut(duration: 0.2), value: viewModel.activeSegment?.startSec)
		.animation(.easeInOut(duration: 0.2), value: viewModel.countdownRemaining != nil)
		.animation(.easeInOut(duration: 0.2), value: viewModel.volumeSliderRevealed)
		.animation(.easeInOut(duration: 0.2), value: viewModel.brightnessSliderRevealed)
		.animation(.easeInOut(duration: 0.2), value: viewModel.unlockButtonRevealed)
		.animation(.easeInOut(duration: 0.15), value: viewModel.isHoldSpeedActive)
		.animation(.easeInOut(duration: 0.15), value: viewModel.showSubtitleScaleControl)
		.animation(.easeInOut(duration: 0.15), value: viewModel.doubleTapSeekForward)
		.animation(.easeInOut(duration: 0.2), value: viewModel.skippedSegmentNotice)
		.animation(PlayerTheme.fade, value: viewModel.controlsVisible)
		.onAppear { viewModel.placeSubtitles(subtitlePlace(size: size, insets: insets)) }
		.onChange(of: subtitlePlace(size: size, insets: insets)) { viewModel.placeSubtitles($0) }
		.onChange(of: viewModel.isScrubbing) { viewModel.rendering?.setSubtitlesHidden($0) }
		// A touch the system cancels (a call, Control Centre) never reaches onEnded,
		// so undo the hold and the drag here.
		.onReceive(
			NotificationCenter.default.publisher(
				for: UIApplication.willResignActiveNotification
			)
		) { _ in
			viewModel.endHoldSpeed()
			viewModel.cancelScrub()
			if dragAxis == .vertical {
				if dragOnLeftHalf {
					viewModel.brightnessController.isUserInteracting = false
				} else {
					viewModel.volumeController.isUserInteracting = false
				}
			}
			dragAxis = nil
			dragSuppressed = false
		}
		.sheet(isPresented: $viewModel.showSyncPlayQueue) {
			SyncPlayQueueView(viewModel: viewModel)
		}
		.sheet(isPresented: $viewModel.showSubtitleSearch) {
			SubtitleSearchView(viewModel: viewModel)
		}
	}

	// MARK: - Surface gestures

	/// A double tap makes the single tap wait out its window, so it is attached only
	/// when enabled and never in lock mode.
	@ViewBuilder
	private func tapSurface(size: CGSize) -> some View {
		let surface = Color.clear.contentShape(Rectangle())
		if viewModel.doubleTapToSeekEnabled && !viewModel.controlsLocked
			&& !viewModel.showSubtitleScaleControl {
			surface.gesture(
				SpatialTapGesture(count: 2)
					.onEnded { value in
						viewModel.doubleTapSeek(forward: value.location.x >= size.width / 2)
					}
					.exclusively(
						before: TapGesture().onEnded { handleSurfaceTap() }
					)
			)
		} else {
			surface.onTapGesture { handleSurfaceTap() }
		}
	}

	private func handleSurfaceTap() {
		viewModel.toggleControls()
	}

	/// A long press ends when its duration elapses, so a zero-distance drag keeps it
	/// alive until the finger lifts. beginHoldSpeed guards re-entry.
	private var holdSpeedGesture: some Gesture {
		LongPressGesture(minimumDuration: 0.5)
			.sequenced(before: DragGesture(minimumDistance: 0))
			.onChanged { value in
				if case .second = value {
					viewModel.beginHoldSpeed()
				}
			}
			.onEnded { _ in
				viewModel.endHoldSpeed()
			}
	}

	/// Horizontal skips once, when the finger lifts; vertical is brightness on the left
	/// half, volume on the right.
	private func surfaceDragGesture(size: CGSize) -> some Gesture {
		DragGesture(minimumDistance: 12)
			.onChanged { value in
				guard !viewModel.controlsLocked,
					!viewModel.showStillWatching,
					viewModel.errorMessage == nil
				else { return }

				// iOS briefly delivers a system edge swipe before taking it over.
				if surfaceDragStartsAtScreenEdge(
					startY: value.startLocation.y, surfaceHeight: size.height
				) {
					return
				}

				// A pinch or a hold owns this touch sequence.
				if viewModel.isPinching || viewModel.isHoldSpeedActive || dragSuppressed {
					if !dragSuppressed {
						dragSuppressed = true
						if dragAxis == .vertical {
							if dragOnLeftHalf {
								viewModel.brightnessController.isUserInteracting = false
							} else {
								viewModel.volumeController.isUserInteracting = false
							}
						}
						dragAxis = nil
					}
					return
				}

				if dragAxis == nil {
					let horizontal = abs(value.translation.width) >= abs(value.translation.height)
					let onLeftHalf = value.startLocation.x < size.width / 2
					let allowed = horizontal
						? viewModel.horizontalSwipeSeekEnabled
						: (onLeftHalf ? viewModel.brightnessSwipeEnabled : viewModel.volumeSwipeEnabled)
					// Off: nothing until the finger lifts, never another axis mid-drag.
					if !allowed {
						dragSuppressed = true
						return
					}
					if horizontal {
						dragAxis = .horizontal
					} else {
						dragAxis = .vertical
						dragOnLeftHalf = onLeftHalf
						if dragOnLeftHalf {
							// First: starting the interaction reads the screen's brightness.
							viewModel.brightnessController.isUserInteracting = viewModel.capabilities.brightness
							dragStartLevel = viewModel.brightnessController.brightness
						} else {
							dragStartLevel = viewModel.volumeController.volume
							viewModel.volumeController.isUserInteracting = true
						}
					}
				}

				switch dragAxis {
				case .vertical:
					let level = dragStartLevel - value.translation.height / verticalDragRange
					if dragOnLeftHalf {
						if viewModel.capabilities.brightness {
							viewModel.brightnessController.setBrightness(level)
							viewModel.revealBrightnessSliderTransiently()
						}
					} else {
						viewModel.volumeController.setVolume(level)
						viewModel.revealVolumeSliderTransiently()
					}
				case .horizontal, nil:
					break
				}
			}
			.onEnded { value in
				dragSuppressed = false
				if dragAxis == .horizontal,
					let forward = surfaceSwipeSkipsForward(
						startX: value.startLocation.x,
						surfaceWidth: size.width,
						travel: value.translation.width
					) {
					viewModel.surfaceSkip(forward: forward)
				}
				if dragAxis == .vertical {
					if dragOnLeftHalf {
						viewModel.brightnessController.isUserInteracting = false
					} else {
						viewModel.volumeController.isUserInteracting = false
					}
				}
				dragAxis = nil
			}
	}

	private func closeSubtitleScaleControl() {
		viewModel.showSubtitleScaleControl = false
		viewModel.scheduleAutoHide()
	}

	// MARK: - Controls

	/// The bottom controls less the empty part above the chapter name, which neither the
	/// shade nor the subtitles need to clear.
	private var textHeight: CGFloat {
		max(0, bottomHeight - (viewModel.chapters.count > 1 ? PlayerBottomBar.chapterInset : 0))
	}

	/// A skip button is in the subtitles' way upright and beside them sideways, where only the
	/// next episode's card reaches them; over the controls there is no room above it. Sideways,
	/// larger ones shrink to the room under the center buttons.
	private func subtitlePlace(size: CGSize, insets: EdgeInsets) -> SubtitlePlace {
		if viewModel.isPipActive { return SubtitlePlace() }
		let wide = size.width > size.height
		var covered = viewModel.controlsVisible ? textHeight : 0
		let cardReaches = !wide || (viewModel.countdownRemaining != nil && !viewModel.controlsVisible)
		if cardReaches, cardHeight > 0 {
			covered = max(covered, cardPlace + cardHeight)
		}
		guard covered > 0 else { return SubtitlePlace() }
		covered += wide ? 8 : 20
		var place = SubtitlePlace(clearance: covered + insets.bottom)
		if wide, viewModel.controlsVisible, !viewModel.showSubtitleScaleControl {
			let room = size.height / 2 + centerLift(wide: true) - PlayerCenterControls.playSize / 2 - covered
			place.largestScale = SubtitlePlace.largestScale(
				room: room, screenHeight: size.height + insets.top + insets.bottom
			)
		}
		return place
	}

	private func centerLift(wide: Bool) -> CGFloat {
		wide ? min(Self.centerLiftMax, max(0, (textHeight - topHeight) / 2)) : 0
	}

	private var cardPlace: CGFloat {
		viewModel.controlsVisible ? bottomHeight + Self.cardGap : Self.cardFoot
	}

	private func chrome(wide: Bool) -> some View {
		ZStack {
			PlayerCenterControls(viewModel: viewModel)
				.offset(y: -centerLift(wide: wide))
				// Sideways the subtitle size slider reaches over them.
				.opacity(viewModel.isScrubbing || (wide && viewModel.showSubtitleScaleControl) ? 0 : 1)
			VStack(spacing: 0) {
				PlayerTopBar(viewModel: viewModel)
					.padding(.horizontal, Self.side - 13)
					.padding(.vertical, 4)
					.background(height(of: .top))
					.opacity(viewModel.isScrubbing ? 0 : 1)
				Spacer(minLength: 0)
				PlayerBottomBar(viewModel: viewModel, time: viewModel.time, wide: wide)
					.padding(.horizontal, Self.side)
					.padding(.bottom, wide ? 2 : 8)
					.background(height(of: .bottom))
			}
		}
		.dynamicTypeSize(...DynamicTypeSize.xxLarge)
		.animation(.easeOut(duration: 0.16), value: viewModel.isScrubbing)
		.onPreferenceChange(ChromeHeightPreferenceKey.self) { heights in
			topHeight = heights[.top] ?? topHeight
			bottomHeight = heights[.bottom] ?? bottomHeight
		}
	}

	private func height(of bar: ChromeBar) -> some View {
		GeometryReader { geometry in
			Color.clear.preference(key: ChromeHeightPreferenceKey.self, value: [bar: geometry.size.height])
		}
	}

	/// Over clean video: with the controls up, the play button spins instead.
	@ViewBuilder
	private var waiting: some View {
		if viewModel.isBuffering && !viewModel.controlsVisible && !viewModel.isScrubbing
			&& viewModel.errorMessage == nil {
			SlowWait { ProgressView().controlSize(.large).tint(PlayerTheme.text) }
				.allowsHitTesting(false)
		}
	}

	// MARK: - Brightness and volume

	/// A bar stands with the controls only when its swipe is off; otherwise it shows while
	/// the level changes. The settings that hide it win.
	private var levels: some View {
		HStack {
			if viewModel.showBrightnessSlider && viewModel.capabilities.brightness
				&& (viewModel.brightnessSliderRevealed
					|| (viewModel.controlsVisible && !viewModel.brightnessSwipeEnabled)) {
				BrightnessSliderView(viewModel: viewModel, controller: viewModel.brightnessController)
					.transition(.opacity)
			}
			Spacer()
			if viewModel.showVolumeSlider
				&& (viewModel.volumeSliderRevealed
					|| (viewModel.controlsVisible && !viewModel.volumeSwipeEnabled)) {
				VolumeSliderView(viewModel: viewModel, controller: viewModel.volumeController)
					.transition(.opacity)
			}
		}
		.padding(.horizontal, Self.side)
		.opacity(viewModel.isScrubbing ? 0 : 1)
		.zIndex(1)
	}

	// MARK: - Notices

	/// Outside controlsVisible, so they show over clean video.
	private var notices: some View {
		ZStack {
			VStack {
				if viewModel.controlsLocked && viewModel.unlockButtonRevealed {
					Button {
						viewModel.unlockControls()
					} label: {
						pill {
							Image(systemName: "lock.open.fill")
							Text(viewModel.str("unlock", "Unlock"))
						}
						.frame(minHeight: PlayerTheme.target)
						.contentShape(Rectangle())
					}
					.buttonStyle(PlayerPressStyle())
					.transition(.opacity)
				} else if viewModel.isHoldSpeedActive {
					pill {
						Text(viewModel.holdSpeedLabel).monospacedDigit()
						Image(systemName: "forward.fill")
					}
					.transition(.opacity)
					.allowsHitTesting(false)
				}
				Spacer()
			}
			.padding(.top, 20)

			// id(forward) crossfades sides instead of sliding the pill across.
			if let forward = viewModel.doubleTapSeekForward {
				SeekGlyph(
					prefix: forward ? "goforward" : "gobackward",
					seconds: forward ? viewModel.seekForwardSec : viewModel.seekBackwardSec,
					size: 30
				)
				.foregroundStyle(PlayerTheme.text)
				.frame(width: 72, height: 72)
				.background(PlayerTheme.pill, in: Circle())
				.frame(maxWidth: .infinity, alignment: forward ? .trailing : .leading)
				.id(forward)
				.padding(.horizontal, 64)
				.transition(.opacity)
				.allowsHitTesting(false)
			}

			cards
		}
	}

	private var cards: some View {
		HStack(alignment: .bottom) {
			if let notice = viewModel.skippedSegmentNotice {
				pill { Text(notice) }
					.transition(.opacity)
			}
			Spacer(minLength: 12)
			if !viewModel.controlsLocked && !viewModel.isScrubbing {
				if let countdown = viewModel.countdownRemaining, let next = viewModel.nextEpisode {
					NextEpisodeCountdownView(viewModel: viewModel, next: next, remaining: countdown)
						.background(height(of: .card))
						.transition(cardTransition)
				} else if let segment = viewModel.activeSegment, segment.skipMode != "auto" {
					SkipSegmentButton(viewModel: viewModel, segment: segment)
						.background(height(of: .card))
						.transition(cardTransition)
				}
			}
		}
		.frame(maxHeight: .infinity, alignment: .bottom)
		.padding(.horizontal, Self.side)
		.padding(.bottom, cardPlace)
		.onPreferenceChange(ChromeHeightPreferenceKey.self) { cardHeight = $0[.card] ?? 0 }
	}

	private var cardTransition: AnyTransition {
		reduceMotion ? .opacity : .opacity.combined(with: .offset(y: 12))
	}

	private func pill<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
		HStack(spacing: 7) { content() }
			.font(.system(.footnote).weight(.semibold))
			.foregroundStyle(PlayerTheme.text)
			.padding(.horizontal, 16)
			.frame(minHeight: 38)
			.background(PlayerTheme.pill, in: Capsule())
	}
}

private enum ChromeBar: Hashable { case top, bottom, card }

private struct ChromeHeightPreferenceKey: PreferenceKey {
	static var defaultValue: [ChromeBar: CGFloat] = [:]

	static func reduce(value: inout [ChromeBar: CGFloat], nextValue: () -> [ChromeBar: CGFloat]) {
		value.merge(nextValue()) { _, next in next }
	}
}

private struct SubtitleScaleOverlay: View {
	@ObservedObject var viewModel: PlayerViewModel
	let onClose: () -> Void

	var body: some View {
		content
			.background(PlayerTheme.sheet, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
			.overlay(
				RoundedRectangle(cornerRadius: 18, style: .continuous)
					.strokeBorder(PlayerTheme.imageEdge, lineWidth: 1)
			)
			.shadow(color: .black.opacity(0.4), radius: 16, y: 6)
	}

	private var content: some View {
		VStack(spacing: 12) {
			HStack {
				Text(viewModel.str("subtitleSize", "Subtitle size"))
					.font(PlayerTheme.title)
				Spacer()
				Text(String(format: "%.1f×", viewModel.subtitleScale))
					.font(.subheadline.monospacedDigit())
					.foregroundStyle(PlayerTheme.text2)
				PlayerIconButton(
					systemName: "xmark", label: viewModel.str("close", "Close"), size: 13, action: onClose
				)
			}

			Slider(
				value: Binding(
					get: { viewModel.subtitleScale },
					set: { viewModel.setSubtitleScale($0) }
				),
				in: 0.1 ... 3,
				step: 0.1,
				label: { Text(viewModel.str("subtitleSize", "Subtitle size")) },
				minimumValueLabel: { Text("A").font(.caption2) },
				maximumValueLabel: { Text("A").font(.title3) }
			)
			.tint(viewModel.accent.fill)
			.disabled(viewModel.subtitleScaleLocked)
			.padding(.trailing, 12)
			.accessibilityValue(Text(String(format: "%.1f×", viewModel.subtitleScale)))
		}
		.foregroundStyle(PlayerTheme.text)
		.padding(.leading, 18)
		.padding(.trailing, 6)
		.padding(.top, 6)
		.padding(.bottom, 16)
	}
}
#endif
