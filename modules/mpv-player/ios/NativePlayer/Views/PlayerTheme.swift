#if os(iOS)
import SwiftUI

/// Tide's colours and type in SwiftUI (`design/colors.ts`, `design/type.ts`). The accent
/// is not here: JS sends it, so the app sets it in one place (PlayerAccent).
enum PlayerTheme {
	static let text = Color(tide: 0xF4F2F8)
	static let textBody = Color(tide: 0xD7D3DE)
	static let text2 = Color(tide: 0xA6A1B0)
	static let text3 = Color(tide: 0x8B8693)
	static let background = Color(tide: 0x07060A)
	static let sheet = Color(tide: 0x121115)
	static let surface2 = Color(tide: 0x222125)
	static let line = text.opacity(0.09)
	static let imageEdge = Color.white.opacity(0.12)
	static let danger = Color(tide: 0xF27171)

	static let title = Font.system(.headline, design: .serif).weight(.semibold)
	static let largeTitle = Font.system(.title2, design: .serif).weight(.semibold)
	static let eyebrow = Font.system(.caption2, design: .monospaced).weight(.medium)
	static let caption = Font.system(.caption)
	static let label = Font.system(.footnote).weight(.medium)
	static let row = Font.system(.subheadline)

	/// A button's smallest target.
	static let target: CGFloat = 44
	static let margin: CGFloat = 20
	/// Under the center controls, so white glyphs hold on a white frame.
	static let disc = Color.black.opacity(0.5)
	/// What a notice over clean video stands on.
	static let pill = Color.black.opacity(0.62)
	static let fade = Animation.easeInOut(duration: 0.22)
}

/// The app's accent as JS sends it. Without it (an older JS), white: never a second
/// brand colour living in the native code.
struct PlayerAccent {
	var fill: Color = PlayerTheme.text
	var onFill: Color = PlayerTheme.background
	/// The accent for words and glyphs on the dark surfaces.
	var text: Color = PlayerTheme.text

	init() {}

	init(_ record: PlayerColorsRecord?) {
		guard let record, let fill = Color(hex: record.accent) else { return }
		self.fill = fill
		onFill = Color(hex: record.onAccent) ?? PlayerTheme.text
		text = Color(hex: record.accentText) ?? PlayerTheme.text
	}
}

extension Color {
	init(tide value: UInt32) {
		self.init(
			.sRGB,
			red: Double((value >> 16) & 255) / 255,
			green: Double((value >> 8) & 255) / 255,
			blue: Double(value & 255) / 255
		)
	}

	/// "#RRGGBB", or nil for anything else.
	init?(hex: String?) {
		guard let hex, hex.hasPrefix("#"), hex.count == 7,
			let value = UInt32(hex.dropFirst(), radix: 16)
		else { return nil }
		self.init(tide: value)
	}
}

/// Shrinks a little under the finger, as the app's own buttons.
struct PlayerPressStyle: ButtonStyle {
	@Environment(\.accessibilityReduceMotion) private var reduceMotion
	@Environment(\.isEnabled) private var isEnabled

	func makeBody(configuration: Configuration) -> some View {
		configuration.label
			.scaleEffect(configuration.isPressed && !reduceMotion ? 0.94 : 1)
			.opacity(isEnabled ? (configuration.isPressed ? 0.7 : 1) : 0.3)
			.animation(.easeOut(duration: 0.12), value: configuration.isPressed)
	}
}

struct PlayerIconButton: View {
	let systemName: String
	let label: String
	var size: CGFloat = 18
	let action: () -> Void

	var body: some View {
		Button(action: action) {
			Image(systemName: systemName)
				.font(.system(size: size, weight: .semibold))
				.foregroundStyle(PlayerTheme.text)
				.frame(width: PlayerTheme.target, height: PlayerTheme.target)
				.contentShape(Rectangle())
		}
		.buttonStyle(PlayerPressStyle())
		.accessibilityLabel(label)
	}
}

/// A dim over the picture and a gradient at each end, so white text reads on a white
/// frame. Still deep enough where the controls end; past them it fades without an edge.
/// The whole-frame dim stays light: subtitles are in the frame and dim with it. The numbers
/// are the Android player's (`PLAYER_CHROME`).
struct PlayerScrim: View {
	let topHeight: CGFloat
	let bottomHeight: CGFloat

	private static let atText = 0.6
	private static let atEdge = 0.78
	private static let fade: CGFloat = 72

	var body: some View {
		ZStack {
			Color.black.opacity(0.12)
			VStack(spacing: 0) {
				shade(over: topHeight, from: .top, to: .bottom)
				Spacer(minLength: 0)
				shade(over: bottomHeight, from: .bottom, to: .top)
			}
		}
		.ignoresSafeArea()
		.allowsHitTesting(false)
	}

	private func shade(over height: CGFloat, from start: UnitPoint, to end: UnitPoint) -> some View {
		let share = height / (height + Self.fade)
		return LinearGradient(
			stops: [
				.init(color: .black.opacity(Self.atEdge), location: 0),
				.init(color: .black.opacity(Self.atText), location: share),
				.init(color: .black.opacity(Self.atText * 0.4), location: share + (1 - share) * 0.45),
				.init(color: .clear, location: 1),
			],
			startPoint: start, endPoint: end
		)
		.frame(height: height + Self.fade)
	}
}

/// Draws its content only once `active` has lasted a moment: a short wait shows nothing.
struct SlowWait<Content: View>: View {
	@ViewBuilder let content: () -> Content
	@State private var shown = false

	var body: some View {
		ZStack {
			if shown { content() }
		}
		.task {
			try? await Task.sleep(nanoseconds: 350_000_000)
			if !Task.isCancelled { shown = true }
		}
	}
}
#endif
