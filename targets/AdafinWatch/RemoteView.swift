import SwiftUI

/// The whole app: one screen.
struct RemoteView: View {
  let remote: Remote

  var body: some View {
    NavigationStack {
      Group {
        switch remote.screen {
        case .starting:
          ProgressView()
        case .signedOut:
          Message(
            symbol: "iphone", title: "Open Adafin on your iPhone",
            text: "Log in there and this remote is ready.")
        case .unreachable:
          Message(
            symbol: "wifi.slash", title: "Can’t reach your server", text: "Trying again…")
        case .nothing:
          Message(
            symbol: "tv", title: "Nothing playing", text: "Start something on your TV.")
        case .playing:
          if let snapshot = remote.snapshot { PlayingView(remote: remote, snapshot: snapshot) }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .toolbar { if let device { DeviceName(name: device) } }
    }
  }

  private var device: String? {
    guard remote.screen == .playing, let session = remote.snapshot?.session else { return nil }
    return session.deviceName ?? session.client
  }
}

/// Beside the clock. A navigation title would take a line of its own under it.
private struct DeviceName: ToolbarContent {
  let name: String

  var body: some ToolbarContent {
    if #available(watchOS 26, *) {
      ToolbarItem(placement: .topBarLeading) { label }.sharedBackgroundVisibility(.hidden)
    } else {
      ToolbarItem(placement: .topBarLeading) { label }
    }
  }

  private var label: some View {
    Text(name)
      .font(.footnote)
      .foregroundStyle(Color.tideText2)
      .lineLimit(1)
      .frame(maxWidth: 92, alignment: .leading)
  }
}

private struct Message: View {
  let symbol: String
  let title: String
  let text: String

  var body: some View {
    ViewThatFits(in: .vertical) {
      content
      ScrollView { content }
    }
  }

  private var content: some View {
    VStack(spacing: 6) {
      Image(systemName: symbol)
        .font(.title2)
        .foregroundStyle(Color.tideText2)
        .padding(.bottom, 4)
        .accessibilityHidden(true)
      Text(title)
        .font(.system(.headline, design: .serif))
        .foregroundStyle(Color.tideText)
      Text(text)
        .font(.footnote)
        .foregroundStyle(Color.tideText2)
    }
    .multilineTextAlignment(.center)
    .fixedSize(horizontal: false, vertical: true)
    .padding(.horizontal, 4)
    .accessibilityElement(children: .combine)
  }
}

private struct PlayingView: View {
  let remote: Remote
  let snapshot: Snapshot

  @Environment(\.isLuminanceReduced) private var dimmed

  var body: some View {
    // Between two words from the TV the watch counts on by itself.
    TimelineView(.periodic(from: .now, by: 1)) { _ in
      let now = Date()
      let offer = dimmed ? nil : remote.offer(at: now)
      VStack(spacing: 0) {
        Names(snapshot: snapshot, failed: remote.failed)
        Spacer(minLength: 4)
        Transport(remote: remote, snapshot: snapshot, paused: snapshot.isPaused(at: now), offered: offer != nil)
        Spacer(minLength: 4)
        // One place for both, so that nothing moves under a finger when the button comes.
        ZStack {
          if let offer {
            OfferButton(offer: offer) { remote.take(offer) }
              .transition(.opacity)
          } else if snapshot.duration > 0 {
            Timeline(position: snapshot.position(at: now), duration: snapshot.duration)
              .transition(.opacity)
          }
        }
        .frame(height: 40)
        .animation(.easeOut(duration: 0.2), value: offer)
      }
      .padding(.horizontal, 4)
      // A tap on the wrist: there is something to skip.
      .sensoryFeedback(trigger: offer) { old, new in old == nil && new != nil ? .increase : nil }
    }
    .modifier(CrownVolume(remote: remote, enabled: snapshot.session.canChangeVolume))
  }
}

private struct Names: View {
  let snapshot: Snapshot
  let failed: Bool

  var body: some View {
    let item = snapshot.session.item
    VStack(spacing: 1) {
      Text(item?.seriesName ?? item?.name ?? "")
        .font(.system(.headline, design: .serif))
        .foregroundStyle(Color.tideText)
      Text(failed ? "That didn’t reach the TV" : line(item))
        .font(.footnote)
        .foregroundStyle(failed ? Color.tideText : Color.tideText2)
    }
    .lineLimit(1)
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }

  private func line(_ item: Session.Item?) -> String {
    guard let item else { return "" }
    guard item.seriesName != nil else { return item.year.map(String.init) ?? " " }
    var place: String?
    if let episode = item.episode {
      place = item.season.map { "S\($0) E\(episode)" } ?? "E\(episode)"
    }
    return [place, item.name].compactMap { $0 }.joined(separator: " · ")
  }
}

private struct Transport: View {
  let remote: Remote
  let snapshot: Snapshot
  let paused: Bool
  /// The double tap of two fingers belongs to the skip button while there is one.
  let offered: Bool

