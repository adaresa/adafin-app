import ActivityKit
import SwiftUI
import WidgetKit

private let brandTint = Color(red: 0.576, green: 0.200, blue: 0.918)  // #9333EA

/// Live Activity for the active download. Text needs no translation: byte counts are formatted for the
/// locale and the state label comes from JS. No time remaining: an ETA from a spiky speed average jumped
/// around, while a measured percentage only moves forward.
struct DownloadActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: DownloadActivityAttributes.self) { context in
      LockScreenView(context: context)
        .activityBackgroundTint(Color.black.opacity(0.55))
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          PosterView(fileName: context.state.posterFileName, size: 46)
            .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(alignment: .leading, spacing: 2) {
            Text(context.state.title)
              .font(.headline)
              .lineLimit(1)
            Text(subtitleText(for: context))
              .font(.caption)
              .foregroundStyle(.secondary)
              .lineLimit(1)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        }
        DynamicIslandExpandedRegion(.trailing) {
          TrailingStatus(context: context)
        }
        DynamicIslandExpandedRegion(.bottom) {
          ProgressBar(context: context)
        }
      } compactLeading: {
        Image(systemName: leadingSymbol(for: context))
          .foregroundStyle(isProgressStale(context) ? Color.secondary : brandTint)
      } compactTrailing: {
        CompactTrailing(context: context)
      } minimal: {
        Image(systemName: leadingSymbol(for: context))
          .foregroundStyle(isProgressStale(context) ? Color.secondary : brandTint)
      }
      .keylineTint(brandTint)
    }
  }
}

private struct LockScreenView: View {
  let context: ActivityViewContext<DownloadActivityAttributes>

  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      PosterView(fileName: context.state.posterFileName, size: 60)

      VStack(alignment: .leading, spacing: 5) {
        HStack(alignment: .firstTextBaseline) {
          Text(context.state.title)
            .font(.headline)
            .lineLimit(1)
          Spacer(minLength: 8)
          Text(context.attributes.label(for: context.state.state))
            .font(.caption2.weight(.semibold))
            .foregroundStyle(context.state.state == .failed ? .red : .secondary)
            .lineLimit(1)
        }

        Text(subtitleText(for: context))
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .lineLimit(1)

        ProgressBar(context: context)

        HStack {
          if context.state.state == .downloading {
            // Instant swap, not a fade: the line changes every second and a fade reads as flicker. Not numericText:
            // the string mixes units and separators.
            Text(transferredText(for: context))
              .font(.caption2)
              .foregroundStyle(.secondary)
              .contentTransition(.identity)
          }
          Spacer(minLength: 8)
          PercentLabel(context: context)
        }
      }
    }
    .padding(16)
  }
}

private struct ProgressBar: View {
  let context: ActivityViewContext<DownloadActivityAttributes>

  var body: some View {
    // The timer-driven bar advances while the app is suspended; without a projection, the measured bar.
    if let interval = projectionInterval(for: context) {
      ProgressView(timerInterval: interval, countsDown: false) {
        EmptyView()
      } currentValueLabel: {
        EmptyView()
      }
      .progressViewStyle(.linear)
      .tint(progressTint(for: context))
    } else {
      ProgressView(value: displayProgress(for: context))
        .progressViewStyle(.linear)
        .tint(progressTint(for: context))
    }
  }
}

private struct PercentLabel: View {
  let context: ActivityViewContext<DownloadActivityAttributes>

  var body: some View {
    if context.state.state == .downloading {
      HStack(spacing: 3) {
        if isProgressStale(context) {
          Image(systemName: "clock.arrow.circlepath")
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
        // Measured percent, not a countdown; it freezes while suspended, the bar beside it keeps moving.
        // numericText rolls the digits instead of fading the label.
        Text(percentText(for: context))
          .font(.caption.weight(.semibold))
          .monospacedDigit()
          .contentTransition(.numericText())
          .foregroundStyle(isProgressStale(context) ? Color.secondary : brandTint)
      }
    }
  }
}

private struct TrailingStatus: View {
  let context: ActivityViewContext<DownloadActivityAttributes>

  var body: some View {
    VStack(alignment: .trailing, spacing: 2) {
      Text(percentText(for: context))
        .font(.body.weight(.semibold))
        .monospacedDigit()
        .contentTransition(.numericText())
        .foregroundStyle(isProgressStale(context) ? .secondary : .primary)
      if context.state.queuedCount > 0 {
        Text("+\(context.state.queuedCount)")
          .font(.caption2)
          .contentTransition(.numericText())
          .foregroundStyle(.secondary)
      }
    }
  }
}

private struct CompactTrailing: View {
  let context: ActivityViewContext<DownloadActivityAttributes>

