// compiler(>=6.2) is Xcode 26; older toolchains compile this out. Not swift(>=…), which checks the
// language mode: CocoaPods builds in Swift 5 mode and that silently dropped the feature.
#if os(iOS) && compiler(>=6.2)
  import BackgroundTasks
  import Foundation

  /// Keeps the process running while user-started downloads run (iOS 26 continued processing): not
  /// suspended, the delegate keeps delivering and the Live Activity shows measured percent. The widget's
  /// projection covers the rest (pre-26, a refused submit, an expired task).
  /// One task spans the queue: submitted from the foreground (required), completed when the queue drains.
  @available(iOS 26.0, *)
  final class DownloadContinuedProcessingKeeper {
    static let shared = DownloadContinuedProcessingKeeper()

    /// Must be declared in BGTaskSchedulerPermittedIdentifiers (see withDownloadLiveActivity.ts).
    private static let taskIdentifier = AdaFinIdentifiers.continuedProcessingTask

    private let queue = DispatchQueue(
      label: "com.kvaus.adafin.downloadkeeper"
    )
    private var task: BGContinuedProcessingTask?
    private var isRegistered = false
    /// Submitted but the launch handler has not run yet — guards double submission.
    private var isPending = false

    /// Submits the keeper if none is live; queue advances reuse it and retitle it. Outside the foreground the
    /// system refuses, which is fine: the module's activity falls back to projected progress.
    func ensureRunning(title: String, subtitle: String) {
      queue.async {
        if let task = self.task {
          task.updateTitle(title, subtitle: subtitle)
          return
        }
        guard !self.isPending else { return }
        self.registerIfNeededLocked()

        let request = BGContinuedProcessingTaskRequest(
          identifier: Self.taskIdentifier,
          title: title,
          subtitle: subtitle
        )
        do {
          try BGTaskScheduler.shared.submit(request)
          self.isPending = true
          backgroundDownloaderLog.notice("Continued processing task submitted")
        } catch {
          backgroundDownloaderLog.error(
            "Continued processing submit failed: \(error.localizedDescription, privacy: .public)"
          )
        }
      }
    }

    /// Real transfer progress for the system UI, which may end a task whose progress stalls.
    func updateProgress(completedBytes: Int64, totalBytes: Int64) {
      queue.async {
        guard let task = self.task, totalBytes > 0 else { return }
        task.progress.totalUnitCount = totalBytes
        task.progress.completedUnitCount = min(completedBytes, totalBytes)
      }
    }

    /// Ends the task once the whole queue session is done (or cancelled).
    func finish() {
      queue.async {
        self.isPending = false
        guard let task = self.task else { return }
        task.progress.completedUnitCount = task.progress.totalUnitCount
        task.setTaskCompleted(success: true)
        self.task = nil
        backgroundDownloaderLog.notice("Continued processing task completed")
      }
    }

    private func registerIfNeededLocked() {
      guard !isRegistered else { return }
      isRegistered = true

      BGTaskScheduler.shared.register(
        forTaskWithIdentifier: Self.taskIdentifier,
        using: queue
      ) { task in
        guard let continued = task as? BGContinuedProcessingTask else {
          task.setTaskCompleted(success: false)
          return
        }

        // Held open while the queue drains: progress comes through updateProgress, the end through finish().
        // The launch handler runs on `queue`, which confines the state.
        continued.progress.totalUnitCount = 100
        continued.progress.completedUnitCount = 0

        // The system stop control may surface as cancellation, expiration or both; logged, as only a user stop
        // could safely cancel the download (an expiration must not).
        continued.progress.cancellationHandler = { [weak self] in
          guard let self else { return }
          self.queue.async {
            backgroundDownloaderLog.notice("Continued processing progress CANCELLED (user tapped stop?)")
          }
        }
        continued.expirationHandler = { [weak self] in
          guard let self else { return }
          self.queue.async {
            let userCancelled = self.task?.progress.isCancelled ?? false
            backgroundDownloaderLog.notice(
              "Continued processing task expired (progress.isCancelled: \(userCancelled))"
            )
            self.task?.setTaskCompleted(success: false)
            self.task = nil
          }
        }

        self.task = continued
        self.isPending = false
        backgroundDownloaderLog.notice(
          "Continued processing task running; downloads keep reporting while backgrounded"
        )
      }
    }
  }
#endif
