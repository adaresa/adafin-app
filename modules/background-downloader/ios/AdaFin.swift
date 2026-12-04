import Foundation

/// Identifiers iOS matches against the app's configuration, derived from the bundle id so a renamed
/// build keeps background downloads working. `urlSession` must match where
/// `handleEventsForBackgroundURLSession` recognises it; `continuedProcessingTask` must equal the
/// `<bundleId>.downloads` entry `withDownloadLiveActivity.ts` writes to `BGTaskSchedulerPermittedIdentifiers`.
enum AdaFinIdentifiers {
  static let bundleIdentifier = Bundle.main.bundleIdentifier ?? "com.kvaus.adafin"
  static let urlSession = "\(bundleIdentifier).backgrounddownloader"
  static let continuedProcessingTask = "\(bundleIdentifier).downloads"
  /// UserDefaults key of the "Download on cellular" rule (`setAllowsCellularAccess`).
  static let allowsCellularDefaultsKey = "adafin.downloads.allowsCellular"
}

/// A finished download can be fetched again from the server, so it stays out of iCloud and iTunes
/// backups. Set per file: Documents also holds the MMKV store, which stays backed up.
enum AdaFinBackupExclusion {
  static func exclude(_ url: URL) {
    var url = url
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    do {
      try url.setResourceValues(values)
    } catch {
      backgroundDownloaderLog.error(
        "Could not exclude a download from backup: \(error.localizedDescription, privacy: .public)"
      )
    }
  }
}
