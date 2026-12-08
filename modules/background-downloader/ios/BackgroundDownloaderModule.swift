import ExpoModulesCore
import Foundation
import os

/// Unified-log diagnostics: `print` is invisible in release, and Console.app shows whether iOS woke the app.
let backgroundDownloaderLog = Logger(
  subsystem: "com.kvaus.adafin",
  category: "BackgroundDownloader"
)

enum DownloadError: Error {
  case invalidURL
  case fileOperationFailed
  case downloadFailed
}

/// Optional Live Activity metadata from JS; strings come resolved so translations stay in JS.
struct DownloadMetadataRecord: Record {
  @Field var itemId: String = ""
  @Field var title: String = ""
  @Field var subtitle: String = ""
  @Field var posterFileName: String?
  @Field var estimatedTotalBytes: Double = 0
  @Field var labels: [String: String] = [:]

  func toMetadata() -> DownloadActivityMetadata {
    DownloadActivityMetadata(
      itemId: itemId,
      title: title,
      subtitle: subtitle,
      posterFileName: posterFileName,
      estimatedTotalBytes: Int64(max(estimatedTotalBytes, 0)),
      labels: labels
    )
  }
}

public class BackgroundDownloaderModule: Module {
  static var backgroundCompletionHandler: (() -> Void)?

  /// Confines all mutable download state below: Expo function bodies, the URLSession delegate queue and
  /// `getAllTasks` completions all enter the module. `...Locked` methods run on this queue only.
  private let stateQueue = DispatchQueue(
    label: "com.kvaus.adafin.backgrounddownloader.state"
  )
  private var session: URLSession?
  private var sessionDelegate: DownloadSessionDelegate?
  /// Every download the session holds. There is no queue of our own: a task begun while the app is in the
  /// background is discretionary and rate-limited, so on cellular the next one would wait until the app is
  /// opened. Each download is handed to the session when it is queued, from the foreground, and the session's
  /// one connection per host keeps them in turn (where HTTP/2 or 3 multiplexes, several may run at once).
  private var downloadTasks: [Int: DownloadTaskInfo] = [:]
  private var lastProgressTime: [Int: Date] = [:]
  /// Bytes per task for the continued-processing pill, kept for finished tasks until the session drains, so
  /// its bar spans every download instead of restarting with each one.
  private var keeperProgress: [Int: (written: Int64, total: Int64)] = [:]
  /// Mirrors JS `showDownloadLiveActivity`; gates the activity and the continued-processing keeper's UI.
  private var downloadActivityUIEnabled = true
  /// The "Download on cellular" rule, set per request so it binds every task begun from here on; kept in
  /// UserDefaults as OnCreate may begin downloads before JS runs. Unset, cellular is allowed.
  private var allowsCellularAccess =
    UserDefaults.standard.object(forKey: AdaFinIdentifiers.allowsCellularDefaultsKey) as? Bool
    ?? true
  /// Throttles the unified log heartbeat that shows progress arriving in the background.
  private var lastProgressLogTime = Date.distantPast
  private let taskStore = DownloadTaskStore()

  /// Mirrors `downloadTasks` into the App Group so a transfer finishing after termination resolves on relaunch.
  private func persistTasksLocked() {
    taskStore.save(downloadTasks)
  }

