#if os(iOS)
import SwiftUI

enum PlayerPanelKind: Hashable {
	case episodes, tracks, chapters, more
	// Pages behind the ones above; each knows its way back.
	case quality, sleepTimer, audioSync, subtitleSync, volumeBoost

	var parent: PlayerPanelKind? {
		switch self {
		case .quality, .sleepTimer: return .more
		case .audioSync, .subtitleSync, .volumeBoost: return .tracks
		case .episodes, .tracks, .chapters, .more: return nil
		}
	}
}

extension PlayerViewModel {
	func closePanel() {
		withAnimation(PlayerTheme.fade) { panel = nil }
		scheduleAutoHide()
	}
}

/// Behind the panel, and a view of its own: inside it, only the outermost view would get a transition.
struct PlayerPanelDim: View {
	@ObservedObject var viewModel: PlayerViewModel

	var body: some View {
		Color.black.opacity(0.4)
			.ignoresSafeArea()
			.contentShape(Rectangle())
			.onTapGesture { viewModel.closePanel() }
			.accessibilityHidden(true)
			.transition(.opacity)
	}
}

/// Beside the video in landscape and under it in portrait: the picture stays in view.
struct PlayerPanel: View {
	@ObservedObject var viewModel: PlayerViewModel
	let kind: PlayerPanelKind
	let size: CGSize
	let insets: EdgeInsets

	@Environment(\.accessibilityReduceMotion) private var reduceMotion
	@State private var drag: CGFloat = 0

	private var beside: Bool { size.width > size.height }
	private var twoColumns: Bool { beside && kind == .tracks && !viewModel.audioMenu.isEmpty }

	private var width: CGFloat {
		beside ? min(twoColumns ? 620 : 400, size.width * 0.72) + insets.trailing : size.width + insets.leading + insets.trailing
	}
	private var height: CGFloat {
		beside ? size.height + insets.top + insets.bottom : size.height * 0.68 + insets.bottom
	}

