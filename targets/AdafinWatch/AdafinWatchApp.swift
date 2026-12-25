import SwiftUI

@main
struct AdafinWatchApp: App {
  @State private var remote = Remote()
  @Environment(\.scenePhase) private var phase

  var body: some Scene {
    WindowGroup {
      RemoteView(remote: remote)
        .tint(Color.accentColor)
        #if targetEnvironment(simulator)
          .modifier(TestLook())
        #endif
        .task { remote.start() }
        .onChange(of: phase) { _, now in if now == .active { remote.appeared() } }
        // Asks nothing while the wrist is down. A raised one, or a new account, asks at once.
        .task(id: Following(active: phase == .active, account: remote.account)) {
          if phase == .active { await remote.follow() }
        }
    }
  }

  private struct Following: Equatable {
    let active: Bool
    let account: Account?
  }
}

#if targetEnvironment(simulator)
  /// What a test can't set on a simulated watch: the largest letters, and a wrist that is down.
  private struct TestLook: ViewModifier {
    private let look = ProcessInfo.processInfo.environment["ADAFIN_WATCH_LOOK"]
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.isLuminanceReduced) private var dimmed

    func body(content: Content) -> some View {
      content
        .environment(\.dynamicTypeSize, look == "largest" ? .accessibility3 : size)
        .environment(\.isLuminanceReduced, look == "dimmed" || dimmed)
    }
  }
#endif
