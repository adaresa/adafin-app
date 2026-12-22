#if os(iOS)
import SwiftUI

/// Leave, what is playing, and where it plays. Everything else is under the scrubber.
struct PlayerTopBar: View {
	@ObservedObject var viewModel: PlayerViewModel

	var body: some View {
		HStack(spacing: 2) {
			PlayerIconButton(
				systemName: "xmark", label: viewModel.str("closePlayer", "Close player")
			) { viewModel.close() }

			VStack(alignment: .leading, spacing: 3) {
				if let subtitle = viewModel.metadata?.subtitle, !subtitle.isEmpty {
					Text(subtitle)
						.font(PlayerTheme.eyebrow)
						.textCase(.uppercase)
						.kerning(0.6)
						.foregroundStyle(PlayerTheme.textBody)
						.lineLimit(1)
				}
				if let title = viewModel.metadata?.title {
					Text(title)
						.font(PlayerTheme.title)
						.foregroundStyle(PlayerTheme.text)
						.lineLimit(1)
				}
				if let group = viewModel.syncPlay {
					Text("\(group.groupName) · \(group.connected ? group.status : viewModel.syncStr("reconnecting", "Reconnecting"))")
						.font(PlayerTheme.caption)
						.foregroundStyle(PlayerTheme.text2)
						.lineLimit(1)
				}
			}
			.accessibilityElement(children: .combine)
			.padding(.horizontal, 6)

			Spacer(minLength: 8)

			if viewModel.isSyncPlayActive {
				PlayerIconButton(
					systemName: "person.2.fill", label: viewModel.syncStr("queue", "Queue")
				) { viewModel.openSyncPlayQueue() }
				.accessibilityIdentifier("syncplay-open-queue")
			}
			if viewModel.capabilities.pictureInPicture {
				PlayerIconButton(
					systemName: viewModel.isPipActive ? "pip.exit" : "pip.enter",
					label: viewModel.str("pictureInPicture", "Picture in picture")
				) { viewModel.togglePictureInPicture() }
			}
			PlayerIconButton(
				systemName: "rectangle.portrait.rotate", label: viewModel.str("rotate", "Rotate")
			) { viewModel.requestRotate() }
		}
	}
}
#endif
