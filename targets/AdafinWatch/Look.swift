import SwiftUI

/// Tide's colours (`design/colors.ts`) that the watch needs. The accent is the asset catalog's.
extension Color {
  static let tideText = Color(red: 0.957, green: 0.949, blue: 0.973)
  static let tideText2 = Color(red: 0.651, green: 0.631, blue: 0.690)
  static let tideOnAccent = Color(red: 0.016, green: 0.098, blue: 0.110)
  static let tideTrack = Color.white.opacity(0.18)
  static let tideButton = Color.white.opacity(0.13)
}

struct PressStyle: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .contentShape(Rectangle())
      .scaleEffect(configuration.isPressed && !reduceMotion ? 0.92 : 1)
      .opacity(configuration.isPressed ? 0.75 : 1)
      .animation(.easeOut(duration: 0.16), value: configuration.isPressed)
  }
}

func clock(_ seconds: Double) -> String {
  let whole = Int(max(0, seconds))
  let (hours, minutes, rest) = (whole / 3600, whole / 60 % 60, whole % 60)
  return hours > 0
    ? String(format: "%d:%02d:%02d", hours, minutes, rest)
    : String(format: "%d:%02d", minutes, rest)
}