	var body: some View {
		VStack(spacing: 0) {
			header
			content
		}
		.padding(.top, beside ? insets.top : 0)
		.padding(.trailing, beside ? insets.trailing : 0)
		.frame(width: width, height: height, alignment: .top)
		.background(PlayerTheme.sheet)
		.clipShape(PanelShape(beside: beside))
		.offset(x: beside ? drag : 0, y: beside ? 0 : drag)
		.accessibilityElement(children: .contain)
		.accessibilityAddTraits(.isModal)
		.accessibilityAction(.escape, close)
		.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: beside ? .trailing : .bottom)
		.ignoresSafeArea()
		.dynamicTypeSize(...DynamicTypeSize.accessibility2)
		.transition(
			reduceMotion ? .opacity : .offset(x: beside ? width : 0, y: beside ? 0 : height)
		)
	}

	private func close() { viewModel.closePanel() }

	private var header: some View {
		VStack(spacing: 0) {
			if !beside {
				Capsule()
					.fill(PlayerTheme.text3.opacity(0.6))
					.frame(width: 36, height: 5)
					.padding(.top, 8)
			}
			HStack(spacing: 0) {
				if let parent = kind.parent {
					PlayerIconButton(
						systemName: "chevron.backward",
						label: viewModel.str("back", "Back")
					) {
						withAnimation(PlayerTheme.fade) { viewModel.panel = parent }
					}
				} else {
					Spacer().frame(width: PlayerTheme.margin)
				}
				Text(title)
					.font(PlayerTheme.title)
					.foregroundStyle(PlayerTheme.text)
					.lineLimit(1)
					.accessibilityAddTraits(.isHeader)
				Spacer(minLength: 8)
				PlayerIconButton(
					systemName: "xmark", label: viewModel.str("close", "Close"), size: 15, action: close
				)
				.padding(.trailing, 6)
			}
			.frame(minHeight: 52)
			.contentShape(Rectangle())
			.gesture(dragToClose)
		}
		.overlay(alignment: .bottom) { PlayerTheme.line.frame(height: 1) }
	}

	private var dragToClose: some Gesture {
		DragGesture(minimumDistance: 8)
			.onChanged { value in
				drag = max(0, beside ? value.translation.width : value.translation.height)
			}
			.onEnded { value in
				let travel = beside
					? value.predictedEndTranslation.width : value.predictedEndTranslation.height
				if travel > 160 {
					close()
				} else {
					withAnimation(PlayerTheme.fade) { drag = 0 }
				}
			}
	}

	private var title: String {
		switch kind {
		case .episodes: return viewModel.str("episodes", "Episodes")
		case .tracks: return viewModel.str("audioAndSubtitles", "Audio & subtitles")
		case .chapters: return viewModel.str("chapters", "Chapters")
		case .more: return viewModel.str("more", "More")
		case .quality: return viewModel.str("quality", "Quality")
		case .sleepTimer: return viewModel.str("sleepTimer", "Sleep timer")
		case .audioSync: return viewModel.str("audioSync", "Audio sync")
		case .subtitleSync: return viewModel.str("subtitleSync", "Subtitle sync")
		case .volumeBoost: return viewModel.str("volumeBoost", "Volume boost")
		}
	}

	@ViewBuilder
	private var content: some View {
		switch kind {
		case .episodes:
			EpisodeListView(viewModel: viewModel, bottomInset: insets.bottom)
		case .tracks:
			PlayerTracksPanel(viewModel: viewModel, twoColumns: twoColumns, bottomInset: insets.bottom)
		case .chapters:
			PlayerChaptersPanel(viewModel: viewModel, time: viewModel.time, bottomInset: insets.bottom)
		case .more:
			page { PlayerMorePanel(viewModel: viewModel) }
		case .quality:
			page { TrackRows(viewModel: viewModel, items: viewModel.qualityMenu) { viewModel.selectQuality($0) } }
		case .sleepTimer:
			page { sleepTimer }
		case .audioSync:
			page { offsets(current: viewModel.audioDelay) { viewModel.setAudioDelay($0) } }
		case .subtitleSync:
			page { offsets(current: viewModel.subtitleDelay) { viewModel.setSubtitleDelay($0) } }
		case .volumeBoost:
			page {
				ForEach(PlayerViewModel.volumeBoostPresets, id: \.self) { percent in
					PlayerOptionRow(
						viewModel: viewModel,
						label: percent == 100 ? viewModel.str("off", "Off") : "\(percent)%",
						selected: viewModel.volumeBoostPercent == percent
					) { viewModel.setVolumeBoost(percent) }
				}
			}
		}
	}

	private func page<Rows: View>(@ViewBuilder _ rows: () -> Rows) -> some View {
		ScrollView {
			VStack(spacing: 0) { rows() }
				.padding(.bottom, insets.bottom + 12)
		}
	}

	private func offsets(current: Double, onSelect: @escaping (Double) -> Void) -> some View {
		ForEach(PlayerViewModel.syncOffsetPresets, id: \.self) { offset in
			PlayerOptionRow(
				viewModel: viewModel,
				label: offsetLabel(offset),
				selected: abs(current - offset) < 0.001
			) { onSelect(offset) }
		}
	}

	@ViewBuilder
	private var sleepTimer: some View {
		PlayerOptionRow(
			viewModel: viewModel,
			label: viewModel.str("off", "Off"),
			selected: viewModel.sleepTimerMinutes == nil
		) {
			if viewModel.sleepTimerMinutes != nil { viewModel.cancelSleepTimer() }
		}
		ForEach(PlayerViewModel.sleepTimerPresetMinutes, id: \.self) { minutes in
			PlayerOptionRow(
				viewModel: viewModel,
				label: sleepTimerLabel(minutes),
				selected: viewModel.sleepTimerMinutes == minutes
			) { viewModel.setSleepTimer(minutes: minutes) }
		}
	}
}

private func offsetLabel(_ offset: Double) -> String {
	offset == 0 ? "0 s" : String(format: "%+g s", offset)
}

