#if os(iOS)
  import ActivityKit
  import Foundation
  import os

  private let liveActivityLog = Logger(
    subsystem: "com.kvaus.adafin",
    category: "LiveActivity"
  )

  /// Owns the download Live Activity from the URLSession delegate: the RN runtime is usually gone when iOS
  /// wakes the app. One activity is rebound across the queue with `activity.update`, as `Activity.request`
  /// is foreground-only. Nothing runs while suspended, so every update carries a `staleDate`.
  @available(iOS 16.2, *)
  final class DownloadLiveActivityController {
    static let shared = DownloadLiveActivityController()

    /// ActivityKit budgets updates; the URLSession delegate fires far more often than this.
    private static let minUpdateInterval: TimeInterval = 1.0
    /// Sample window for the speed average: per-callback deltas are too jittery to divide by.
    private static let minSpeedSampleInterval: TimeInterval = 1.0
    /// Low alpha favours history: throughput is spiky and a responsive average never sits still.
    private static let speedSmoothingAlpha = 0.15
    /// How long a pushed update stays "current" when there is no completion projection yet.
    private static let staleInterval: TimeInterval = 5 * 60
    /// Haircut on the smoothed speed for the projected bar, which runs on while suspended: under-promise.
    private static let projectionSpeedFactor = 0.85
    /// Grace past the projected completion before stale, for the completion wake to flip the state.
    private static let projectionStaleGrace: TimeInterval = 60

    private struct Tracker {
      var activityId: String
      var taskId: Int
      var metadata: DownloadActivityMetadata
      var lastPushedAt: Date
      var lastSampleAt: Date
      var lastBytes: Int64
      var emaSpeed: Double
    }

    private let queue = DispatchQueue(
      label: "com.kvaus.adafin.downloadliveactivity"
    )
    private var tracker: Tracker?
    private var isEnabled = true
    /// Downloads behind the one shown, pushed by the module on every change, so progress callbacks never read
    /// its collections. While there are any, a finished download's activity is kept for the next to rebind.
    private var queuedCount = 0

    private var activitiesAvailable: Bool {
      ActivityAuthorizationInfo().areActivitiesEnabled
    }

    // MARK: - Configuration

    func setEnabled(_ enabled: Bool) {
      queue.async {
        guard self.isEnabled != enabled else { return }
        self.isEnabled = enabled
        if !enabled {
          self.endAllLocked(dismissImmediately: true)
        }
      }
    }

    func setQueuedCount(_ count: Int) {
      queue.async {
        self.queuedCount = count
      }
    }

    // MARK: - Lifecycle

    func start(taskId: Int, metadata: DownloadActivityMetadata) {
      queue.async {
        guard self.isEnabled else { return }
        guard self.tracker?.taskId != taskId else { return }

        let now = Date()
        let state = self.contentState(
          for: metadata,
          progress: 0,
          bytesDownloaded: 0,
          totalBytes: 0,
          speed: 0,
          state: .downloading
        )

        // Rebind a live activity, ours or an orphan of our type: the only path that works from the background.
        let candidateId = self.tracker?.activityId
          ?? Activity<DownloadActivityAttributes>.activities.first?.id
        if let activityId = candidateId,
          Activity<DownloadActivityAttributes>.activities.contains(where: { $0.id == activityId })
        {
          self.tracker = Tracker(
            activityId: activityId,
            taskId: taskId,
            metadata: metadata,
            lastPushedAt: now,
            lastSampleAt: now,
            lastBytes: 0,
            emaSpeed: 0
          )
          self.push(
            activityId: activityId,
            state: state,
            staleDate: now.addingTimeInterval(Self.staleInterval)
          )
          liveActivityLog.notice("Rebound existing activity to task \(taskId)")
          return
        }

        guard self.activitiesAvailable else {
          liveActivityLog.notice("Activities unavailable; not starting one for task \(taskId)")
          return
        }

        do {
          let activity = try Activity.request(
            attributes: DownloadActivityAttributes(labels: metadata.labels),
            content: ActivityContent(
              state: state,
              staleDate: now.addingTimeInterval(Self.staleInterval)
            ),
            pushType: nil
          )
          self.tracker = Tracker(
            activityId: activity.id,
            taskId: taskId,
            metadata: metadata,
            lastPushedAt: now,
            lastSampleAt: now,
            lastBytes: 0,
            emaSpeed: 0
          )
          liveActivityLog.notice("Requested new activity for task \(taskId)")
        } catch {
          // Usually ActivityKit refusing a background request with no activity to rebind.
          self.tracker = nil
          liveActivityLog.error(
            "Failed to start activity for task \(taskId): \(error.localizedDescription, privacy: .public)"
          )
        }
      }
    }

    func update(taskId: Int, bytesWritten: Int64, totalBytes: Int64) {
      queue.async {
        guard self.isEnabled, var tracker = self.tracker, tracker.taskId == taskId else { return }

        let now = Date()
        let sampleInterval = now.timeIntervalSince(tracker.lastSampleAt)

        // Computed here, not by the JS speed calculator, which runs only while the JS runtime is alive.
        if sampleInterval >= Self.minSpeedSampleInterval, bytesWritten >= tracker.lastBytes {
          let instantaneous = Double(bytesWritten - tracker.lastBytes) / sampleInterval
          tracker.emaSpeed =
            tracker.emaSpeed == 0
            ? instantaneous
            : Self.speedSmoothingAlpha * instantaneous
              + (1 - Self.speedSmoothingAlpha) * tracker.emaSpeed
          tracker.lastBytes = bytesWritten
          tracker.lastSampleAt = now
        }

        let effectiveTotal =
          totalBytes > 0 ? totalBytes : tracker.metadata.estimatedTotalBytes
        let progress =
          effectiveTotal > 0
          ? min(max(Double(bytesWritten) / Double(effectiveTotal), 0), 1)
          : 0

        self.tracker = tracker

        guard now.timeIntervalSince(tracker.lastPushedAt) >= Self.minUpdateInterval else { return }
        tracker.lastPushedAt = now
        self.tracker = tracker

        // Project the completion so the bar and countdown advance while suspended (timer views are all iOS
        // animates then); anchored so now equals measured progress, re-anchored by each update.
        var progressBarStartDate: Date?
        var projectedEndDate: Date?
        let remainingBytes = effectiveTotal - bytesWritten
        if tracker.emaSpeed > 0, effectiveTotal > 0, remainingBytes > 0, progress < 1 {
          let remainingSeconds =
            Double(remainingBytes) / (tracker.emaSpeed * Self.projectionSpeedFactor)
          if remainingSeconds.isFinite, remainingSeconds > 0 {
            let end = now.addingTimeInterval(remainingSeconds)
            let anchoredProgress = min(progress, 0.99)
            let totalSeconds = remainingSeconds / (1 - anchoredProgress)
            progressBarStartDate = end.addingTimeInterval(-totalSeconds)
            projectedEndDate = end
          }
        }

        let state = self.contentState(
          for: tracker.metadata,
          progress: progress,
          bytesDownloaded: bytesWritten,
          totalBytes: effectiveTotal,
          speed: tracker.emaSpeed,
          state: .downloading,
          progressBarStartDate: progressBarStartDate,
          projectedEndDate: projectedEndDate
        )

        // With a projection the content stays current until it expires plus grace, then looks stale; else the fixed window.
        let staleDate =
          projectedEndDate.map {
            max(
              $0.addingTimeInterval(Self.projectionStaleGrace),
              now.addingTimeInterval(2 * 60)
            )
          } ?? now.addingTimeInterval(Self.staleInterval)

        self.push(
          activityId: tracker.activityId,
          state: state,
          staleDate: staleDate
        )
      }
    }

    func finish(taskId: Int, state finalState: DownloadActivityState) {
      queue.async {
        guard let tracker = self.tracker, tracker.taskId == taskId else { return }

        let content = self.contentState(
          for: tracker.metadata,
          progress: finalState == .completed ? 1 : 0,
          bytesDownloaded: tracker.lastBytes,
          totalBytes: tracker.metadata.estimatedTotalBytes,
          speed: 0,
          state: finalState
        )

        if self.queuedCount > 0 {
          // More are queued and a backgrounded app can't request a new activity: keep this one until start() rebinds it.
          liveActivityLog.notice(
            "Task \(taskId) finished (\(finalState.rawValue, privacy: .public)); keeping activity for \(self.queuedCount) queued download(s)"
          )
          self.push(
            activityId: tracker.activityId,
            state: content,
            staleDate: Date().addingTimeInterval(Self.staleInterval)
          )
        } else {
          liveActivityLog.notice(
            "Task \(taskId) finished (\(finalState.rawValue, privacy: .public)); ending activity"
          )
          self.tracker = nil
          // Leave the result on the Lock Screen briefly before dismissing.
          self.end(
            activityId: tracker.activityId,
            state: content,
            dismissalPolicy: .after(Date().addingTimeInterval(finalState == .failed ? 30 : 15))
          )
        }
      }
    }

    func cancel(taskId: Int) {
      queue.async {
        guard let tracker = self.tracker, tracker.taskId == taskId else { return }
        // With downloads still queued the activity is kept for rebinding, same as finish().
        guard self.queuedCount == 0 else { return }
        self.tracker = nil
        self.end(activityId: tracker.activityId, state: nil, dismissalPolicy: .immediate)
      }
    }

    func cancelAll() {
      queue.async {
        self.endAllLocked(dismissImmediately: true)
      }
    }

    /// Re-adopts an activity that survived a restart, matched by its itemId, and ends the rest: a relaunched app
    /// could not request new ones. `getAllTasks` is ignored: a task that finished while the app was dead is gone
    /// there, yet its `didFinishDownloadingTo` comes moments later and needs the tracker.
    func reconcile(persistedTasks: [Int: DownloadActivityMetadata]) {
      queue.async {
        for activity in Activity<DownloadActivityAttributes>.activities {
          if self.tracker == nil,
            self.isEnabled,
            let match = persistedTasks.first(where: {
              $0.value.itemId == activity.content.state.itemId
            })
          {
            self.tracker = Tracker(
              activityId: activity.id,
              taskId: match.key,
              metadata: match.value,
              // Backdated so the first progress tick after relaunch pushes at once.
              lastPushedAt: .distantPast,
              lastSampleAt: Date(),
              // From the last rendered state, so the first speed sample measures only since relaunch.
              lastBytes: activity.content.state.bytesDownloaded,
              emaSpeed: 0
            )
            liveActivityLog.notice("Adopted surviving activity for restored task")
          } else if self.tracker?.activityId != activity.id {
            liveActivityLog.notice("Ending orphaned activity from a previous process")
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
          }
        }
      }
    }

    // MARK: - ActivityKit plumbing

    private func contentState(
      for metadata: DownloadActivityMetadata,
      progress: Double,
      bytesDownloaded: Int64,
      totalBytes: Int64,
      speed: Double,
      state: DownloadActivityState,
      progressBarStartDate: Date? = nil,
      projectedEndDate: Date? = nil
    ) -> DownloadActivityAttributes.ContentState {
      DownloadActivityAttributes.ContentState(
        itemId: metadata.itemId,
        title: metadata.title,
        subtitle: metadata.subtitle,
        posterFileName: metadata.posterFileName,
        progress: progress,
        bytesDownloaded: bytesDownloaded,
        totalBytes: totalBytes,
        speedBytesPerSec: speed,
        queuedCount: queuedCount,
        state: state,
        progressBarStartDate: progressBarStartDate,
        projectedEndDate: projectedEndDate
      )
    }

    private func endAllLocked(dismissImmediately: Bool) {
      tracker = nil
      // Ends every live activity of our type, orphans included.
      for activity in Activity<DownloadActivityAttributes>.activities {
        Task {
          await activity.end(
            nil,
            dismissalPolicy: dismissImmediately ? .immediate : .default
          )
        }
      }
    }

    private func push(
      activityId: String,
      state: DownloadActivityAttributes.ContentState,
      staleDate: Date
    ) {
      guard
        let activity = Activity<DownloadActivityAttributes>.activities.first(where: {
          $0.id == activityId
        })
      else { return }

      Task {
        await activity.update(ActivityContent(state: state, staleDate: staleDate))
      }
    }

    private func end(
      activityId: String,
      state: DownloadActivityAttributes.ContentState?,
      dismissalPolicy: ActivityUIDismissalPolicy
    ) {
      guard
        let activity = Activity<DownloadActivityAttributes>.activities.first(where: {
          $0.id == activityId
        })
      else { return }

      let content = state.map { ActivityContent(state: $0, staleDate: nil) }
      Task {
        await activity.end(content, dismissalPolicy: dismissalPolicy)
      }
    }
  }
#endif
