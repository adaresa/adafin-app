import SwiftUI

@main
struct AdafinWatchApp: App {
  @State private var remote = Remote()
  @Environment(\.scenePhase) private var phase

  var body: some Scene {
    WindowGroup {
      RemoteView(remote: remote)
        .tint(Color.accentColor)
        .task { remote.start() }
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
