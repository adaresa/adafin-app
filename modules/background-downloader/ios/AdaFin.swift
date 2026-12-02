import Foundation

/// Adafin: identifiers that iOS matches against the app's own configuration,
/// derived from the bundle identifier instead of upstream's literals, so a
/// renamed build keeps background downloads working (FORK.md).
///
/// - `urlSession` must be the same string where the session is created and
///   where `handleEventsForBackgroundURLSession` recognises it.
/// - `continuedProcessingTask` must equal the `<bundleId>.downloads` entry that
///   `plugins/withDownloadLiveActivity.ts` writes to
///   `BGTaskSchedulerPermittedIdentifiers`, or iOS refuses to register it.
enum AdaFinIdentifiers {
  static let bundleIdentifier = Bundle.main.bundleIdentifier ?? "com.kvaus.adafin"
  static let urlSession = "\(bundleIdentifier).backgrounddownloader"
  static let continuedProcessingTask = "\(bundleIdentifier).downloads"
  /// UserDefaults key of the "Download on cellular" rule (`setAllowsCellularAccess`).
  static let allowsCellularDefaultsKey = "adafin.downloads.allowsCellular"
}

/// Adafin: a finished download is media the user can fetch again from their
/// own server, so it stays out of iCloud and iTunes backups (Apple's data
/// storage guidelines). Set per file: the files sit in Documents next to the
/// MMKV store, which should keep being backed up.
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
