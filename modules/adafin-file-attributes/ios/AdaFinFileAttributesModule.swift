import ExpoModulesCore
import Foundation

/**
 Adafin: file attributes expo-file-system has no API for. Offline manhwa chapters live under
 Application Support, and the store's root is excluded from iCloud and device backups once:
 the exclusion covers everything below it, so pages written later need no call of their own.
 */
public class AdaFinFileAttributesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AdaFinFileAttributes")

    /// Sets NSURLIsExcludedFromBackupKey on a file or folder. False when it does not exist or iOS refused.
    Function("excludeFromBackup") { (uri: String) -> Bool in
      guard var url = URL(string: uri), url.isFileURL else { return false }
      guard FileManager.default.fileExists(atPath: url.path) else { return false }
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      do {
        try url.setResourceValues(values)
        return true
      } catch {
        return false
      }
    }

    /// Whether the item is excluded, for the device checklist and tests on a build.
    Function("isExcludedFromBackup") { (uri: String) -> Bool in
      guard let url = URL(string: uri), url.isFileURL else { return false }
      let values = try? url.resourceValues(forKeys: [.isExcludedFromBackupKey])
      return values?.isExcludedFromBackup ?? false
    }
  }
}