  public func definition() -> ModuleDefinition {
    Name("BackgroundDownloader")

    Events(
      "onDownloadProgress",
      "onDownloadComplete",
      "onDownloadError",
      "onDownloadStarted"
    )

    OnCreate {
      self.stateQueue.sync {
        // Restore the previous process's tasks before reconnecting, so a download completed meanwhile is moved.
        self.downloadTasks = self.taskStore.load()
        let legacyQueue = self.taskStore.loadQueue()
        backgroundDownloaderLog.notice(
          "Module created: restored \(self.downloadTasks.count) task(s), \(legacyQueue.count) left queued by an older build"
        )
        self.initializeSessionLocked()
        self.reconcileLiveActivitiesLocked()
        self.activityCountDidChangeLocked()
        // Builds before this one kept a queue here. Hand what is left of it to the session, once.
        if !legacyQueue.isEmpty {
          self.taskStore.saveQueue([])
          for queued in legacyQueue {
            do {
              _ = try self.beginDownloadLocked(
                urlString: queued.url,
                destinationPath: queued.destinationPath,
                metadata: queued.metadata,
                headers: queued.headers
              )
            } catch {
              backgroundDownloaderLog.error(
                "Could not begin a download left queued: \(error.localizedDescription, privacy: .public)"
              )
            }
          }
        }
      }
    }

    Function("setLiveActivityEnabled") { (enabled: Bool) in
      self.stateQueue.sync {
        self.downloadActivityUIEnabled = enabled
      }
      #if os(iOS)
        if #available(iOS 16.2, *) {
          DownloadLiveActivityController.shared.setEnabled(enabled)
        }
      #endif
      #if os(iOS) && compiler(>=6.2)
        // Turning it off drops the system pill too; the transfer goes on in the background session.
        if #available(iOS 26.0, *), !enabled {
          DownloadContinuedProcessingKeeper.shared.finish()
        }
      #endif
    }

    /// Whether downloads begun from now on may use cellular, expensive or constrained networks.
    Function("setAllowsCellularAccess") { (allowed: Bool) in
      self.stateQueue.sync {
        self.allowsCellularAccess = allowed
        UserDefaults.standard.set(allowed, forKey: AdaFinIdentifiers.allowsCellularDefaultsKey)
      }
    }

    /// The App Group directory the widget extension reads: JS stages posters here, as it can't read Documents.
    Function("getLiveActivityDirectory") { () -> String? in
      #if os(iOS)
        guard let directory = DownloadActivitySharedContainer.directory else { return nil }
        try? FileManager.default.createDirectory(
          at: directory,
          withIntermediateDirectories: true
        )
        return directory.path
      #else
        return nil
      #endif
    }

    AsyncFunction("startDownload") {
      (urlString: String, destinationPath: String?, metadata: DownloadMetadataRecord?,
        headers: [String: String]?) -> Int in
      try self.stateQueue.sync {
        try self.beginDownloadLocked(
          urlString: urlString,
          destinationPath: destinationPath,
          metadata: metadata?.toMetadata(),
          headers: headers
        )
      }
    }

    AsyncFunction("enqueueDownload") {
      (urlString: String, destinationPath: String?, metadata: DownloadMetadataRecord?,
        headers: [String: String]?) -> Int in
      // Begun now, while JS (and so the app) is in the foreground: see `downloadTasks`.
      try self.stateQueue.sync {
        try self.beginDownloadLocked(
          urlString: urlString,
          destinationPath: destinationPath,
          metadata: metadata?.toMetadata(),
          headers: headers
        )
      }
    }

    Function("cancelDownload") { (taskId: Int) in
      self.cancelLiveActivity(taskId: taskId)
      let session = self.stateQueue.sync { self.session }
      session?.getAllTasks { tasks in
        for task in tasks where task.taskIdentifier == taskId {
          task.cancel()
          self.stateQueue.async {
            self.downloadTasks.removeValue(forKey: taskId)
            self.persistTasksLocked()
          }
        }
      }
    }

    /// Nothing waits here on iOS (every download is a session task); kept for the shared module interface.
    Function("cancelQueuedDownload") { (_: String) in }

    Function("cancelAllDownloads") {
      self.cancelAllLiveActivities()
      // Forget the tasks first, so their cancellation callbacks find nothing to rebind the activity to.
      let session = self.stateQueue.sync { () -> URLSession? in
        self.downloadTasks.removeAll()
        self.persistTasksLocked()
        self.activityCountDidChangeLocked()
        return self.session
      }
      session?.getAllTasks { tasks in
        for task in tasks {
          task.cancel()
        }
        self.stateQueue.async {
          self.finishContinuedProcessingIfIdleLocked()
        }
      }
    }

    AsyncFunction("getActiveDownloads") { () -> [[String: Any]] in
      return try await withCheckedThrowingContinuation { continuation in
        let (session, tasksSnapshot) = self.stateQueue.sync {
          (self.session, self.downloadTasks)
        }

        guard let session else {
          continuation.resume(returning: [])
          return
        }

        session.getAllTasks { tasks in
          let activeDownloads = tasks.compactMap { task -> [String: Any]? in
            guard task is URLSessionDownloadTask,
                  let info = tasksSnapshot[task.taskIdentifier] else {
              return nil
            }

            var entry: [String: Any] = [
              "taskId": task.taskIdentifier,
              "url": info.url,
              "state": "running"
            ]
            if let itemId = info.metadata?.itemId {
              entry["itemId"] = itemId
            }
            if let destinationPath = info.destinationPath {
              entry["destinationPath"] = destinationPath
            }
            return entry
          }
          continuation.resume(returning: activeDownloads)
        }
      }
    }
  }

  private func initializeSessionLocked() {
    let config = URLSessionConfiguration.background(
      withIdentifier: AdaFinIdentifiers.urlSession
    )
    config.allowsCellularAccess = true
    config.sessionSendsLaunchEvents = true
    config.isDiscretionary = false
    // Downloads are handed over together; one connection runs them one at a time, the oldest first, as
    // the Live Activity and Downloads show them. HTTP/2 and 3 multiplex on that one connection, so there
    // iOS may run several at once, which everything here also handles.
    config.httpMaximumConnectionsPerHost = 1

    self.sessionDelegate = DownloadSessionDelegate(module: self)
    self.session = URLSession(
      configuration: config,
      delegate: self.sessionDelegate,
      delegateQueue: nil
    )

    backgroundDownloaderLog.notice("Background URLSession initialized")
  }

  /// The URLSession task and its bookkeeping, shared by `startDownload` and `enqueueDownload`.
  private func beginDownloadLocked(
    urlString: String,
    destinationPath: String?,
    metadata: DownloadActivityMetadata?,
    headers: [String: String]? = nil
  ) throws -> Int {
    guard let url = URL(string: urlString) else {
      throw DownloadError.invalidURL
    }

    if session == nil {
      initializeSessionLocked()
    }

    guard let session = self.session else {
      throw DownloadError.downloadFailed
    }

    var request = URLRequest(url: url)
    request.httpMethod = "GET"
    request.timeoutInterval = 300
    // The cellular rule. A request can only narrow what the session allows.
    request.allowsCellularAccess = allowsCellularAccess
    request.allowsExpensiveNetworkAccess = allowsCellularAccess
    request.allowsConstrainedNetworkAccess = allowsCellularAccess
    headers?.forEach { key, value in
      request.setValue(value, forHTTPHeaderField: key)
    }

    let task = session.downloadTask(with: request)
    let taskId = task.taskIdentifier

    downloadTasks[taskId] = DownloadTaskInfo(
      url: urlString,
      destinationPath: destinationPath,
      metadata: metadata,
      headers: headers
    )
    persistTasksLocked()

    task.resume()

    backgroundDownloaderLog.notice(
      "Started download task \(taskId), \(self.downloadTasks.count - 1) other(s) in the session"
    )

    activityCountDidChangeLocked()
    // The activity and the pill follow the oldest download; a later one only adds to the count.
    followOldestTaskLocked()

    var payload: [String: Any] = [
      "taskId": taskId,
      "url": urlString
    ]
    if let itemId = metadata?.itemId {
      payload["itemId"] = itemId
    }
    sendEvent("onDownloadStarted", payload)

    return taskId
  }

  // Delegate entry points, on the URLSession delegate queue: each hops onto stateQueue before touching state.

  func handleProgress(taskId: Int, bytesWritten: Int64, totalBytes: Int64) {
    stateQueue.async {
      self.handleProgressLocked(taskId: taskId, bytesWritten: bytesWritten, totalBytes: totalBytes)
    }
  }

  func handleDownloadComplete(taskId: Int, location: URL, downloadTask: URLSessionDownloadTask) {
    // `location` is valid only until the callback returns: move it synchronously (stateQueue never waits on us).
    stateQueue.sync {
      self.handleDownloadCompleteLocked(taskId: taskId, location: location, downloadTask: downloadTask)
    }
  }

  func handleError(taskId: Int, error: Error) {
    // Synchronous too: the bookkeeping must be settled before the system suspends us again.
    stateQueue.sync {
      self.handleErrorLocked(taskId: taskId, error: error)
    }
  }

  private func handleProgressLocked(taskId: Int, bytesWritten: Int64, totalBytes: Int64) {
    let progress = totalBytes > 0
      ? Double(bytesWritten) / Double(totalBytes)
      : 0.0

    // A download's first bytes: it may now be the one the activity should show.
    if lastProgressTime[taskId] == nil, downloadTasks[taskId] != nil {
      lastProgressTime[taskId] = Date.distantPast
      followOldestTaskLocked()
    }

    // Every callback: the controller rate-limits itself and wants fine samples for its speed average.
    updateLiveActivity(taskId: taskId, bytesWritten: bytesWritten, totalBytes: totalBytes)
    updateContinuedProcessingLocked(
      taskId: taskId,
      bytesWritten: bytesWritten,
      totalBytes: totalBytes
    )

    let lastTime = lastProgressTime[taskId] ?? Date.distantPast
    let now = Date()
    let timeDiff = now.timeIntervalSince(lastTime)

    if now.timeIntervalSince(lastProgressLogTime) >= 10 {
      backgroundDownloaderLog.notice(
        "Progress delivering for task \(taskId): \(bytesWritten) / \(totalBytes) bytes"
      )
      lastProgressLogTime = now
    }

    if timeDiff >= 0.5 {
      var payload: [String: Any] = [
        "taskId": taskId,
        "bytesWritten": bytesWritten,
        "totalBytes": totalBytes,
        "progress": progress
      ]
      if let itemId = downloadTasks[taskId]?.metadata?.itemId {
        payload["itemId"] = itemId
      }
      sendEvent("onDownloadProgress", payload)

      lastProgressTime[taskId] = now
    }
  }

  private func handleDownloadCompleteLocked(
    taskId: Int,
    location: URL,
    downloadTask: URLSessionDownloadTask
  ) {
    guard let taskInfo = downloadTasks[taskId] else {
      backgroundDownloaderLog.error("Completion for task \(taskId) but no task info was found")
      finishLiveActivity(taskId: taskId, state: .failed)
      self.sendEvent("onDownloadError", [
        "taskId": taskId,
        "error": "Download task info not found"
      ])
      // Usually a cancel that removed the info first; no cancellation error follows, so settle here.
      lastProgressTime.removeValue(forKey: taskId)
      taskDidEndLocked(taskId: taskId, completed: false)
      return
    }

    let fileManager = FileManager.default

    do {
      let destinationURL: URL
      let documentsDir = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first!

      if let customPath = taskInfo.destinationPath {
        // Stored when the download was queued, possibly before an update moved the container.
        destinationURL = URL(
          fileURLWithPath: AppContainerPath.current(customPath, documents: documentsDir))
      } else {
        let filename = downloadTask.response?.suggestedFilename
          ?? downloadTask.originalRequest?.url?.lastPathComponent
          ?? "download_\(taskId)"
        destinationURL = documentsDir.appendingPathComponent(filename)
      }

      if fileManager.fileExists(atPath: destinationURL.path) {
        try fileManager.removeItem(at: destinationURL)
      }

      let destinationDirectory = destinationURL.deletingLastPathComponent()
      if !fileManager.fileExists(atPath: destinationDirectory.path) {
        try fileManager.createDirectory(
          at: destinationDirectory,
          withIntermediateDirectories: true,
          attributes: nil
        )
      }

      try fileManager.moveItem(at: location, to: destinationURL)
      AdaFinBackupExclusion.exclude(destinationURL)

      backgroundDownloaderLog.notice("Task \(taskId) completed; file moved into place")

      finishLiveActivity(taskId: taskId, state: .completed)

      var payload: [String: Any] = [
        "taskId": taskId,
        "filePath": destinationURL.path,
        "url": taskInfo.url
      ]
      if let itemId = taskInfo.metadata?.itemId {
        payload["itemId"] = itemId
      }
      sendEvent("onDownloadComplete", payload)

      downloadTasks.removeValue(forKey: taskId)
      lastProgressTime.removeValue(forKey: taskId)
      persistTasksLocked()

      taskDidEndLocked(taskId: taskId, completed: true)
    } catch {
      backgroundDownloaderLog.error(
        "Task \(taskId) file operation failed: \(error.localizedDescription, privacy: .public)"
      )
      finishLiveActivity(taskId: taskId, state: .failed)

      var payload: [String: Any] = [
        "taskId": taskId,
        "error": "File operation failed: \(error.localizedDescription)"
      ]
      if let itemId = taskInfo.metadata?.itemId {
        payload["itemId"] = itemId
      }
      sendEvent("onDownloadError", payload)

      downloadTasks.removeValue(forKey: taskId)
      lastProgressTime.removeValue(forKey: taskId)
      persistTasksLocked()

      taskDidEndLocked(taskId: taskId, completed: false)
    }
  }

  private func handleErrorLocked(taskId: Int, error: Error) {
    let isCancelled = (error as NSError).code == NSURLErrorCancelled
    let itemId = downloadTasks[taskId]?.metadata?.itemId

    if isCancelled {
      backgroundDownloaderLog.notice("Task \(taskId) cancelled")
      // JS usually dismissed the activity already; this covers cancels from elsewhere.
      cancelLiveActivity(taskId: taskId)
    } else {
      finishLiveActivity(taskId: taskId, state: .failed)

      var payload: [String: Any] = [
        "taskId": taskId,
        "error": error.localizedDescription
      ]
      if let itemId {
        payload["itemId"] = itemId
      }
      sendEvent("onDownloadError", payload)
    }

    downloadTasks.removeValue(forKey: taskId)
    lastProgressTime.removeValue(forKey: taskId)
    persistTasksLocked()

    taskDidEndLocked(taskId: taskId, completed: false)
  }

  /// After every completion, failure or cancel: the activity moves on to the next download, and the
  /// keeper ends once the session has drained.
  private func taskDidEndLocked(taskId: Int, completed: Bool) {
    if completed, let entry = keeperProgress[taskId] {
      keeperProgress[taskId] = (entry.total, entry.total)
    } else {
      keeperProgress.removeValue(forKey: taskId)
    }
    activityCountDidChangeLocked()
    followOldestTaskLocked()
    finishContinuedProcessingIfIdleLocked()
  }

  /// The download the activity and the pill show: the oldest that has sent bytes, else the oldest. With
  /// one connection per host that is the one transferring, whatever order the session takes them in.
  private func followOldestTaskLocked() {
    let transferring = downloadTasks.filter { lastProgressTime[$0.key] != nil }
    let candidates = transferring.isEmpty ? downloadTasks : transferring
    guard let oldest = candidates.min(by: { $0.value.createdAt < $1.value.createdAt }) else {
      return
    }
    // Rebinds only when it changed; the controller ignores a start for the task it shows.
    startLiveActivity(taskId: oldest.key, metadata: oldest.value.metadata)
    startContinuedProcessingLocked(metadata: oldest.value.metadata)
  }

  static func setBackgroundCompletionHandler(_ handler: @escaping () -> Void) {
    BackgroundDownloaderModule.backgroundCompletionHandler = handler
  }

  // Wrapped so the module needs no availability checks; compiled away on tvOS. The controller never blocks.

  /// Pushes how many downloads wait behind the one shown, so delegate callbacks never read the tasks.
  private func activityCountDidChangeLocked() {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.setQueuedCount(max(downloadTasks.count - 1, 0))
    #endif
  }

  /// The activity is the main download UI everywhere; on iOS 26+ the mandatory continued-processing pill
  /// shows beside it, and when the keeper expires the card stays, falling back to the timer projection.
  private func startLiveActivity(taskId: Int, metadata: DownloadActivityMetadata?) {
    #if os(iOS)
      guard #available(iOS 16.2, *), let metadata else { return }
      DownloadLiveActivityController.shared.start(taskId: taskId, metadata: metadata)
    #endif
  }

  private func updateLiveActivity(taskId: Int, bytesWritten: Int64, totalBytes: Int64) {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.update(
        taskId: taskId,
        bytesWritten: bytesWritten,
        totalBytes: totalBytes
      )
    #endif
  }

  private func finishLiveActivity(taskId: Int, state: DownloadActivityState) {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.finish(taskId: taskId, state: state)
    #endif
  }

  private func cancelLiveActivity(taskId: Int) {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.cancel(taskId: taskId)
    #endif
  }

  private func cancelAllLiveActivities() {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.cancelAll()
    #endif
  }

  // Keeps the process running during downloads so the activity shows measured percent (iOS 26 toolchains).

  private func startContinuedProcessingLocked(metadata: DownloadActivityMetadata?) {
    #if os(iOS) && compiler(>=6.2)
      guard #available(iOS 26.0, *), downloadActivityUIEnabled else { return }
      // Titled as a status, not the card's title: the pill reads as the task control, the card as the content.
      DownloadContinuedProcessingKeeper.shared.ensureRunning(
        title: metadata?.labels["downloading"] ?? "Downloading",
        subtitle: metadata?.title ?? ""
      )
    #endif
  }

  private func updateContinuedProcessingLocked(
    taskId: Int,
    bytesWritten: Int64,
    totalBytes: Int64
  ) {
    #if os(iOS) && compiler(>=6.2)
      guard #available(iOS 26.0, *) else { return }
      let estimate = { (id: Int) in self.downloadTasks[id]?.metadata?.estimatedTotalBytes ?? 0 }
      keeperProgress[taskId] = (bytesWritten, totalBytes > 0 ? totalBytes : estimate(taskId))
      // One bar over every download: finished ones count in full, waiting ones by their estimate.
      var completed: Int64 = 0
      var total: Int64 = 0
      for entry in keeperProgress.values {
        completed += entry.written
        total += entry.total
      }
      for id in downloadTasks.keys where keeperProgress[id] == nil {
        total += estimate(id)
      }
      DownloadContinuedProcessingKeeper.shared.updateProgress(
        completedBytes: completed,
        totalBytes: total
      )
    #endif
  }

  private func finishContinuedProcessingIfIdleLocked() {
    guard downloadTasks.isEmpty else { return }
    keeperProgress.removeAll()
    #if os(iOS) && compiler(>=6.2)
      guard #available(iOS 26.0, *) else { return }
      DownloadContinuedProcessingKeeper.shared.finish()
    #endif
  }

  /// Reconnects a previous process's activities to restored tasks and clears the rest. Keyed on the persisted
  /// store, not `getAllTasks`, so a transfer that finished while the app was dead keeps its activity.
  private func reconcileLiveActivitiesLocked() {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.reconcile(
        persistedTasks: downloadTasks.compactMapValues(\.metadata)
      )
    #endif
  }
}
