import ExpoModulesCore
import CoreMedia
import VideoToolbox

public class MpvPlayerModule: Module {
  private var nativeLogObserver: NSObjectProtocol?

  private func parseInteger(_ value: Any?) -> Int? {
    if let intValue = value as? Int {
      return intValue
    } else if let doubleValue = value as? Double {
      guard doubleValue.isFinite else { return nil }
      return Int(exactly: doubleValue)
    }
    return nil
  }

  public func definition() -> ModuleDefinition {
    Name("MpvPlayer")

    Events("onChange", "onNativeLog")

    // Bridges the native Logger into the JS app log, which Settings → Logs exports; its own file sits in
    // NSTemporaryDirectory(). Observed only while JS has a listener.
    OnStartObserving {
      guard self.nativeLogObserver == nil else { return }
      self.nativeLogObserver = NotificationCenter.default.addObserver(
        forName: NSNotification.Name("LoggerNotification"), object: nil, queue: nil
      ) { [weak self] note in
        guard let message = note.userInfo?["message"] as? String else { return }
        let type = note.userInfo?["type"] as? String ?? "General"
        self?.sendEvent("onNativeLog", ["message": message, "type": type])
      }
    }

    OnStopObserving {
      if let observer = self.nativeLogObserver {
        NotificationCenter.default.removeObserver(observer)
        self.nativeLogObserver = nil
      }
    }

    Function("hello") {
      return "Hello from MPV Player! 👋"
    }

    /// Whether this device has a hardware AV1 decoder (none on Apple TV yet): without it mpv's dav1d output
    /// stalls the display layer on tvOS, so JS advertises AV1 direct play only on a yes from VideoToolbox.
    Function("supportsAv1HardwareDecode") { () -> Bool in
      return VTIsHardwareDecodeSupported(kCMVideoCodecType_AV1)
    }

    AsyncFunction("setValueAsync") { (value: String) in
      self.sendEvent("onChange", [
        "value": value
      ])
    }

    View(MpvPlayerView.self) {
      Prop("source") { (view: MpvPlayerView, source: [String: Any]?) in
        guard let source = source,
              let urlString = source["url"] as? String,
              let videoURL = URL(string: urlString) else { return }

        let cacheConfig = source["cacheConfig"] as? [String: Any]

        let config = VideoLoadConfig(
          url: videoURL,
          headers: source["headers"] as? [String: String],
          externalSubtitles: source["externalSubtitles"] as? [String],
          startPosition: source["startPosition"] as? Double,
          autoplay: (source["autoplay"] as? Bool) ?? true,
          initialSubtitleId: self.parseInteger(source["initialSubtitleId"]),
          initialAudioId: self.parseInteger(source["initialAudioId"]),
          loop: (source["loop"] as? Bool) ?? false,
          cacheEnabled: cacheConfig?["enabled"] as? String,
          cacheSeconds: self.parseInteger(cacheConfig?["cacheSeconds"]),
          demuxerMaxBytes: self.parseInteger(cacheConfig?["maxBytes"]),
          demuxerMaxBackBytes: self.parseInteger(cacheConfig?["maxBackBytes"])
        )

        view.setPendingLoad(config)
      }

      Prop("backgroundPlayback") { (view: MpvPlayerView, enabled: Bool?) in
        view.setBackgroundPlayback(enabled ?? false)
      }
      // Android only: on iOS the presented player sets its own skip times.
      Prop("sessionSkipSeconds") { (_: MpvPlayerView, _: [String: Any]?) in }
      Prop("liveStream") { (_: MpvPlayerView, _: Bool?) in }

      OnViewDidUpdateProps { (view: MpvPlayerView) in
        view.loadPendingVideo()
      }

      Prop("nowPlayingMetadata") { (view: MpvPlayerView, metadata: [String: Any]?) in
        guard let metadata = metadata else { return }
        var stringMetadata: [String: String] = [:]
        for (key, value) in metadata {
          if let stringValue = value as? String {
            stringMetadata[key] = stringValue
          }
        }
        if !stringMetadata.isEmpty {
          view.setNowPlayingMetadata(
            stringMetadata,
            artworkHeaders: metadata["artworkHeaders"] as? [String: String]
          )
        }
      }

      AsyncFunction("play") { (view: MpvPlayerView) in
        view.play()
      }
      
      AsyncFunction("pause") { (view: MpvPlayerView) in
        view.pause()
      }

      // Destroys mpv and its decoder synchronously before leaving the player screen.
      AsyncFunction("destroy") { (view: MpvPlayerView) in
        view.destroy()
      }

      AsyncFunction("seekTo") { (view: MpvPlayerView, position: Double) in
        view.seekTo(position: position)
      }
      
      AsyncFunction("seekBy") { (view: MpvPlayerView, offset: Double) in
        view.seekBy(offset: offset)
      }
      
      AsyncFunction("setSpeed") { (view: MpvPlayerView, speed: Double) in
        view.setSpeed(speed: speed)
      }

      AsyncFunction("setMute") { (view: MpvPlayerView, muted: Bool) in
        view.setMute(muted: muted)
      }
      
      AsyncFunction("getSpeed") { (view: MpvPlayerView) -> Double in
        return view.getSpeed()
      }
      
      AsyncFunction("isPaused") { (view: MpvPlayerView) -> Bool in
        return view.isPaused()
      }
      
      AsyncFunction("getCurrentPosition") { (view: MpvPlayerView) -> Double in
        return view.getCurrentPosition()
      }
      
      AsyncFunction("getDuration") { (view: MpvPlayerView) -> Double in
        return view.getDuration()
      }

      AsyncFunction("startPictureInPicture") { (view: MpvPlayerView) in
        view.startPictureInPicture()
      }
      
      AsyncFunction("stopPictureInPicture") { (view: MpvPlayerView) in
        view.stopPictureInPicture()
      }
      
      AsyncFunction("isPictureInPictureSupported") { (view: MpvPlayerView) -> Bool in
        return view.isPictureInPictureSupported()
      }
      
      AsyncFunction("isPictureInPictureActive") { (view: MpvPlayerView) -> Bool in
        return view.isPictureInPictureActive()
      }
      
      // Getters resolve via completion so the blocking mpv reads never run on main (vo_create deadlock,
      // watchdog kill; see MPVLayerRenderer.onQueue).
      AsyncFunction("getSubtitleTracks") { (view: MpvPlayerView, promise: Promise) in
        view.getSubtitleTracks { promise.resolve($0) }
      }
      
      AsyncFunction("setSubtitleTrack") { (view: MpvPlayerView, trackId: Int) in
        view.setSubtitleTrack(trackId)
      }
      
      AsyncFunction("disableSubtitles") { (view: MpvPlayerView) in
        view.disableSubtitles()
      }
      
      AsyncFunction("getCurrentSubtitleTrack") { (view: MpvPlayerView, promise: Promise) in
        view.getCurrentSubtitleTrack { promise.resolve($0) }
      }
      
      AsyncFunction("addSubtitleFile") { (view: MpvPlayerView, url: String, select: Bool) in
        view.addSubtitleFile(url: url, select: select)
      }
      
      AsyncFunction("setSubtitlePosition") { (view: MpvPlayerView, position: Int) in
        view.setSubtitlePosition(position)
      }
      
      AsyncFunction("setSubtitleScale") { (view: MpvPlayerView, scale: Double) in
        view.setSubtitleScale(scale)
      }

      AsyncFunction("setSubtitleDelay") { (view: MpvPlayerView, seconds: Double) in
        view.setSubtitleDelay(seconds)
      }
      
      AsyncFunction("setSubtitleMarginY") { (view: MpvPlayerView, margin: Int) in
        view.setSubtitleMarginY(margin)
      }
      
      AsyncFunction("setSubtitleAlignX") { (view: MpvPlayerView, alignment: String) in
        view.setSubtitleAlignX(alignment)
      }
      
      AsyncFunction("setSubtitleAlignY") { (view: MpvPlayerView, alignment: String) in
        view.setSubtitleAlignY(alignment)
      }

      AsyncFunction("setSubtitleFontSize") { (view: MpvPlayerView, size: Int) in
        view.setSubtitleFontSize(size)
      }

      AsyncFunction("setSubtitleStyle") { (view: MpvPlayerView, config: [String: Any]) in
        view.setSubtitleStyle(config: config)
      }

      AsyncFunction("setSubtitleBackgroundColor") { (view: MpvPlayerView, color: String) in
        view.setSubtitleBackgroundColor(color)
      }

      AsyncFunction("setSubtitleBorderStyle") { (view: MpvPlayerView, style: String) in
        view.setSubtitleBorderStyle(style)
      }

      AsyncFunction("setSubtitleAssOverride") { (view: MpvPlayerView, mode: String) in
        view.setSubtitleAssOverride(mode)
      }

      AsyncFunction("getAudioTracks") { (view: MpvPlayerView, promise: Promise) in
        view.getAudioTracks { promise.resolve($0) }
      }
      
      AsyncFunction("setAudioTrack") { (view: MpvPlayerView, trackId: Int) in
        view.setAudioTrack(trackId)
      }
      
      AsyncFunction("getCurrentAudioTrack") { (view: MpvPlayerView, promise: Promise) in
        view.getCurrentAudioTrack { promise.resolve($0) }
      }

      AsyncFunction("setZoomedToFill") { (view: MpvPlayerView, zoomed: Bool) in
        view.setZoomedToFill(zoomed)
      }

      AsyncFunction("isZoomedToFill") { (view: MpvPlayerView) -> Bool in
        return view.isZoomedToFill()
      }

      AsyncFunction("getTechnicalInfo") { (view: MpvPlayerView, promise: Promise) in
        view.getTechnicalInfo { promise.resolve($0) }
      }

      Events("onLoad", "onPlaybackStateChange", "onProgress", "onError", "onTracksReady", "onPictureInPictureChange")
    }
  }
}