private func sleepTimerLabel(_ minutes: Int) -> String {
	minutes < 60 ? "\(minutes) min" : String(format: "%g h", Double(minutes) / 60)
}

private func speedLabel(_ speed: Double) -> String {
	speed == 1 ? "1×" : String(format: "%g×", speed)
}

private struct PanelShape: Shape {
	let beside: Bool

	func path(in rect: CGRect) -> Path {
		Path(
			UIBezierPath(
				roundedRect: rect,
				byRoundingCorners: beside ? [.topLeft, .bottomLeft] : [.topLeft, .topRight],
				cornerRadii: CGSize(width: 22, height: 22)
			).cgPath
		)
	}
}

/// One row of any panel. `selected` makes it one of several, `on` a switch.
struct PlayerOptionRow: View {
	@ObservedObject var viewModel: PlayerViewModel
	var icon: String?
	let label: String
	var value: String?
	var selected: Bool?
	var on: Bool?
	var opensPage = false
	let action: () -> Void

	private var marked: Bool { selected == true || on == true }

	var body: some View {
		Button(action: action) {
			HStack(spacing: 12) {
				if let icon {
					Image(systemName: icon)
						.font(.system(size: 16, weight: .medium))
						.foregroundStyle(PlayerTheme.text2)
						.frame(width: 24)
				}
				Text(label)
					.font(selected == true ? PlayerTheme.row.weight(.semibold) : PlayerTheme.row)
					.foregroundStyle(selected == false ? PlayerTheme.text2 : PlayerTheme.text)
					.multilineTextAlignment(.leading)
					.lineLimit(2)
					.frame(maxWidth: .infinity, alignment: .leading)
				if let value {
					Text(value)
						.font(PlayerTheme.caption.monospacedDigit())
						.foregroundStyle(PlayerTheme.text2)
						.lineLimit(1)
				}
				if selected != nil || on != nil {
					Image(systemName: "checkmark")
						.font(.system(size: 14, weight: .bold))
						.foregroundStyle(viewModel.accent.text)
						.opacity(marked ? 1 : 0)
						.frame(width: 20)
				}
				if opensPage {
					Image(systemName: "chevron.forward")
						.font(.system(size: 12, weight: .semibold))
						.foregroundStyle(PlayerTheme.text3)
				}
			}
			.padding(.horizontal, PlayerTheme.margin)
			.padding(.vertical, 8)
			.frame(minHeight: 48)
			.contentShape(Rectangle())
		}
		.buttonStyle(PlayerRowStyle())
		.accessibilityElement(children: .ignore)
		.accessibilityLabel(label)
		.accessibilityValue(value ?? "")
		.accessibilityAddTraits(marked ? [.isButton, .isSelected] : .isButton)
	}
}

struct PlayerRowStyle: ButtonStyle {
	@Environment(\.isEnabled) private var isEnabled

	func makeBody(configuration: Configuration) -> some View {
		configuration.label
			.background(configuration.isPressed ? PlayerTheme.surface2 : .clear)
			.opacity(isEnabled ? 1 : 0.4)
	}
}

struct PlayerPanelHeading: View {
	let text: String

	var body: some View {
		Text(text)
			.font(PlayerTheme.eyebrow)
			.textCase(.uppercase)
			.kerning(0.6)
			.foregroundStyle(PlayerTheme.text3)
			.frame(maxWidth: .infinity, alignment: .leading)
			.padding(.horizontal, PlayerTheme.margin)
			.padding(.top, 14)
			.padding(.bottom, 6)
			.accessibilityAddTraits(.isHeader)
	}
}

private struct TrackRows: View {
	@ObservedObject var viewModel: PlayerViewModel
	let items: [TrackMenuItemRecord]
	let onSelect: (TrackMenuItemRecord) -> Void

	var body: some View {
		ForEach(Array(items.enumerated()), id: \.offset) { _, item in
			PlayerOptionRow(viewModel: viewModel, label: item.label, selected: item.selected) {
				onSelect(item)
			}
		}
	}
}