  var body: some View {
    Text(percentText(for: context))
      .monospacedDigit()
      .contentTransition(.numericText())
      .foregroundStyle(isProgressStale(context) ? Color.secondary : brandTint)
  }
}

private struct PosterView: View {
  let fileName: String?
  let size: CGFloat

  var body: some View {
    Group {
      if let image = loadPoster() {
        Image(uiImage: image)
          .resizable()
          .aspectRatio(contentMode: .fill)
      } else {
        ZStack {
          Color.white.opacity(0.12)
          Image(systemName: "arrow.down.circle.fill")
            .font(.system(size: size * 0.4))
            .foregroundStyle(brandTint)
        }
      }
    }
    .frame(width: size, height: size * 1.5)
    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
  }

  /// The extension can't read Documents: posters are staged in the App Group container.
  private func loadPoster() -> UIImage? {
    guard let url = DownloadActivitySharedContainer.posterURL(fileName: fileName) else {
      return nil
    }
    return UIImage(contentsOfFile: url.path)
  }
}

/// Past its stale date while still downloading: the app is suspended and the numbers frozen, so the
/// stale look keeps a frozen 16% from looking live.
private func isProgressStale(_ context: ActivityViewContext<DownloadActivityAttributes>) -> Bool {
  context.isStale && context.state.state == .downloading
}

private func progressTint(for context: ActivityViewContext<DownloadActivityAttributes>) -> Color {
  if context.state.state == .failed { return .red }
  return isProgressStale(context) ? brandTint.opacity(0.4) : brandTint
}

/// The self-advancing bar's interval, when the last update carried a projection. Past its end the bar
/// parks full, and the stale look keeps that from looking confident.
private func projectionInterval(
  for context: ActivityViewContext<DownloadActivityAttributes>
) -> ClosedRange<Date>? {
  guard context.state.state == .downloading,
    let start = context.state.progressBarStartDate,
    let end = context.state.projectedEndDate,
    end > start
  else { return nil }
  return start...end
}

private func leadingSymbol(for context: ActivityViewContext<DownloadActivityAttributes>) -> String {
  isProgressStale(context)
    ? "clock.arrow.circlepath"
    : compactSymbol(for: context.state.state)
}

private func displayProgress(for context: ActivityViewContext<DownloadActivityAttributes>) -> Double
{
  switch context.state.state {
  case .completed: return 1
  case .queued: return 0
  default: return min(max(context.state.progress, 0), 1)
  }
}

private func percentText(for context: ActivityViewContext<DownloadActivityAttributes>) -> String {
  "\(Int((displayProgress(for: context) * 100).rounded()))%"
}

private func subtitleText(for context: ActivityViewContext<DownloadActivityAttributes>) -> String {
  let subtitle = context.state.subtitle
  guard context.state.queuedCount > 0, context.state.state == .downloading else { return subtitle }
  let queued = "+\(context.state.queuedCount)"
  return subtitle.isEmpty ? queued : "\(subtitle) · \(queued)"
}

private func transferredText(for context: ActivityViewContext<DownloadActivityAttributes>) -> String
{
  let formatter = ByteCountFormatter()
  formatter.countStyle = .file
  let downloaded = formatter.string(fromByteCount: context.state.bytesDownloaded)

  var parts: [String] = []
  if context.state.totalBytes > 0 {
    parts.append("\(downloaded) / \(formatter.string(fromByteCount: context.state.totalBytes))")
  } else {
    parts.append(downloaded)
  }
  // A speed frozen at its pre-suspension value is a lie; drop it once the update has gone stale.
  if !isProgressStale(context), context.state.speedBytesPerSec > 0 {
    let speed = formatter.string(fromByteCount: Int64(context.state.speedBytesPerSec))
    parts.append("\(speed)/s")
  }
  return parts.joined(separator: " · ")
}

private func compactSymbol(for state: DownloadActivityState) -> String {
  switch state {
  case .completed: return "checkmark.circle.fill"
  case .failed: return "exclamationmark.triangle.fill"
  case .queued: return "clock"
  case .downloading: return "arrow.down.circle.fill"
  }
}
