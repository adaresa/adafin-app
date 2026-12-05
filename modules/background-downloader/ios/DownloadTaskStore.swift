import Foundation

/// Metadata JS attaches so the Live Activity renders without a JS runtime; strings come resolved.
struct DownloadActivityMetadata: Codable {
  var itemId: String
  var title: String
  var subtitle: String
  var posterFileName: String?
  var estimatedTotalBytes: Int64
  var labels: [String: String]
}

struct DownloadTaskInfo: Codable {
  let url: String
  let destinationPath: String?
  var metadata: DownloadActivityMetadata?
  var createdAt: Date = Date()
  /// Proxy auth headers, left out of `CodingKeys`: credentials don't go in the unencrypted App Group, and
  /// the background transfer already carries them.
  var headers: [String: String]?

  private enum CodingKeys: String, CodingKey {
    case url, destinationPath, metadata, createdAt
  }
}

/// A download waiting behind the active one, persisted so a queue lost to a process death resumes natively.
struct QueuedDownloadInfo: Codable {
  let url: String
  let destinationPath: String?
  var metadata: DownloadActivityMetadata?
  var createdAt: Date = Date()
  /// Not persisted (see `DownloadTaskInfo.headers`): restored after a process death, a gated server
  /// rejects it and the item must be queued again.
  var headers: [String: String]?

  private enum CodingKeys: String, CodingKey {
    case url, destinationPath, metadata, createdAt
  }
}

/// Persists in-flight task info across termination. Load-bearing: a background session finishes after the
/// app dies and the relaunch delivers `didFinishDownloadingTo`; with the map in memory only the file is
/// never moved and the download is lost. Task ids are stable across relaunches.
/// Not synchronized: the module confines every call to its state queue.
final class DownloadTaskStore {
  private static let storageKey = "com.fredrikburmester.streamyfin.backgrounddownloader.tasks"
  private static let queueStorageKey = "com.fredrikburmester.streamyfin.backgrounddownloader.queue"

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

  func loadQueue() -> [QueuedDownloadInfo] {
    guard let data = defaults.data(forKey: Self.queueStorageKey),
      let decoded = try? JSONDecoder().decode([QueuedDownloadInfo].self, from: data)
    else {
      return []
    }
    let cutoff = Date().addingTimeInterval(-Self.maxEntryAge)
    return decoded.filter { $0.createdAt > cutoff }
  }

  func saveQueue(_ queue: [QueuedDownloadInfo]) {
    guard let data = try? JSONEncoder().encode(queue) else { return }
    defaults.set(data, forKey: Self.queueStorageKey)
  }
}
