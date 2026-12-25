import ExpoModulesCore

public class WatchLinkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WatchLink")

    Function("share") { (account: String?) in
      WatchLink.shared.share(account)
    }
  }
}

/// The watch can wake the app in the background to ask for the account, before any JavaScript runs.
public class WatchLinkAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    WatchLink.shared.start()
    return true
  }
}
