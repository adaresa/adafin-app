import Foundation

#if os(iOS)
  import ActivityKit
  import os
#endif

/// Every download with metadata, as the Live Activity and the continued-processing pill show them: one
/// card for the batch, not one per download. Outside the `os(iOS)` guard: the module builds it on tvOS too.
struct DownloadBatchSnapshot {
  /// The download whose poster and item the card carries: the oldest sending, else the oldest.
  var metadata: DownloadActivityMetadata
  var title: String
  /// That download's subtitle when it is the only one, else the counts ("3 downloading · 2 queued").
  var subtitle: String
  /// Over the whole batch: finished downloads count in full, waiting ones by their estimate.
  var bytesDone: Int64
  var bytesTotal: Int64
  /// Downloads receiving bytes, and those that have not started to.
  var downloading: Int
  var queued: Int
}

#if os(iOS)
  private let liveActivityLog = Logger(
    subsystem: "com.kvaus.adafin",
    category: "LiveActivity"
  )

  /// Owns the download Live Activity from the URLSession delegate: the RN runtime is usually gone when iOS
  /// wakes the app. One activity covers every download, updated with `activity.update`, as `Activity.request`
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
    /// A refused request (usually from the background) is not retried on every progress callback.
    private static let requestRetryInterval: TimeInterval = 30

    private struct Tracker {
      var activityId: String
      var lastPushedAt: Date
      var lastSampleAt: Date
      /// Batch bytes at the last speed sample.
      var lastBytes: Int64
      var emaSpeed: Double
      var lastState: DownloadActivityAttributes.ContentState?
    }

    private let queue = DispatchQueue(
      label: "com.kvaus.adafin.downloadliveactivity"
    )
    private var tracker: Tracker?
    private var isEnabled = true
    private var lastRequestAttempt = Date.distantPast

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

    // MARK: - Lifecycle

    /// Shows the batch, starting the activity if there is none: requested in the foreground (a download is
    /// queued from there), else an activity of ours left live is adopted. `force` skips the rate limit.
    func show(_ snapshot: DownloadBatchSnapshot, force: Bool) {
      queue.async {
        guard self.isEnabled else { return }
        let now = Date()
        guard var tracker = self.tracker ?? self.attachLocked(snapshot, now: now) else { return }

        let sampleInterval = now.timeIntervalSince(tracker.lastSampleAt)
        if snapshot.bytesDone < tracker.lastBytes {
          // A download left the batch: measure from here.
          tracker.lastBytes = snapshot.bytesDone
          tracker.lastSampleAt = now
        } else if sampleInterval >= Self.minSpeedSampleInterval {
          // Computed here, not by the JS speed calculator, which runs only while the JS runtime is alive.
          let instantaneous = Double(snapshot.bytesDone - tracker.lastBytes) / sampleInterval
          tracker.emaSpeed =
            tracker.emaSpeed == 0
            ? instantaneous
            : Self.speedSmoothingAlpha * instantaneous
              + (1 - Self.speedSmoothingAlpha) * tracker.emaSpeed
          tracker.lastBytes = snapshot.bytesDone
          tracker.lastSampleAt = now
        }

        guard force || now.timeIntervalSince(tracker.lastPushedAt) >= Self.minUpdateInterval else {
          self.tracker = tracker
          return
        }
        tracker.lastPushedAt = now

        let total = snapshot.bytesTotal
        let progress = total > 0 ? min(max(Double(snapshot.bytesDone) / Double(total), 0), 1) : 0

        // Project the completion so the bar and countdown advance while suspended (timer views are all iOS
        // animates then); anchored so now equals measured progress, re-anchored by each update.
        var progressBarStartDate: Date?
        var projectedEndDate: Date?
        let remainingBytes = total - snapshot.bytesDone
        if snapshot.downloading > 0, tracker.emaSpeed > 0, total > 0, remainingBytes > 0, progress < 1 {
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

        let state = DownloadActivityAttributes.ContentState(
          itemId: snapshot.metadata.itemId,
          title: snapshot.title,
          subtitle: snapshot.subtitle,
          posterFileName: snapshot.metadata.posterFileName,
          progress: progress,
          bytesDownloaded: snapshot.bytesDone,
          totalBytes: total,
          speedBytesPerSec: snapshot.downloading > 0 ? tracker.emaSpeed : 0,
          queuedCount: snapshot.queued,
          state: snapshot.downloading == 0 && snapshot.bytesDone == 0 ? .queued : .downloading,
          progressBarStartDate: progressBarStartDate,
          projectedEndDate: projectedEndDate
        )
        tracker.lastState = state
        self.tracker = tracker

        // With a projection the content stays current until it expires plus grace, then looks stale; else the fixed window.
        let staleDate =
          projectedEndDate.map {
            max(
              $0.addingTimeInterval(Self.projectionStaleGrace),
              now.addingTimeInterval(2 * 60)
            )
          } ?? now.addingTimeInterval(Self.staleInterval)

        self.push(activityId: tracker.activityId, state: state, staleDate: staleDate)
      }
    }

    /// The batch has drained. `nil` (all cancelled) dismisses at once; otherwise the result stays on the
    /// Lock Screen briefly.
    func finish(state finalState: DownloadActivityState?) {
      queue.async {
        guard let tracker = self.tracker else { return }
        self.tracker = nil
        guard let finalState, var content = tracker.lastState else {
          self.end(activityId: tracker.activityId, state: nil, dismissalPolicy: .immediate)
          return
        }
        liveActivityLog.notice("Downloads finished (\(finalState.rawValue, privacy: .public)); ending activity")
        content.state = finalState
        content.speedBytesPerSec = 0
        content.queuedCount = 0
        content.progressBarStartDate = nil
        content.projectedEndDate = nil
        if finalState == .completed {
          content.progress = 1
          content.bytesDownloaded = max(content.bytesDownloaded, content.totalBytes)
        }
        self.end(
          activityId: tracker.activityId,
          state: content,
          dismissalPolicy: .after(Date().addingTimeInterval(finalState == .failed ? 30 : 15))
        )
      }
    }

    func cancelAll() {
      queue.async {
        self.endAllLocked(dismissImmediately: true)
      }
    }

    /// At launch: keeps one activity a previous process left while downloads remain (a relaunched app
    /// could not request a new one), and ends the rest.
    func reconcile(hasDownloads: Bool) {
      queue.async {
        for activity in Activity<DownloadActivityAttributes>.activities {
          if self.tracker == nil, self.isEnabled, hasDownloads {
            self.tracker = Self.adopted(activity)
            liveActivityLog.notice("Adopted surviving activity for restored downloads")
          } else if self.tracker?.activityId != activity.id {
            liveActivityLog.notice("Ending orphaned activity from a previous process")
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
          }
        }
      }
    }

    // MARK: - ActivityKit plumbing

    private static func adopted(_ activity: Activity<DownloadActivityAttributes>) -> Tracker {
      Tracker(
        activityId: activity.id,
        // Backdated so the first update pushes at once.
        lastPushedAt: .distantPast,
        lastSampleAt: Date(),
        // From the last rendered state, so the first speed sample measures only since then.
        lastBytes: activity.content.state.bytesDownloaded,
        emaSpeed: 0,
        lastState: activity.content.state
      )
    }

    /// An activity for a batch that has none: one of ours still live, else a new request.
    private func attachLocked(_ snapshot: DownloadBatchSnapshot, now: Date) -> Tracker? {
      if let live = Activity<DownloadActivityAttributes>.activities.first {
        tracker = Self.adopted(live)
        liveActivityLog.notice("Rebound existing activity")
        return tracker
      }
      guard activitiesAvailable,
        now.timeIntervalSince(lastRequestAttempt) >= Self.requestRetryInterval
      else { return nil }
      lastRequestAttempt = now

      let state = DownloadActivityAttributes.ContentState(
        itemId: snapshot.metadata.itemId,
        title: snapshot.title,
        subtitle: snapshot.subtitle,
        posterFileName: snapshot.metadata.posterFileName,
        progress: 0,
        bytesDownloaded: snapshot.bytesDone,
        totalBytes: snapshot.bytesTotal,
        speedBytesPerSec: 0,
        queuedCount: snapshot.queued,
        state: snapshot.downloading == 0 && snapshot.bytesDone == 0 ? .queued : .downloading
      )
      do {
        let activity = try Activity.request(
          attributes: DownloadActivityAttributes(labels: snapshot.metadata.labels),
          content: ActivityContent(
            state: state,
            staleDate: now.addingTimeInterval(Self.staleInterval)
          ),
          pushType: nil
        )
        liveActivityLog.notice("Requested new activity")
        tracker = Tracker(
          activityId: activity.id,
          lastPushedAt: now,
          lastSampleAt: now,
          lastBytes: snapshot.bytesDone,
          emaSpeed: 0,
          lastState: state
        )
        return tracker
      } catch {
        // Usually ActivityKit refusing a background request with no activity to rebind.
        liveActivityLog.error(
          "Failed to start activity: \(error.localizedDescription, privacy: .public)"
        )
        return nil
      }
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
