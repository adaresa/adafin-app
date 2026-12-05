import AVFoundation
import ExpoModulesCore
#if os(iOS)
import MediaPlayer
#endif
import UIKit

/**
 The system output volume on iOS and tvOS: read and follow it; on iOS set it and keep the system
 indicator away while the app shows its own. Never calls `setCategory` or `setActive`: the player owns
 the audio session (both npm alternatives force `.ambient`, breaking background playback). Setting is
 iOS only: tvOS has no `MPVolumeView`.
 */
public class SystemVolumeModule: Module {
  private var observation: NSKeyValueObservation?
  private var foregroundObserver: NSObjectProtocol?
  private var lastEmitted = Double.nan

  #if os(iOS)
  /// Setting the volume needs an `MPVolumeView` slider, and while one is in a window iOS hides its own
  /// indicator. Created on first use, main queue only.
  private var volumeView: MPVolumeView?
  private var indicatorHidden = false
  /// Set while a volume view that was in no window settles into one.
  private var pendingVolume: Float?
  #endif

  // OnDestroy isn't guaranteed, and a block observer is never removed automatically.
  deinit {
    stopObserving()
    #if os(iOS)
    // Skipping OnDestroy would leave the view in the window, and the system indicator away.
    let view = volumeView
    DispatchQueue.main.async { view?.removeFromSuperview() }
    #endif
  }

  public func definition() -> ModuleDefinition {
    Name("SystemVolume")

    Events("onVolumeChange")

    Function("getVolume") { () -> Double in
      Double(AVAudioSession.sharedInstance().outputVolume)
    }

    // On the module's queue: `outputVolume` is a synchronous audio server call that can hold JS for seconds.
    AsyncFunction("getVolumeAsync") { () -> Double in
      Double(AVAudioSession.sharedInstance().outputVolume)
    }

    // Apple has no fixed-volume policy; kept so the JS API matches Android.
    Function("isVolumeFixed") { () -> Bool in false }

    AsyncFunction("setVolume") { (volume: Double) in
      #if os(iOS)
      self.setVolume(Float(min(max(volume, 0), 1)))
      #endif
    }.runOnQueue(.main)

    AsyncFunction("setVolumeIndicatorHidden") { (hidden: Bool) in
      #if os(iOS)
      self.indicatorHidden = hidden
      if !hidden {
        self.volumeView?.removeFromSuperview()
      } else if self.makeVolumeView().window == nil, let window = Self.foregroundWindow() {
        window.addSubview(self.makeVolumeView())
      }
      #endif
    }.runOnQueue(.main)

    OnStartObserving { self.startObserving() }

    OnStopObserving { self.stopObserving() }

    OnDestroy {
      self.stopObserving()
      #if os(iOS)
      // The view, not self: the module can be gone by the time this runs.
      let view = self.volumeView
      DispatchQueue.main.async { view?.removeFromSuperview() }
      #endif
    }
  }

  #if os(iOS)
  private func makeVolumeView() -> MPVolumeView {
    if let view = volumeView { return view }
    // Off screen and nearly transparent: it is there to be used, not seen.
    let view = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))
    view.alpha = 0.01
    volumeView = view
    return view
  }

  /// A volume view ignores its slider until laid out in a window: with no hold in place, the view goes in,
  /// the volume is set on a later main turn, and the view leaves unless a hold came meanwhile.
  private func setVolume(_ volume: Float) {
    if pendingVolume != nil {
      pendingVolume = volume
      return
    }
    let view = makeVolumeView()
    if view.window != nil {
      volumeSlider()?.value = volume
      return
    }
    guard let window = Self.foregroundWindow() else { return }
    window.addSubview(view)
    pendingVolume = volume
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
      guard let self, let volume = self.pendingVolume else { return }
      self.pendingVolume = nil
      self.volumeSlider()?.value = volume
      // Left in the window for a moment, so the change lands before it goes.
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
        guard let self, !self.indicatorHidden, self.pendingVolume == nil else { return }
        self.volumeView?.removeFromSuperview()
      }
    }
  }

  private func volumeSlider() -> UISlider? {
    makeVolumeView().subviews.lazy.compactMap { $0 as? UISlider }.first
  }

  private static func foregroundWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let scene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    return scene?.windows.first { $0.isKeyWindow } ?? scene?.windows.first
  }
  #endif

  private func startObserving() {
    lastEmitted = Double.nan

    let session = AVAudioSession.sharedInstance()
    observation = session.observe(\.outputVolume, options: [.new]) {
      [weak self] session, change in
      self?.emit(Double(change.newValue ?? session.outputVolume))
    }

    // iOS 18 stops KVO for volume changes made in the background: re-read on the way back.
    foregroundObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      self?.emit(Double(AVAudioSession.sharedInstance().outputVolume))
    }
  }

  private func stopObserving() {
    observation?.invalidate()
    observation = nil
    if let observer = foregroundObserver {
      NotificationCenter.default.removeObserver(observer)
      foregroundObserver = nil
    }
    lastEmitted = Double.nan
  }

  /// KVO fires on any thread: hop to main, where the dedupe state and the emitter live.
  private func emit(_ volume: Double) {
    DispatchQueue.main.async { [weak self] in
      guard let self, volume != self.lastEmitted else { return }
      self.lastEmitted = volume
      self.sendEvent("onVolumeChange", ["volume": volume])
    }
  }
}