/// Audio beside subtitles where there is room, above them where there is not.
private struct PlayerTracksPanel: View {
	@ObservedObject var viewModel: PlayerViewModel
	let twoColumns: Bool
	let bottomInset: CGFloat

	var body: some View {
		if twoColumns {
			HStack(alignment: .top, spacing: 0) {
				column { audio }
				PlayerTheme.line.frame(width: 1)
				column { subtitles }
			}
		} else {
			column {
				audio
				subtitles
			}
		}
	}

	private func column<Rows: View>(@ViewBuilder _ rows: () -> Rows) -> some View {
		ScrollView {
			VStack(spacing: 0) { rows() }
				.padding(.bottom, bottomInset + 12)
		}
		.frame(maxWidth: .infinity)
	}

	@ViewBuilder
	private var audio: some View {
		if !viewModel.audioMenu.isEmpty {
			PlayerPanelHeading(text: viewModel.str("audio", "Audio"))
			TrackRows(viewModel: viewModel, items: viewModel.audioMenu) { viewModel.selectAudio($0) }
			if viewModel.capabilities.decoderSettings {
				divider
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("dialogueBoost", "Dialogue boost"),
					on: viewModel.dialogueBoostEnabled
				) { viewModel.toggleDialogueBoost() }
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("monoAudio", "Mono audio"),
					on: viewModel.monoAudioEnabled
				) { viewModel.toggleMonoAudio() }
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("volumeBoost", "Volume boost"),
					value: viewModel.volumeBoostPercent == 100 ? nil : "\(viewModel.volumeBoostPercent)%",
					opensPage: true
				) { viewModel.panel = .volumeBoost }
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("audioSync", "Audio sync"),
					value: viewModel.audioDelay == 0 ? nil : offsetLabel(viewModel.audioDelay),
					opensPage: true
				) { viewModel.panel = .audioSync }
			}
		}
	}

	@ViewBuilder
	private var subtitles: some View {
		if !viewModel.subtitleMenu.isEmpty {
			PlayerPanelHeading(text: viewModel.str("subtitles", "Subtitles"))
			TrackRows(viewModel: viewModel, items: viewModel.subtitleMenu) { viewModel.selectSubtitle($0) }
			divider
			if viewModel.capabilities.decoderSettings {
				// The panel leaves for it, so the change shows on the picture.
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("subtitleSize", "Subtitle size"),
					value: String(format: "%.1f×", viewModel.subtitleScale), opensPage: true
				) {
					viewModel.closePanel()
					viewModel.showSubtitleScaleControl = true
				}
				.disabled(viewModel.subtitleScaleLocked)
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("subtitleSync", "Subtitle sync"),
					value: viewModel.subtitleDelay == 0 ? nil : offsetLabel(viewModel.subtitleDelay),
					opensPage: true
				) { viewModel.panel = .subtitleSync }
			}
			if viewModel.subtitleSearchEnabled {
				PlayerOptionRow(
					viewModel: viewModel, label: viewModel.str("searchSubtitles", "Search subtitles"),
					opensPage: true
				) {
					viewModel.closePanel()
					viewModel.openSubtitleSearch()
				}
			}
		}
	}

	private var divider: some View {
		PlayerTheme.line.frame(height: 1).padding(.vertical, 8)
	}
}

private struct PlayerChaptersPanel: View {
	@ObservedObject var viewModel: PlayerViewModel
	/// Moves the mark as playback crosses into the next chapter.
	@ObservedObject var time: PlaybackTimeModel
	let bottomInset: CGFloat

	var body: some View {
		let current = viewModel.chapterIndex(at: time.displayPosition)
		ScrollViewReader { proxy in
			ScrollView {
				LazyVStack(spacing: 0) {
					ForEach(Array(viewModel.chapters.enumerated()), id: \.offset) { index, chapter in
						PlayerOptionRow(
							viewModel: viewModel,
							label: name(chapter, index),
							value: formatTime(chapter.startSec),
							selected: index == current
						) {
							viewModel.seek(to: chapter.startSec)
							viewModel.closePanel()
						}
						.id(index)
					}
				}
				.padding(.bottom, bottomInset + 12)
			}
			.onAppear { if current > 0 { proxy.scrollTo(current, anchor: .center) } }
		}
	}