  var body: some View {
    let account = remote.account
    let busy = snapshot.betweenSince != nil
    HStack(spacing: 10) {
      if snapshot.session.canSeek {
        SeekButton(seconds: account?.back ?? 10, forward: false) { remote.move(by: -$0) }
      }
      Button(action: remote.playPause) {
        ZStack {
          Circle().fill(Color.accentColor)
          if busy {
            ProgressView().tint(Color.tideOnAccent)
          } else {
            Image(systemName: paused ? "play.fill" : "pause.fill")
              .font(.system(size: 28, weight: .semibold))
              .foregroundStyle(Color.tideOnAccent)
              .contentTransition(.symbolEffect(.replace))
          }
        }
        .frame(width: 66, height: 66)
      }
      .buttonStyle(PressStyle())
      .disabled(busy)
      .modifier(DoubleTap(enabled: !offered))
      .accessibilityLabel(paused ? "Play" : "Pause")
      if snapshot.session.canSeek {
        SeekButton(seconds: account?.forward ?? 30, forward: true) { remote.move(by: $0) }
      }
    }
  }
}

private struct SeekButton: View {
  let seconds: Int
  let forward: Bool
  let action: (Int) -> Void

  /// The numbers SF Symbols has an arrow around.
  private static let drawn = [5, 10, 15, 30, 45, 60, 75, 90]

  var body: some View {
    Button { action(seconds) } label: {
      Image(systemName: symbol)
        .font(.system(size: 23, weight: .medium))
        .foregroundStyle(Color.tideText)
        .frame(width: 48, height: 48)
        .background(Color.tideButton, in: Circle())
    }
    .buttonStyle(PressStyle())
    .accessibilityLabel("Skip \(forward ? "forward" : "back") \(seconds) seconds")
  }

  private var symbol: String {
    let name = forward ? "goforward" : "gobackward"
    return Self.drawn.contains(seconds) ? "\(name).\(seconds)" : name
  }
}

private struct OfferButton: View {
  let offer: Offer
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 6) {
        Text(label).lineLimit(1).minimumScaleFactor(0.8)
        Image(systemName: "forward.end.fill").imageScale(.small)
      }
      .font(.body.weight(.semibold))
      .foregroundStyle(Color.black)
      .frame(maxWidth: .infinity, minHeight: 40)
      .background(Color.tideText, in: Capsule())
    }
    .buttonStyle(PressStyle())
    .modifier(DoubleTap(enabled: true))
    .accessibilityLabel(label)
  }

  private var label: String {
    switch offer {
    case .nextEpisode: "Next episode"
    case .skip(.intro, _): "Skip intro"
    case .skip(.outro, _): "Skip credits"
    case .skip(.recap, _): "Skip recap"
    case .skip(.commercial, _): "Skip commercial"
    case .skip(.preview, _): "Skip preview"
    }
  }
}

private struct Timeline: View {
  let position: Double
  let duration: Double

  var body: some View {
    VStack(spacing: 5) {
      GeometryReader { space in
        ZStack(alignment: .leading) {
          Capsule().fill(Color.tideTrack)
          Capsule().fill(Color.accentColor)
            .frame(width: max(4, space.size.width * min(1, position / duration)))
        }
      }
      .frame(height: 4)
      HStack {
        Text(clock(position))
        Spacer()
        Text("-\(clock(duration - position))")
      }
      .font(.system(.caption2).monospacedDigit())
      .foregroundStyle(Color.tideText2)
    }
    .accessibilityElement()
    .accessibilityLabel("\(clock(position)) of \(clock(duration))")
  }
}

/// Apple's double tap of thumb and finger presses the one thing most likely wanted.
private struct DoubleTap: ViewModifier {
  let enabled: Bool

  func body(content: Content) -> some View {
    if #available(watchOS 11, *) {
      content.handGestureShortcut(.primaryAction, isEnabled: enabled)
    } else {
      content
    }
  }
}

private struct CrownVolume: ViewModifier {
  let remote: Remote
  let enabled: Bool

  /// Where the crown stands, which means nothing: only the steps between do.
  @State private var turned = 0.0
  @State private var sent = 0
  @State private var turning = false

  func body(content: Content) -> some View {
    if enabled {
      content
        .focusable()
        .focusEffectDisabled()
        .digitalCrownRotation(
          detent: $turned, from: -100_000, through: 100_000, by: 1, sensitivity: .low,
          isContinuous: false, isHapticFeedbackEnabled: true,
          onChange: { _ in turning = true }, onIdle: { turning = false }
        )
        .digitalCrownAccessory {
          Image(systemName: "speaker.wave.2.fill").font(.caption2)
        }
        .digitalCrownAccessory(turning ? .visible : .hidden)
        .onChange(of: turned) { _, now in
          let step = Int(now.rounded())
          if step != sent { remote.changeVolume(by: step - sent) }
          sent = step
        }
    } else {
      content
    }
  }
}
