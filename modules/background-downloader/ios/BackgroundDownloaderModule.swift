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
  private var downloadTasks: [Int: DownloadTaskInfo] = [:]
  private var downloadQueue: [QueuedDownloadInfo] = []
  private var lastProgressTime: [Int: Date] = [:]
  /// Mirrors JS `showDownloadLiveActivity`; gates the activity and the continued-processing keeper's UI.
  private var downloadActivityUIEnabled = true
  /// The "Download on cellular" rule, set per request so it binds every task begun from here on; kept in
  /// UserDefaults as OnCreate re-arms the queue before JS runs. Unset, cellular is allowed.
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
        self.downloadQueue = self.taskStore.loadQueue()
        backgroundDownloaderLog.notice(
          "Module created: restored \(self.downloadTasks.count) task(s), \(self.downloadQueue.count) queued"
        )
        self.initializeSessionLocked()
        self.reconcileLiveActivitiesLocked()
        self.queueDidChangeLocked()
        // Re-arm a queue that outlived its process. A no-op while a restored task is in flight; a gone one
        // (force-quit cancels) gets its cancellation error after reconnecting, and handleError advances.
        self.processNextInQueueSafelyLocked()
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
      try self.stateQueue.sync { () throws -> Int in
        let wasEmpty = self.downloadQueue.isEmpty
        self.downloadQueue.append(
          QueuedDownloadInfo(
            url: urlString,
            destinationPath: destinationPath,
            metadata: metadata?.toMetadata(),
            headers: headers
          )
        )
        self.queueDidChangeLocked()

        if wasEmpty {
          return try self.processNextInQueueLocked()
        }

        // -1: queued, no task yet.
        return -1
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

    Function("cancelQueuedDownload") { (url: String) in
      self.stateQueue.sync {
        self.downloadQueue.removeAll { queuedItem in
          queuedItem.url == url
        }
        self.queueDidChangeLocked()
      }
    }

    Function("cancelAllDownloads") {
      self.cancelAllLiveActivities()
      // Clear the queue too, or the cancellation callbacks would start the next queued item.
      let session = self.stateQueue.sync { () -> URLSession? in
        self.downloadQueue.removeAll()
        self.queueDidChangeLocked()
        return self.session
      }
      session?.getAllTasks { tasks in
        for task in tasks {
          task.cancel()
        }
        self.stateQueue.async {
          self.downloadTasks.removeAll()
          self.persistTasksLocked()
          self.finishContinuedProcessingIfIdleLocked()
        }
      }
    }

    AsyncFunction("getActiveDownloads") { () -> [[String: Any]] in
      return try await withCheckedThrowingContinuation { continuation in
        // One snapshot of running and queued, so an item mid-transition is never missing from both.
        let (session, tasksSnapshot, queueSnapshot) = self.stateQueue.sync {
          (self.session, self.downloadTasks, self.downloadQueue)
        }

        let queuedDownloads = queueSnapshot.map { queued -> [String: Any] in
          var entry: [String: Any] = [
            "taskId": -1,
            "url": queued.url,
            "state": "queued"
          ]
          if let itemId = queued.metadata?.itemId {
            entry["itemId"] = itemId
          }
          if let destinationPath = queued.destinationPath {
            entry["destinationPath"] = destinationPath
          }
          return entry
        }

        guard let session else {
          continuation.resume(returning: queuedDownloads)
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
          continuation.resume(returning: activeDownloads + queuedDownloads)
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

    self.sessionDelegate = DownloadSessionDelegate(module: self)
    self.session = URLSession(
      configuration: config,
      delegate: self.sessionDelegate,
      delegateQueue: nil
    )

    backgroundDownloaderLog.notice("Background URLSession initialized")
  }

  /// The URLSession task and its bookkeeping, shared by `startDownload` and the queue processor.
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
      "Started download task \(taskId), \(self.downloadQueue.count) queued behind it"
    )

    startLiveActivity(taskId: taskId, metadata: metadata)
    startContinuedProcessingLocked(metadata: metadata)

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
    // Synchronous too: a background failure must start the next download before the system suspends us.
    stateQueue.sync {
      self.handleErrorLocked(taskId: taskId, error: error)
    }
  }

  private func handleProgressLocked(taskId: Int, bytesWritten: Int64, totalBytes: Int64) {
    let progress = totalBytes > 0
      ? Double(bytesWritten) / Double(totalBytes)
      : 0.0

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
      // Usually a cancel that removed the info first; no cancellation error follows, so advance the queue here.
      lastProgressTime.removeValue(forKey: taskId)
      processNextInQueueSafelyLocked()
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

      processNextInQueueSafelyLocked()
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

      processNextInQueueSafelyLocked()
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

    processNextInQueueSafelyLocked()
  }

  private func processNextInQueueLocked() throws -> Int {
    guard !downloadQueue.isEmpty else {
      return -1
    }

    // One download at a time
    guard downloadTasks.isEmpty else {
      return -1
    }

    let next = downloadQueue.removeFirst()
    queueDidChangeLocked()

    guard URL(string: next.url) != nil else {
      backgroundDownloaderLog.error("Invalid URL in queue; skipping to next")
      return try processNextInQueueLocked()
    }

    return try beginDownloadLocked(
      urlString: next.url,
      destinationPath: next.destinationPath,
      metadata: next.metadata,
      headers: next.headers
    )
  }

  private func processNextInQueueSafelyLocked() {
    do {
      _ = try processNextInQueueLocked()
    } catch {
      backgroundDownloaderLog.error(
        "Failed to start next queued download: \(error.localizedDescription, privacy: .public)"
      )
    }
    // Reached after every completion/error/cancel; ends the keeper when the session drained.
    finishContinuedProcessingIfIdleLocked()
  }

  static func setBackgroundCompletionHandler(_ handler: @escaping () -> Void) {
    BackgroundDownloaderModule.backgroundCompletionHandler = handler
  }

  // Wrapped so the module needs no availability checks; compiled away on tvOS. The controller never blocks.

  /// Persists the queue and pushes its count to the controller, so delegate callbacks never read the queue.
  private func queueDidChangeLocked() {
    taskStore.saveQueue(downloadQueue)
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.setQueuedCount(downloadQueue.count)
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
      let effectiveTotal =
        totalBytes > 0
        ? totalBytes
        : downloadTasks[taskId]?.metadata?.estimatedTotalBytes ?? 0
      DownloadContinuedProcessingKeeper.shared.updateProgress(
        completedBytes: bytesWritten,
        totalBytes: effectiveTotal
      )
    #endif
  }

  private func finishContinuedProcessingIfIdleLocked() {
    #if os(iOS) && compiler(>=6.2)
      guard #available(iOS 26.0, *) else { return }
      guard downloadTasks.isEmpty, downloadQueue.isEmpty else { return }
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
