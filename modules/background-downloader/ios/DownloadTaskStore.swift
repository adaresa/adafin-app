import Foundation

/// Metadata JS attaches so the Live Activity renders without a JS runtime; strings come resolved.
struct DownloadActivityMetadata: Codable {
  var itemId: String
  var title: String
  var subtitle: String
  var posterFileName: String?
  var estimatedTotalBytes: Int64
  var labels: [String: String]
  /// A server transcode (one ffmpeg job each), which the module runs only a few at a time. Optional so
  /// tasks persisted before it decode.
  var transcoded: Bool?
}

struct DownloadTaskInfo: Codable {
  let url: String
  let destinationPath: String?
  var metadata: DownloadActivityMetadata?
  var createdAt: Date = Date()
  /// The "Download on cellular" rule the task was created with: a task keeps it for life, so JS restarts
  /// the ones that no longer match the setting. Nil for tasks persisted before it was kept.
  var allowsCellular: Bool?
  /// Created while the app was in the background, so discretionary: iOS may hold it for hours. The module
  /// creates such a task again when the app comes to the foreground, if it has not started.
  var beganInBackground: Bool?
  /// Whether it was created with headers, which a relaunch loses (see `headers`).
  var hadHeaders: Bool?
  /// Proxy auth headers, left out of `CodingKeys`: credentials don't go in the unencrypted App Group, and
  /// the background transfer already carries them.
  var headers: [String: String]?

  private enum CodingKeys: String, CodingKey {
    case url, destinationPath, metadata, createdAt, allowsCellular, beganInBackground, hadHeaders
  }
}

/// A transcode waiting for one of the module's transcode slots; no session task exists for it yet.
struct QueuedDownloadInfo: Codable {
  let url: String
  let destinationPath: String?
  var metadata: DownloadActivityMetadata?
  var createdAt: Date = Date()
  /// Not persisted (see `DownloadTaskInfo.headers`). One that had them is not restored after a process
  /// death: a gated server would reject it, so JS queues it again with them.
  var headers: [String: String]?
  var hadHeaders: Bool = false

  private enum CodingKeys: String, CodingKey {
    case url, destinationPath, metadata, createdAt, hadHeaders
  }
}

/// Persists in-flight task info across termination. Load-bearing: a background session finishes after the
/// app dies and the relaunch delivers `didFinishDownloadingTo`; with the map in memory only the file is
/// never moved and the download is lost. Task ids are stable across relaunches.
/// Not synchronized: the module confines every call to its state queue.
final class DownloadTaskStore {
  private static let storageKey = "com.fredrikburmester.streamyfin.backgrounddownloader.tasks"
  /// Where builds that queued every download natively kept that queue. Cleared at launch: JS re-enqueues
  /// those records itself, with their headers.
  private static let legacyQueueStorageKey =
    "com.fredrikburmester.streamyfin.backgrounddownloader.queue"
  private static let pendingStorageKey = "adafin.backgrounddownloader.pendingTranscodes"

  private let defaults: UserDefaults

  init() {
    #if os(iOS)
      if let appGroupIdentifier = DownloadActivitySharedContainer.appGroupIdentifier,
        let suite = UserDefaults(suiteName: appGroupIdentifier)
      {
        defaults = suite
      } else {
        defaults = .standard
      }
    #else
      defaults = .standard
    #endif
  }

  /// Never pruned against live tasks at launch: a queued `didFinishDownloadingTo` can arrive after the
  /// session is recreated, for a task already gone from `getAllTasks`. An age cap bounds growth.
  private static let maxEntryAge: TimeInterval = 7 * 24 * 60 * 60

  func load() -> [Int: DownloadTaskInfo] {
    guard let data = defaults.data(forKey: Self.storageKey),
      let decoded = try? JSONDecoder().decode([String: DownloadTaskInfo].self, from: data)
    else {
      return [:]
    }
    let cutoff = Date().addingTimeInterval(-Self.maxEntryAge)
    return decoded.reduce(into: [Int: DownloadTaskInfo]()) { result, entry in
      if let taskId = Int(entry.key), entry.value.createdAt > cutoff {
        result[taskId] = entry.value
      }
    }
  }

  func save(_ tasks: [Int: DownloadTaskInfo]) {
    let encodable = tasks.reduce(into: [String: DownloadTaskInfo]()) { result, entry in
      result[String(entry.key)] = entry.value
    }
    guard let data = try? JSONEncoder().encode(encodable) else { return }
    defaults.set(data, forKey: Self.storageKey)
  }

  func clearLegacyQueue() {
    defaults.removeObject(forKey: Self.legacyQueueStorageKey)
  }

  func loadPending() -> [QueuedDownloadInfo] {
    guard let data = defaults.data(forKey: Self.pendingStorageKey),
      let decoded = try? JSONDecoder().decode([QueuedDownloadInfo].self, from: data)
    else {
      return []
    }
    let cutoff = Date().addingTimeInterval(-Self.maxEntryAge)
    return decoded.filter { $0.createdAt > cutoff }
  }

  func savePending(_ queue: [QueuedDownloadInfo]) {
    guard let data = try? JSONEncoder().encode(queue) else { return }
    defaults.set(data, forKey: Self.pendingStorageKey)
  }
}
