import ExpoModulesCore
import Foundation
import UIKit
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
  @Field var transcoded: Bool = false

  func toMetadata() -> DownloadActivityMetadata {
    DownloadActivityMetadata(
      itemId: itemId,
      title: title,
      subtitle: subtitle,
      posterFileName: posterFileName,
      estimatedTotalBytes: Int64(max(estimatedTotalBytes, 0)),
      labels: labels,
      transcoded: transcoded
    )
  }
}

/// How a session task ended, for the Live Activity's final state.
private enum TaskOutcome {
  case completed
  case failed
  case cancelled
}

public class BackgroundDownloaderModule: Module {
  static var backgroundCompletionHandler: (() -> Void)?

  /// Server transcodes running at once. Each is an ffmpeg process on the server, which may be small and
  /// shared; an original file costs it next to nothing, so those are never held back.
  private static let maxConcurrentTranscodes = 2

  /// Confines all mutable download state below: Expo function bodies, the URLSession delegate queue and
  /// `getAllTasks` completions all enter the module. `...Locked` methods run on this queue only.
  private let stateQueue = DispatchQueue(
    label: "com.kvaus.adafin.backgrounddownloader.state"
  )
  private var session: URLSession?
  private var sessionDelegate: DownloadSessionDelegate?
  /// Every download the session holds. A task begun while the app is in the background is discretionary
  /// and rate-limited (on cellular it can wait until the app is next opened), so each original-file
  /// download becomes a task the moment JS queues it, from the foreground, and they run side by side.
  private var downloadTasks: [Int: DownloadTaskInfo] = [:]
  /// Transcodes waiting for a slot (`maxConcurrentTranscodes`). The next one begins when a running
  /// transcode ends, which is often in the background: iOS may then defer it until the app is opened.
  /// That is the price of not running every transcode on the server at once.
  private var pendingTranscodes: [QueuedDownloadInfo] = []
  private var lastProgressTime: [Int: Date] = [:]
  /// Downloads with metadata that have received bytes.
  private var sendingTasks: Set<Int> = []
  /// Restored entries the session did not list at launch: a completion or cancellation is still to be
  /// delivered, or nothing ever will be (a leaked entry). They hold no transcode slot and stay out of the
  /// Live Activity; JS waits for them to settle (`getActiveDownloads` reports them as `settling`).
  private var settlingTasks: Set<Int> = []
  /// Mirrors the app's state from UIKit's notifications: a task begun in the background is discretionary.
  /// Starts true: until the launch has read UIKit's state, a task is taken as begun in the background. That
  /// costs nothing, as only tasks that have received no bytes are ever created again.
  private var appInBackground = true
  private var lifecycleObservers: [NSObjectProtocol] = []
  /// Bytes per download with metadata since the batch began, for the Live Activity and the pill. A finished
  /// one stays at its full size until the batch drains, so the totals only move forward.
  private var batchProgress: [Int: (written: Int64, total: Int64)] = [:]
  private var batchCompleted = 0
  private var batchFailed = 0
  /// Mirrors JS `showDownloadLiveActivity`; gates the activity and the continued-processing keeper's UI.
  private var downloadActivityUIEnabled = true
  /// The "Download on cellular" rule, set per request so it binds every task begun from here on; kept in
  /// UserDefaults as a pending transcode may begin before JS runs. Unset, cellular is allowed.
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

