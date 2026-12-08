import Foundation

/// The tracked download's state, outside the `os(iOS)` guard: the tvOS build names it too.
public enum DownloadActivityState: String, Codable, Hashable {
  case downloading
  case completed
  case failed
  case queued
}

#if os(iOS)
  import ActivityKit

  /// Shared by the app and the widget extension (added by path in `withDownloadLiveActivity.ts`): ActivityKit
  /// matches the unqualified type name, so both must stay identical. Per-download fields live in
  /// `ContentState`, as one activity covers every download (`Activity.request` is foreground-only).
  @available(iOS 16.1, *)
  public struct DownloadActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
      /// The item whose poster is shown.
      public var itemId: String
      public var title: String
      public var subtitle: String
      /// File name in the App Group container: the extension can't read Documents, so JS stages the poster there.
      public var posterFileName: String?
      /// Fraction genuinely done, 0...1, frozen while suspended (the countdown keeps moving). Never inflate it.
      public var progress: Double
      public var bytesDownloaded: Int64
      /// `0` when the server sent no `Content-Length` (transcoding) and no estimate exists either.
      public var totalBytes: Int64
      public var speedBytesPerSec: Double
      /// Downloads that have not started to receive bytes; the subtitle already shows the counts.
      public var queuedCount: Int
      public var state: DownloadActivityState
      /// Start of the self-advancing bar, anchored so push time equals `progress`; timer views animate while suspended.
      public var progressBarStartDate: Date?
      /// Projected completion from the smoothed speed with a haircut; nil until a speed exists (measured bar then).
      public var projectedEndDate: Date?

      public init(
        itemId: String,
        title: String,
        subtitle: String,
        posterFileName: String?,
        progress: Double,
        bytesDownloaded: Int64,
        totalBytes: Int64,
        speedBytesPerSec: Double,
        queuedCount: Int,
        state: DownloadActivityState,
        progressBarStartDate: Date? = nil,
        projectedEndDate: Date? = nil
      ) {
        self.itemId = itemId
        self.title = title
        self.subtitle = subtitle
        self.posterFileName = posterFileName
        self.progress = progress
        self.bytesDownloaded = bytesDownloaded
        self.totalBytes = totalBytes
        self.speedBytesPerSec = speedBytesPerSec
        self.queuedCount = queuedCount
        self.state = state
        self.progressBarStartDate = progressBarStartDate
        self.projectedEndDate = projectedEndDate
      }
    }

    /// Strings resolved in JS, keyed by `DownloadActivityState.rawValue`; the same for every download.
    public var labels: [String: String]

    public init(labels: [String: String]) {
      self.labels = labels
    }

    public func label(for state: DownloadActivityState) -> String {
      labels[state.rawValue] ?? ""
    }
  }

  /// The App Group container both targets share; `withDownloadLiveActivity.ts` writes its id to each Info.plist.
  public enum DownloadActivitySharedContainer {
    public static let infoPlistKey = "StreamyfinDownloadsAppGroupIdentifier"

    public static var appGroupIdentifier: String? {
      Bundle.main.object(forInfoDictionaryKey: infoPlistKey) as? String
    }

    public static var directory: URL? {
      guard let appGroupIdentifier else { return nil }
      return FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: appGroupIdentifier
      )?.appendingPathComponent("LiveActivity", isDirectory: true)
    }

    public static func posterURL(fileName: String?) -> URL? {
      guard let fileName, !fileName.isEmpty, let directory else { return nil }
      return directory.appendingPathComponent(fileName)
    }
  }
#endif
