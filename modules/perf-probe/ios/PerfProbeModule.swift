import Darwin
import ExpoModulesCore
import QuartzCore

/**
 What the performance trace (utils/perf/trace.ts) cannot read from JavaScript:
 how long ago the process started, its memory footprint, and display frames.
 Only a build with the trace turned on calls it.
 */
public class PerfProbeModule: Module {
  private let frames = FrameCounter()

  public func definition() -> ModuleDefinition {
    Name("PerfProbe")

    // Milliseconds since the kernel started this process.
    Function("msSinceProcessStart") { () -> Double in
      processAgeMs()
    }

    // iOS may launch the app ahead of the user's tap ("prewarming"); the
    // process age of such a launch is not the user's wait.
    Function("isPrewarmed") { () -> Bool in
      ProcessInfo.processInfo.environment["ActivePrewarm"] == "1"
    }

    // The footprint Xcode's memory gauge and the jetsam limit count.
    Function("memoryFootprintBytes") { () -> Double in
      footprintBytes()
    }

    AsyncFunction("startFrameCount") {
      self.frames.start()
    }.runOnQueue(.main)

    AsyncFunction("stopFrameCount") { () -> [String: Double] in
      self.frames.stop()
    }.runOnQueue(.main)

    OnDestroy {
      let frames = self.frames
      DispatchQueue.main.async { _ = frames.stop() }
    }
  }
}

private func processAgeMs() -> Double {
  var info = kinfo_proc()
  var size = MemoryLayout<kinfo_proc>.stride
  var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
  guard sysctl(&mib, u_int(mib.count), &info, &size, nil, 0) == 0 else { return -1 }
  let start = info.kp_proc.p_un.__p_starttime
  let startMs = Double(start.tv_sec) * 1000 + Double(start.tv_usec) / 1000
  return Date().timeIntervalSince1970 * 1000 - startMs
}

private func footprintBytes() -> Double {
  var info = task_vm_info_data_t()
  var count = mach_msg_type_number_t(
    MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size
  )
  let result = withUnsafeMutablePointer(to: &info) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
      task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
    }
  }
  return result == KERN_SUCCESS ? Double(info.phys_footprint) : -1
}

/**
 Counts frames on the main run loop with CADisplayLink. A tick that comes
 later than one frame interval means the main thread missed frames; each
 interval it skipped counts as one dropped frame. The interval is the one the
 ticks actually arrive at (their median gap), not `link.duration`: on a
 120 Hz screen without CADisableMinimumFrameDurationOnPhone the link runs at
 60 Hz while `duration` says 120, and every frame would count as dropped.
 Only touched on main.
 */
private final class FrameCounter: NSObject {
  private var link: CADisplayLink?
  private var startedAt: CFTimeInterval = 0
  private var lastTick: CFTimeInterval = 0
  private var frames = 0
  private var gaps: [CFTimeInterval] = []

  func start() {
    link?.invalidate()
    startedAt = CACurrentMediaTime()
    lastTick = 0
    frames = 0
    gaps = []
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  @objc private func tick(_ link: CADisplayLink) {
    let now = link.timestamp
    if lastTick > 0 { gaps.append(now - lastTick) }
    lastTick = now
    frames += 1
  }

  func stop() -> [String: Double] {
    link?.invalidate()
    link = nil
    let seconds = startedAt > 0 ? CACurrentMediaTime() - startedAt : 0
    startedAt = 0
    let sorted = gaps.sorted()
    let interval = sorted.isEmpty ? 0 : sorted[sorted.count / 2]
    var dropped = 0
    if interval > 0 {
      for gap in gaps {
        let missed = Int((gap / interval).rounded()) - 1
        if missed > 0 { dropped += missed }
      }
    }
    let longest = sorted.last ?? 0
    return [
      "seconds": seconds,
      "frames": Double(frames),
      "dropped": Double(dropped),
      "longestFrameMs": longest * 1000,
      "frameIntervalMs": interval * 1000,
    ]
  }
}