  private func persistPendingLocked() {
    taskStore.savePending(pendingTranscodes)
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
        // One that needed headers is left to JS, which queues it again with them.
        self.pendingTranscodes = self.taskStore.loadPending().filter { !$0.hadHeaders }
        self.persistPendingLocked()
        self.taskStore.clearLegacyQueue()
        backgroundDownloaderLog.notice(
          "Module created: restored \(self.downloadTasks.count) task(s), \(self.pendingTranscodes.count) waiting transcode(s)"
        )
        self.initializeSessionLocked()
        self.reconcileLiveActivitiesLocked()
      }
      self.observeAppStateChanges()
      // Restored entries the session no longer lists are settling: their events come, or they leaked. Then the
      // waiting transcodes start, with the app's state known (UIKit is read on the main thread).
      // Only restored entries: a download JS begins meanwhile is not settling.
      let (session, restored) = self.stateQueue.sync { (self.session, Set(self.downloadTasks.keys)) }
      session?.getAllTasks { tasks in
        let live = Set(tasks.filter { $0.state == .running || $0.state == .suspended }
          .map(\.taskIdentifier))
        DispatchQueue.main.async {
          let background = UIApplication.shared.applicationState == .background
          self.stateQueue.async {
            self.appInBackground = background
            self.settlingTasks = restored.subtracting(live)
              .filter { self.downloadTasks[$0] != nil }
            self.startPendingTranscodesLocked()
            self.publishBatchLocked(force: true)
          }
          // A cold launch posts no willEnterForeground: a task the last process began in the background
          // (and that survived its termination) is created again here.
          if !background {
            self.recreateBackgroundBegunTasks()
          }
        }
      }
    }

    OnDestroy {
      for observer in self.lifecycleObservers {
        NotificationCenter.default.removeObserver(observer)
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

    /// Whether downloads begun from now on may use cellular, expensive or constrained networks. A running
    /// task keeps its rule: JS restarts those whose `allowsCellular` no longer matches.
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

    /// The task id, or `-1` for a transcode left waiting for a slot (`onDownloadStarted` follows).
    AsyncFunction("enqueueDownload") {
      (urlString: String, destinationPath: String?, metadata: DownloadMetadataRecord?,
        headers: [String: String]?) -> Int in
      try self.stateQueue.sync { () throws -> Int in
        let metadata = metadata?.toMetadata()
        self.forgetSettlingLocked(url: urlString)
        // Already here (JS queued it again while waiting for entries to settle): the same download.
        if let existing = self.downloadTasks.first(where: { $0.value.url == urlString }) {
          return existing.key
        }
        if self.pendingTranscodes.contains(where: { $0.url == urlString }) {
          return -1
        }
        if metadata?.transcoded == true,
          self.runningTranscodeCountLocked() >= Self.maxConcurrentTranscodes
        {
          guard URL(string: urlString) != nil else { throw DownloadError.invalidURL }
          self.pendingTranscodes.append(
            QueuedDownloadInfo(
              url: urlString,
              destinationPath: destinationPath,
              metadata: metadata,
              headers: headers,
              hadHeaders: !(headers?.isEmpty ?? true)
            )
          )
          self.persistPendingLocked()
          self.publishBatchLocked(force: true)
          return -1
        }
        // Begun now, while JS (and so the app) is in the foreground: see `downloadTasks`.
        return try self.beginDownloadLocked(
          urlString: urlString,
          destinationPath: destinationPath,
          metadata: metadata,
          headers: headers
        )
      }
    }

    Function("cancelDownload") { (taskId: Int) in
      self.cancelTasks { id, _ in id == taskId }
    }

    /// Cancels the download of this URL wherever it is: waiting for a transcode slot, or a session task
    /// (JS may cancel by URL before it has heard the task id).
    Function("cancelQueuedDownload") { (url: String) in
      self.stateQueue.sync {
        let before = self.pendingTranscodes.count
        self.pendingTranscodes.removeAll { $0.url == url }
        if self.pendingTranscodes.count != before {
          self.persistPendingLocked()
          self.publishBatchLocked(force: true)
        }
      }
      self.cancelTasks { _, info in info?.url == url }
    }

    Function("cancelAllDownloads") {
      self.cancelAllLiveActivities()
      let session = self.stateQueue.sync { () -> URLSession? in
        self.pendingTranscodes.removeAll()
        self.persistPendingLocked()
        return self.session
      }
      // Forgotten, then cancelled, in one step on the state queue: a cancellation of a task still known
      // is the system's (`handleErrorLocked`), which JS answers by queueing the download again.
      session?.getAllTasks { tasks in
        self.stateQueue.sync {
          self.downloadTasks.removeAll()
          self.persistTasksLocked()
          self.sendingTasks.removeAll()
          self.settlingTasks.removeAll()
          self.lastProgressTime.removeAll()
          self.batchProgress.removeAll()
          self.batchCompleted = 0
          self.batchFailed = 0
          self.publishBatchLocked(force: true)
        }
        for task in tasks {
          task.cancel()
        }
      }
    }

    AsyncFunction("getActiveDownloads") { () -> [[String: Any]] in
      return try await withCheckedThrowingContinuation { continuation in
        let (session, tasksSnapshot, pending) = self.stateQueue.sync {
          (self.session, self.downloadTasks, self.pendingTranscodes)
        }
        // Known here but not running in the session: its completion or cancellation is still to be
        // delivered (or never will be). JS waits a while for these before queueing them again.
        let unsettled = { (live: Set<Int>) in
          tasksSnapshot.compactMap { id, info -> [String: Any]? in
            guard !live.contains(id), let itemId = info.metadata?.itemId else { return nil }
            return ["taskId": id, "url": info.url, "itemId": itemId, "state": "settling"]
          }
        }

        let waiting = pending.map { queued -> [String: Any] in
          var entry: [String: Any] = ["taskId": -1, "url": queued.url, "state": "queued"]
          if let itemId = queued.metadata?.itemId {
            entry["itemId"] = itemId
          }
          if let destinationPath = queued.destinationPath {
            entry["destinationPath"] = destinationPath
          }
          return entry
        }

        guard let session else {
          continuation.resume(returning: unsettled([]) + waiting)
          return
        }

        session.getAllTasks { tasks in
          let running = tasks.compactMap { task -> [String: Any]? in
            // A task the system cancelled (a force quit) can still be listed until its error is delivered:
            // it is not running, and JS should queue its download again.
            guard task is URLSessionDownloadTask,
                  task.state == .running || task.state == .suspended,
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
            if let allowsCellular = info.allowsCellular {
              entry["allowsCellular"] = allowsCellular
            }
            return entry
          }
          let live = Set(
            tasks.filter { $0.state == .running || $0.state == .suspended }.map(\.taskIdentifier))
          // Settling first: JS keys by item, and a running task for the same item wins.
          continuation.resume(returning: unsettled(live) + running + waiting)
        }
      }
    }
  }

  /// Cancels the session tasks `matches` picks. Each is forgotten at once, before the session lists its
  /// tasks: its cancellation then reads as ours and is not reported (see `handleErrorLocked`), and a download
  /// JS queues again straight after (a park and resume) is not taken for it by `enqueueDownload`.
  private func cancelTasks(_ matches: @escaping (Int, DownloadTaskInfo?) -> Bool) {
    let (session, forgotten) = stateQueue.sync { () -> (URLSession?, Set<Int>) in
      let ids = Set(downloadTasks.filter { matches($0.key, $0.value) }.keys)
      for id in ids {
        guard let info = downloadTasks.removeValue(forKey: id) else { continue }
        // A settling entry has no task and holds no slot; JS cancels one it has no record for.
        if settlingTasks.remove(id) == nil {
          taskDidEndLocked(taskId: id, outcome: .cancelled, tracked: info.metadata != nil)
        }
      }
      if !ids.isEmpty {
        persistTasksLocked()
      }
      return (self.session, ids)
    }
    session?.getAllTasks { tasks in
      // Untracked tasks are matched without info: a newer task of the same URL is not one of them.
      for task in tasks
      where forgotten.contains(task.taskIdentifier) || matches(task.taskIdentifier, nil) {
        task.cancel()
      }
    }
  }

  private func observeAppStateChanges() {
    let center = NotificationCenter.default
    lifecycleObservers = [
      center.addObserver(
        forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil
      ) { [weak self] _ in
        guard let self else { return }
        self.stateQueue.async { self.appInBackground = true }
      },
      center.addObserver(
        forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil
      ) { [weak self] _ in
        guard let self else { return }
        self.stateQueue.async { self.appInBackground = false }
        self.recreateBackgroundBegunTasks()
      },
    ]
  }

  /// In the foreground again: a task begun in the background that has received nothing may be held for
  /// hours (discretionary), so it is created again now, when iOS runs it at once. One whose headers a
  /// relaunch lost goes back to JS, which has them.
  private func recreateBackgroundBegunTasks() {
    // Never waits on the state queue: this runs on the main thread.
    stateQueue.async {
      self.session?.getAllTasks { tasks in
        let idle = tasks.filter {
          $0.countOfBytesReceived == 0 && ($0.state == .running || $0.state == .suspended)
        }
        self.stateQueue.async {
          self.recreateLocked(idle)
        }
      }
    }
  }

  private func recreateLocked(_ idle: [URLSessionTask]) {
    let held = idle.compactMap { task -> (task: URLSessionTask, info: DownloadTaskInfo)? in
      guard let info = downloadTasks[task.taskIdentifier], info.beganInBackground == true else {
        return nil
      }
      return (task, info)
    }
    .sorted { $0.info.createdAt < $1.info.createdAt }
    guard !held.isEmpty else { return }
    backgroundDownloaderLog.notice("Creating \(held.count) task(s) begun in the background again")
    // Forgotten before they are cancelled, so the cancellations report nothing.
    for (task, _) in held {
      let id = task.taskIdentifier
      downloadTasks.removeValue(forKey: id)
      lastProgressTime.removeValue(forKey: id)
      batchProgress.removeValue(forKey: id)
    }
    persistTasksLocked()
    for (task, _) in held {
      task.cancel()
    }
    for (task, info) in held {
      if info.hadHeaders == true, info.headers == nil {
        sendInterruptedLocked(taskId: task.taskIdentifier, itemId: info.metadata?.itemId)
        continue
      }
      do {
        _ = try beginDownloadLocked(
          urlString: info.url,
          destinationPath: info.destinationPath,
          metadata: info.metadata,
          headers: info.headers
        )
      } catch {
        sendInterruptedLocked(taskId: task.taskIdentifier, itemId: info.metadata?.itemId)
      }
    }
    // A transcode handed to JS or not begun again has freed its slot.
    startPendingTranscodesLocked()
    publishBatchLocked(force: true)
  }

  /// Tells JS a download stopped without failing (the system cancelled it, or it must be created again
  /// with headers native no longer has): JS queues it again.
  private func sendInterruptedLocked(taskId: Int, itemId: String?, reason: String = "recreate") {
    guard let itemId else { return }
    sendEvent("onDownloadError", [
      "taskId": taskId,
      "itemId": itemId,
      "error": "interrupted",
      "interrupted": true,
      "reason": reason
    ])
  }

  private func initializeSessionLocked() {
    let config = URLSessionConfiguration.background(
      withIdentifier: AdaFinIdentifiers.urlSession
    )
    config.allowsCellularAccess = true
    config.sessionSendsLaunchEvents = true
    config.isDiscretionary = false
    // Stated, though it is the default: in a background session the request timeout below does not fail
    // a task, the system retries it later; only this bound does. So a task that waits to start (for a
    // connection, for the network, for a deferred launch) fails no sooner than a week.
    config.timeoutIntervalForResource = 7 * 24 * 60 * 60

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
    // Idle time between bytes before the system retries the request (see `timeoutIntervalForResource`);
    // generous, as a transcode can take a while to send its first bytes.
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
      allowsCellular: allowsCellularAccess,
      beganInBackground: appInBackground,
      hadHeaders: !(headers?.isEmpty ?? true),
      headers: headers
    )
    persistTasksLocked()

    task.resume()

    backgroundDownloaderLog.notice(
      "Started download task \(taskId), \(self.downloadTasks.count - 1) other(s) in the session"
    )

    publishBatchLocked(force: true)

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

  /// JS queues a download again once it gave up waiting for its old entry to settle: that entry is
  /// forgotten, so it no longer holds a slot or reports as settling.
  private func forgetSettlingLocked(url: String) {
    let stale = settlingTasks.filter { downloadTasks[$0]?.url == url }
    guard !stale.isEmpty else { return }
    for id in stale {
      downloadTasks.removeValue(forKey: id)
      settlingTasks.remove(id)
    }
    persistTasksLocked()
  }

  /// Settling entries don't count: a leaked one would otherwise hold a slot until its entry expires.
  private func runningTranscodeCountLocked() -> Int {
    downloadTasks.filter { !settlingTasks.contains($0.key) && $0.value.metadata?.transcoded == true }
      .count
  }

  /// Fills the free transcode slots, oldest first. From the background the new task is discretionary;
  /// `recreateBackgroundBegunTasks` creates it again in the foreground if it has not started.
  private func startPendingTranscodesLocked() {
    var started = false
    while !pendingTranscodes.isEmpty,
      runningTranscodeCountLocked() < Self.maxConcurrentTranscodes
    {
      let next = pendingTranscodes.removeFirst()
      started = true
      do {
        _ = try beginDownloadLocked(
          urlString: next.url,
          destinationPath: next.destinationPath,
          metadata: next.metadata,
          headers: next.headers
        )
      } catch {
        backgroundDownloaderLog.error(
          "Could not begin a waiting transcode: \(error.localizedDescription, privacy: .public)"
        )
        var payload: [String: Any] = ["taskId": -1, "error": error.localizedDescription]
        if let itemId = next.metadata?.itemId {
          payload["itemId"] = itemId
        }
        sendEvent("onDownloadError", payload)
      }
    }
    if started {
      persistPendingLocked()
    }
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

    if let metadata = downloadTasks[taskId]?.metadata {
      batchProgress[taskId] = (
        bytesWritten, totalBytes > 0 ? totalBytes : metadata.estimatedTotalBytes
      )
      // A download's first bytes change the counts the activity shows.
      let firstBytes = sendingTasks.insert(taskId).inserted
      publishBatchLocked(force: firstBytes)
    }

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
      self.sendEvent("onDownloadError", [
        "taskId": taskId,
        "error": "Download task info not found"
      ])
      // Usually a cancel that removed the info first; no cancellation error follows, so settle here.
      taskDidEndLocked(taskId: taskId, outcome: .cancelled, tracked: false)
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
      persistTasksLocked()

      taskDidEndLocked(taskId: taskId, outcome: .completed, tracked: taskInfo.metadata != nil)
    } catch {
      backgroundDownloaderLog.error(
        "Task \(taskId) file operation failed: \(error.localizedDescription, privacy: .public)"
      )

      var payload: [String: Any] = [
        "taskId": taskId,
        "error": "File operation failed: \(error.localizedDescription)"
      ]
      if let itemId = taskInfo.metadata?.itemId {
        payload["itemId"] = itemId
      }
      sendEvent("onDownloadError", payload)

      downloadTasks.removeValue(forKey: taskId)
      persistTasksLocked()

      taskDidEndLocked(taskId: taskId, outcome: .failed, tracked: taskInfo.metadata != nil)
    }
  }

  private func handleErrorLocked(taskId: Int, error: Error) {
    let nsError = error as NSError
    let isCancelled = nsError.code == NSURLErrorCancelled
    let itemId = downloadTasks[taskId]?.metadata?.itemId

    if isCancelled {
      // A force quit cancels every task; this arrives at the next launch, often before JS listens. Then JS
      // finds the record settled without a task or a file and queues it again (`useDownloadReconciliation`).
      let reasonCode = nsError.userInfo[NSURLErrorBackgroundTaskCancelledReasonKey] as? Int
      let reason: String
      switch reasonCode ?? -1 {
      case NSURLErrorCancelledReasonUserForceQuitApplication: reason = "forceQuit"
      case NSURLErrorCancelledReasonBackgroundUpdatesDisabled: reason = "backgroundUpdatesDisabled"
      case NSURLErrorCancelledReasonInsufficientSystemResources: reason = "insufficientResources"
      default: reason = "other"
      }
      backgroundDownloaderLog.notice("Task \(taskId) cancelled (\(reason, privacy: .public))")
      // Still known, so not our cancel (`cancelTasks` forgets first): the system's. Background App Refresh
      // turned off would cancel a new task too, so that one is a failure the user sees; otherwise (a force
      // quit, low resources) JS queues the download again, a few times at most.
      if downloadTasks[taskId] != nil {
        if reasonCode == NSURLErrorCancelledReasonBackgroundUpdatesDisabled {
          var payload: [String: Any] = [
            "taskId": taskId,
            "error": "Background App Refresh is off",
            "reason": reason
          ]
          if let itemId {
            payload["itemId"] = itemId
          }
          sendEvent("onDownloadError", payload)
        } else {
          sendInterruptedLocked(taskId: taskId, itemId: itemId, reason: reason)
        }
      }
    } else {
      var payload: [String: Any] = [
        "taskId": taskId,
        "error": error.localizedDescription
      ]
      if let itemId {
        payload["itemId"] = itemId
      }
      sendEvent("onDownloadError", payload)
    }

    let info = downloadTasks.removeValue(forKey: taskId)
    persistTasksLocked()

    // A task cancelled from here was settled when it was cancelled.
    if info != nil || !isCancelled {
      taskDidEndLocked(
        taskId: taskId,
        outcome: isCancelled ? .cancelled : .failed,
        tracked: info?.metadata != nil
      )
    }
  }

  /// After every completion, failure or cancel: a transcode slot may be free, and the activity and the
  /// pill recount, ending once the batch has drained.
  private func taskDidEndLocked(taskId: Int, outcome: TaskOutcome, tracked: Bool) {
    lastProgressTime.removeValue(forKey: taskId)
    sendingTasks.remove(taskId)
    settlingTasks.remove(taskId)
    if outcome == .completed, let entry = batchProgress[taskId] {
      let size = max(entry.total, entry.written)
      batchProgress[taskId] = (size, size)
    } else {
      batchProgress.removeValue(forKey: taskId)
    }
    if tracked {
      switch outcome {
      case .completed: batchCompleted += 1
      case .failed: batchFailed += 1
      case .cancelled: break
      }
    }
    startPendingTranscodesLocked()
    publishBatchLocked(force: true)
  }

  /// The downloads the activity and the pill cover: those with metadata (music downloads have none), in the
  /// session or waiting for a transcode slot. Nil once there are none.
  private func batchSnapshotLocked() -> DownloadBatchSnapshot? {
    let tracked = downloadTasks.compactMap { id, info in
      settlingTasks.contains(id)
        ? nil : info.metadata.map { (id: id, metadata: $0, createdAt: info.createdAt) }
    }
    let waitingMetadata = pendingTranscodes.compactMap(\.metadata)
    guard !tracked.isEmpty || !waitingMetadata.isEmpty else { return nil }

    var done: Int64 = 0
    var total: Int64 = 0
    for entry in batchProgress.values {
      done += entry.written
      total += max(entry.total, entry.written)
    }
    for task in tracked where batchProgress[task.id] == nil {
      total += task.metadata.estimatedTotalBytes
    }
    for metadata in waitingMetadata {
      total += metadata.estimatedTotalBytes
    }

    let sending = tracked.filter { sendingTasks.contains($0.id) }
    let downloading = sending.count
    let queued = tracked.count - downloading + waitingMetadata.count
    // Shown: the oldest sending download, else the oldest in the session, else the first waiting.
    let shown =
      (sending.isEmpty ? tracked : sending).min(by: { $0.createdAt < $1.createdAt })?.metadata
      ?? waitingMetadata[0]
    return DownloadBatchSnapshot(
      metadata: shown,
      title: shown.title,
      subtitle: batchSubtitle(shown: shown, downloading: downloading, queued: queued),
      bytesDone: done,
      bytesTotal: total,
      downloading: downloading,
      queued: queued
    )
  }

  /// One download: its own subtitle. Several: the counts, as "3 downloading · 2 queued".
  private func batchSubtitle(
    shown: DownloadActivityMetadata,
    downloading: Int,
    queued: Int
  ) -> String {
    guard downloading + queued > 1 else { return shown.subtitle }
    // JS resolves these with a `{count}` placeholder (the plural form for several).
    func counted(_ key: String, _ count: Int, _ fallback: String) -> String {
      (shown.labels[key] ?? fallback).replacingOccurrences(of: "{count}", with: String(count))
    }
    var parts: [String] = []
    if downloading > 0 {
      parts.append(counted("downloading_count", downloading, "{count} downloading"))
    }
    if queued > 0 {
      parts.append(counted("queued_count", queued, "{count} queued"))
    }
    return parts.joined(separator: " · ")
  }

  /// Pushes the batch to the Live Activity and the continued-processing pill, or ends both once it has
  /// drained. `force` for a change in what they show; progress alone is rate-limited downstream.
  private func publishBatchLocked(force: Bool) {
    guard let snapshot = batchSnapshotLocked() else {
      let finalState: DownloadActivityState? =
        batchCompleted > 0 ? .completed : batchFailed > 0 ? .failed : nil
      batchProgress.removeAll()
      batchCompleted = 0
      batchFailed = 0
      finishBatchLiveActivity(state: finalState)
      #if os(iOS) && compiler(>=6.2)
        if #available(iOS 26.0, *) {
          DownloadContinuedProcessingKeeper.shared.finish()
        }
      #endif
      return
    }
    showBatchLiveActivity(snapshot, force: force)
    #if os(iOS) && compiler(>=6.2)
      guard #available(iOS 26.0, *), downloadActivityUIEnabled else { return }
      if force {
        // Titled as a status, not the card's title: the pill reads as the task control, the card as the content.
        DownloadContinuedProcessingKeeper.shared.ensureRunning(
          title: snapshot.metadata.labels["downloading"] ?? "Downloading",
          subtitle: snapshot.downloading + snapshot.queued > 1 ? snapshot.subtitle : snapshot.title
        )
      }
      DownloadContinuedProcessingKeeper.shared.updateProgress(
        completedBytes: snapshot.bytesDone,
        totalBytes: snapshot.bytesTotal
      )
    #endif
  }

  static func setBackgroundCompletionHandler(_ handler: @escaping () -> Void) {
    BackgroundDownloaderModule.backgroundCompletionHandler = handler
  }

  // Wrapped so the module needs no availability checks; compiled away on tvOS. The controller never blocks.

  private func showBatchLiveActivity(_ snapshot: DownloadBatchSnapshot, force: Bool) {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.show(snapshot, force: force)
    #endif
  }

  /// `nil`: every download was cancelled, so the activity goes at once.
  private func finishBatchLiveActivity(state: DownloadActivityState?) {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.finish(state: state)
    #endif
  }

  private func cancelAllLiveActivities() {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.cancelAll()
    #endif
  }

  /// Keeps an activity a previous process left for restored downloads and ends the rest.
  private func reconcileLiveActivitiesLocked() {
    #if os(iOS)
      guard #available(iOS 16.2, *) else { return }
      DownloadLiveActivityController.shared.reconcile(
        hasDownloads: downloadTasks.values.contains { $0.metadata != nil }
          || pendingTranscodes.contains { $0.metadata != nil }
      )
    #endif
  }
}