	private func name(_ chapter: ChapterRecord, _ index: Int) -> String {
		if let name = chapter.name, !name.isEmpty { return name }
		return "\(index + 1)"
	}
}

private struct PlayerMorePanel: View {
	@ObservedObject var viewModel: PlayerViewModel

	private static let speeds: [Double] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

	var body: some View {
		if !viewModel.isSyncPlayActive && viewModel.capabilities.speed {
			PlayerPanelHeading(text: viewModel.str("speed", "Speed"))
			ScrollViewReader { proxy in
				ScrollView(.horizontal, showsIndicators: false) {
					HStack(spacing: 8) {
						ForEach(Self.speeds, id: \.self) { speedChip($0) }
					}
					.padding(.horizontal, PlayerTheme.margin)
				}
				.onAppear { proxy.scrollTo(viewModel.speed, anchor: .center) }
			}
			.padding(.bottom, 10)
		}
		if !viewModel.qualityMenu.isEmpty {
			PlayerOptionRow(
				viewModel: viewModel, icon: "slider.horizontal.3",
				label: viewModel.str("quality", "Quality"),
				value: viewModel.qualityMenu.first { $0.selected }?.label, opensPage: true
			) { viewModel.panel = .quality }
		}
		if !viewModel.isSyncPlayActive {
			PlayerOptionRow(
				viewModel: viewModel, icon: "moon.zzz",
				label: viewModel.str("sleepTimer", "Sleep timer"),
				value: viewModel.sleepTimerMinutes.map(sleepTimerLabel), opensPage: true
			) { viewModel.panel = .sleepTimer }
		}
		if viewModel.isSyncPlayActive || viewModel.metadata?.isEpisode == true {
			PlayerOptionRow(
				viewModel: viewModel, icon: "backward.end",
				label: viewModel.str("previousEpisode", "Previous episode")
			) {
				viewModel.closePanel()
				viewModel.playPreviousEpisode()
			}
			.disabled(viewModel.isSyncPlayActive && viewModel.syncPlay?.hasPrevious != true)
		}
		if viewModel.capabilities.zoom {
			PlayerOptionRow(
				viewModel: viewModel, icon: "arrow.up.left.and.arrow.down.right",
				label: viewModel.str("zoomToFill", "Zoom to fill"), on: viewModel.isZoomedToFill
			) { viewModel.toggleZoomToFill() }
		}
		PlayerOptionRow(
			viewModel: viewModel, icon: "lock", label: viewModel.str("lockControls", "Lock controls")
		) {
			viewModel.closePanel()
			viewModel.lockControls()
		}
		if viewModel.technicalInfoEnabled && viewModel.capabilities.technicalInfo {
			PlayerOptionRow(
				viewModel: viewModel, icon: "info.circle",
				label: viewModel.str("technicalInfoRow", "Technical info"), on: viewModel.showTechnicalInfo
			) { viewModel.showTechnicalInfo.toggle() }
		}
	}

	private func speedChip(_ option: Double) -> some View {
		let selected = abs(viewModel.speed - option) < 0.001
		return Button { viewModel.setSpeed(option) } label: {
			Text(speedLabel(option))
				.font(PlayerTheme.label.monospacedDigit())
				.foregroundStyle(selected ? viewModel.accent.onFill : PlayerTheme.text)
				.padding(.horizontal, 15)
				.frame(minWidth: 60, minHeight: 36)
				.background(selected ? viewModel.accent.fill : PlayerTheme.surface2, in: Capsule())
				.frame(minHeight: PlayerTheme.target)
				.contentShape(Rectangle())
		}
		.buttonStyle(PlayerPressStyle())
		.accessibilityAddTraits(selected ? .isSelected : [])
		.id(option)
	}
}
#endif
