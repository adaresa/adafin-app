import Foundation
import MPVKit

// mpv events and observed properties, forwarded to the delegate on main.
extension MPVLayerRenderer {
    func processEvents() {
        queue.async { [weak self] in
            guard let self else { return }

            while self.mpv != nil && !self.isStopping {
                guard let handle = self.mpv,
                      let eventPointer = mpv_wait_event(handle, 0) else { return }
                let event = eventPointer.pointee
                if event.event_id == MPV_EVENT_NONE { break }
                self.handleEvent(event)
                if event.event_id == MPV_EVENT_SHUTDOWN { break }
            }
        }
    }

    func handleEvent(_ event: mpv_event) {
        switch event.event_id {
        case MPV_EVENT_COMMAND_REPLY:
            // Only loadfile is sent with a reply tag: its load generation.
            guard event.reply_userdata != 0,
                  let index = pendingLoads.firstIndex(where: { UInt64($0.generation) == event.reply_userdata })
            else { break }
            if event.error < 0 {
                // mpv refused the file: nothing will start for this load.
                let refused = pendingLoads.remove(at: index)
                reportFailure(event.error, loadGeneration: refused.generation)
            } else if let reply = event.data?.assumingMemoryBound(to: mpv_event_command.self).pointee {
                pendingLoads[index].entryId = Self.playlistEntryId(in: reply.result)
            }

        case MPV_EVENT_AUDIO_RECONFIG:
            notifyAudioOutputOpened()
        case MPV_EVENT_VIDEO_RECONFIG:
            applySubtitleLayout()
            #if os(iOS)
            // Not on tvOS until it has been tried there.
            updateDeinterlace()
            #endif
        case MPV_EVENT_START_FILE:
            #if os(iOS)
            // Not in load(): the outgoing file still reconfigures and would put the filter back.
            if let handle = mpv {
                resetDeinterlace(handle)
            }
            videoToolboxRecovery = VideoToolboxRecovery()
            #endif
            let entryId = event.data?.assumingMemoryBound(to: mpv_event_start_file.self).pointee.playlist_entry_id
            // A load whose reply named no entry falls back to order.
            if let index = pendingLoads.firstIndex(where: { $0.entryId == entryId })
                ?? pendingLoads.firstIndex(where: { $0.entryId == nil }) {
                activeLoadGeneration = pendingLoads[index].generation
                // The loads queued before it were replaced before mpv got to their file.
                pendingLoads.removeFirst(index + 1)
            } else if isLoadPending {
                Logger.shared.log("A file started that no pending load names", type: "Warn")
            }
            if !isLoadPending && skippedReplacedFileUpdates > 0 {
                Logger.shared.log(
                    "Skipped \(skippedReplacedFileUpdates) position update(s) from the file being replaced",
                    type: "Info"
                )
                skippedReplacedFileUpdates = 0
            }

        case MPV_EVENT_FILE_LOADED:
            applySubtitleLayout()
            if !pendingExternalSubtitles.isEmpty, let handle = mpv {
                // "auto" adds without selecting.
                for subUrl in pendingExternalSubtitles {
                    addSubtitle(subUrl, flag: "auto", on: handle)
                }
                pendingExternalSubtitles = []
            }
            // sid/aid set before loadfile do not stick for embedded tracks, so apply them again.
            if let audioId = initialAudioId, audioId > 0 {
                setAudioTrack(audioId)
            }
            if let subId = initialSubtitleId {
                setSubtitleTrack(subId)
            } else {
                disableSubtitles()
            }
            // The disable above can race a JS selection; tracksReady makes JS re-apply after it.
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.delegate?.renderer(self, didBecomeTracksReady: true)
            }
            if !isReadyToSeek {
                isReadyToSeek = true
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.renderer(self, didBecomeReadyToSeek: true)
                }
            }
            if isLoading {
                isLoading = false
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.renderer(self, didChangeLoading: false)
                }
            }

            detectHDRMode()

        case MPV_EVENT_SEEK:
            isSeeking = true
            if !isLoading {
                isLoading = true
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.renderer(self, didChangeLoading: true)
                }
            }
            
        case MPV_EVENT_PLAYBACK_RESTART:
            isSeeking = false
            #if os(iOS)
            // The decoder may be unknown at the first reconfigure; repeating is safe.
            updateDeinterlace()
            // Successive files can report the same decoder without a property change.
            refreshVideoToolboxRecovery()
            #endif
            // The landed time-pos can be observed after this event, and picture in picture's time range,
            // sent again below, reads the cache.
            if !isLoadPending, let handle = mpv {
                var landed = Double(0)
                if getProperty(handle: handle, name: "time-pos", format: MPV_FORMAT_DOUBLE, value: &landed) >= 0,
                   landed.isFinite, landed >= 0 {
                    cachedPosition = landed
                }
            }
            let generation = activeLoadGeneration
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.delegate?.rendererPlaybackDidRestart(
                    self,
                    loadGeneration: generation
                )
            }
            if isLoading {
                isLoading = false
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.renderer(self, didChangeLoading: false)
                }
            }
        case MPV_EVENT_END_FILE:
            guard let endFile = event.data?.assumingMemoryBound(to: mpv_event_end_file.self).pointee else { break }
            // The other reasons fire on teardown and replacement.
            if endFile.reason == MPV_END_FILE_REASON_EOF {
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.rendererDidReachEnd(self)
                }
            } else if endFile.reason == MPV_END_FILE_REASON_ERROR {
                if retryLoadWithNewCAs() { break }
                // Names the file that started last; the engine drops it once another was asked for.
                reportFailure(endFile.error, loadGeneration: activeLoadGeneration)
            }

        case MPV_EVENT_PROPERTY_CHANGE:
            if let property = event.data?.assumingMemoryBound(to: mpv_event_property.self).pointee.name {
                let name = String(cString: property)
                refreshProperty(named: name, event: event)
            }

        case MPV_EVENT_SHUTDOWN:
            Logger.shared.log("mpv shutdown", type: "Warn")

        case MPV_EVENT_LOG_MESSAGE:
            if let logMessagePointer = event.data?.assumingMemoryBound(to: mpv_event_log_message.self) {
                let component = String(cString: logMessagePointer.pointee.prefix)
                let text = String(cString: logMessagePointer.pointee.text)
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                // By mpv's level: CoreAudio failures say neither "error" nor "warn".
                let level = logMessagePointer.pointee.log_level.rawValue
                if level <= MPV_LOG_LEVEL_ERROR.rawValue {
                    Logger.shared.log("mpv[\(component)] \(text)", type: "Error")
                } else if level <= MPV_LOG_LEVEL_WARN.rawValue {
                    Logger.shared.log("mpv[\(component)] \(text)", type: "Warn")
                } else if Self.isDiagnosticInfoLine(component: component, text: text) {
                    // The rest of info would crowd the app log's ring buffer.
                    Logger.shared.log("mpv[\(component)] \(text)", type: "Info")
                }
            }
        default:
            break
        }
    }

    /// Without this a file that will not open leaves the player on its spinner.
    func reportFailure(_ code: Int32, loadGeneration: UInt) {
        reportFailure(String(cString: mpv_error_string(code)), loadGeneration: loadGeneration)
    }

    func reportFailure(_ message: String, loadGeneration: UInt) {
        Logger.shared.log("Playback failed: \(message)", type: "Error")
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.delegate?.renderer(self, didFailWithError: message, loadGeneration: loadGeneration)
        }
    }

    func refreshProperty(named name: String, event: mpv_event) {
        guard let handle = mpv else { return }
        switch name {
        #if os(iOS)
        case "hwdec-current":
            refreshVideoToolboxRecovery()
        #endif
        case "duration":
            guard !isLoadPending else {
                skippedReplacedFileUpdates += 1
                break
            }
            var value = Double(0)
            let status = getProperty(handle: handle, name: name, format: MPV_FORMAT_DOUBLE, value: &value)
            if status >= 0 {
                cachedDuration = value
                let generation = activeLoadGeneration
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.renderer(self, didUpdatePosition: self.cachedPosition, duration: self.cachedDuration, cacheSeconds: self.cachedCacheSeconds, loadGeneration: generation)
                }
            }
        case "time-pos":
            guard !isLoadPending else {
                skippedReplacedFileUpdates += 1
                break
            }
            var value = Double(0)
            let status = getProperty(handle: handle, name: name, format: MPV_FORMAT_DOUBLE, value: &value)
            if status >= 0 {
                cachedPosition = value
                // Throttled to 1/s, except while seeking.
                let now = CFAbsoluteTimeGetCurrent()
                let shouldUpdate = isSeeking || (now - lastProgressUpdateTime >= 1.0)
                if shouldUpdate {
                    lastProgressUpdateTime = now
                    let generation = activeLoadGeneration
                    DispatchQueue.main.async { [weak self] in
                        guard let self else { return }
                        self.delegate?.renderer(self, didUpdatePosition: self.cachedPosition, duration: self.cachedDuration, cacheSeconds: self.cachedCacheSeconds, loadGeneration: generation)
                    }
                }
            }
        case "demuxer-cache-duration":
            var value = Double(0)
            let status = getProperty(handle: handle, name: name, format: MPV_FORMAT_DOUBLE, value: &value)
            if status >= 0 {
                cachedCacheSeconds = value
            }
        case "pause":
            var flag: Int32 = 0
            let status = getProperty(handle: handle, name: name, format: MPV_FORMAT_FLAG, value: &flag)
            if status >= 0 {
                let newPaused = flag != 0
                #if os(iOS)
                // Also when the cache agrees: a wake can have read a pause that mpv merged with the resume.
                refreshVideoToolboxRecovery()
                #endif
                if newPaused != isPaused {
                    isPaused = newPaused
                    // cachedPosition may be up to 1 s old or a seek target: report mpv's clock first.
                    var physicalPosition = Double(0)
                    let positionStatus = newPaused && !isLoadPending
                        ? getProperty(handle: handle, name: "time-pos", format: MPV_FORMAT_DOUBLE, value: &physicalPosition)
                        : -1
                    let pausedPosition: Double? = positionStatus >= 0
                        && physicalPosition.isFinite && physicalPosition >= 0
                        ? physicalPosition : nil
                    // A seek mpv never applied leaves its target in the cache, which picture in picture reads.
                    if let pausedPosition { cachedPosition = pausedPosition }
                    let duration = cachedDuration
                    let cacheSeconds = cachedCacheSeconds
                    let generation = activeLoadGeneration
                    DispatchQueue.main.async { [weak self] in
                        guard let self else { return }
                        if let pausedPosition {
                            self.delegate?.renderer(self, didUpdatePosition: pausedPosition, duration: duration, cacheSeconds: cacheSeconds, loadGeneration: generation)
                        }
                        self.delegate?.renderer(self, didChangePause: newPaused)
                    }
                }
            }
        case "paused-for-cache":
            var flag: Int32 = 0
            let status = getProperty(handle: handle, name: name, format: MPV_FORMAT_FLAG, value: &flag)
            if status >= 0 {
                let buffering = flag != 0
                if buffering != isLoading {
                    isLoading = buffering
                    DispatchQueue.main.async { [weak self] in
                        guard let self else { return }
                        self.delegate?.renderer(self, didChangeLoading: buffering)
                    }
                }
            }
        case "sub-ass-extradata", "sid":
            applySubtitleLayout()
        case "track-list/count":
            var trackCount: Int64 = 0
            let status = getProperty(handle: handle, name: name, format: MPV_FORMAT_INT64, value: &trackCount)
            if status >= 0 && trackCount > 0 {
                Logger.shared.log("Track list updated: \(trackCount) tracks available", type: "Info")
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.delegate?.renderer(self, didBecomeTracksReady: true)
                }
            }
        default:
            break
        }
    }

    /// mpv sends the event each time it opens its audio output. Observing "current-ao" missed a file at
    /// another sample rate, which reopens the same output under the same name.
    private func notifyAudioOutputOpened() {
        // Also sent for a closed output, which has no name.
        guard let handle = mpv,
              let aoName = getStringProperty(handle: handle, name: "current-ao") else { return }
        print("[MPV] 🔊 Audio output selected: \(aoName)")
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.delegate?.renderer(self, didSelectAudioOutput: aoName)
        }
    }

    /// Info lines kept in the app log: the AO/VO summaries and the audio output's own lines.
    static func isDiagnosticInfoLine(component: String, text: String) -> Bool {
        if component == "ao" || component.hasPrefix("ao/") { return true }
        return text.hasPrefix("AO: ") || text.hasPrefix("VO: ")
    }

    // MARK: - HDR Detection

    /// For the tvOS display mode switch (see mpv-on-apple).
    func detectHDRMode() {
        guard let handle = mpv else { return }

        let primaries = getStringProperty(handle: handle, name: "video-params/primaries")
        let gamma = getStringProperty(handle: handle, name: "video-params/gamma")

        var fps: Double = 24.0
        getProperty(handle: handle, name: "container-fps", format: MPV_FORMAT_DOUBLE, value: &fps)
        if fps <= 0 { fps = 24.0 }

        Logger.shared.log("HDR Detection - primaries: \(primaries ?? "nil"), gamma: \(gamma ?? "nil"), fps: \(fps)", type: "Info")

        let hdrMode: HDRMode

        if primaries == "bt.2020" || primaries == "bt.2020-ncl" {
            if gamma == "pq" {
                // HDR10 or Dolby Vision; DV profile 8.1 falls back to HDR10.
                hdrMode = .hdr10
            } else if gamma == "hlg" {
                hdrMode = .hlg
            } else {
                // Wide colour without HDR gamma still asks for HDR mode.
                hdrMode = .hdr10
            }
        } else {
            hdrMode = .sdr
        }

        Logger.shared.log("HDR Detection - detected mode: \(hdrMode)", type: "Info")

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.delegate?.renderer(self, didDetectHDRMode: hdrMode, fps: fps)
        }
    }
}
