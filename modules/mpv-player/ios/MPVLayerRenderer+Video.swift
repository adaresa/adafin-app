import AVFoundation
import MPVKit

// Display layer recovery and deinterlacing.
extension MPVLayerRenderer {
    /// iOS kills VideoToolbox sessions in the background or under pressure, and the layer goes
    /// black (`.failed`); this resets the decoder.
    func observeDisplayLayerStatus() {
        statusObservation = displayLayer.observe(\.status, options: [.new]) { [weak self] layer, _ in
            guard let self else { return }
            
            if layer.status == .failed {
                print("🔧 Display layer failed - auto-resetting decoder")
                self.queue.async {
                    // It may have recovered before this runs.
                    guard self.displayLayer.status == .failed else { return }
                    self.performDecoderReset()
                }
            }
        }
    }

    /// Bounded: a codec with no hardware decoder (AV1 on Apple TV) fails every retry, which hangs;
    /// after a run's last one mpv stays on software decoding (see `DecoderResetBudget`).
    func performDecoderReset() {
        guard let handle = mpv else { return }

        let now = ProcessInfo.processInfo.systemUptime
        guard let reset = decoderResetBudget.take(at: now) else {
            Logger.shared.log(
                "Display layer failed again with the decoder resets spent; staying on software decoding",
                type: "Warn"
            )
            return
        }
        #if os(iOS)
        videoToolboxRecovery.displayResetStarted(at: now)
        #endif
        Logger.shared.log(
            "Display layer failed; decoder reset \(reset.attempt)/\(DecoderResetBudget.resetsPerRun)"
                + " (requiresFlush=\(displayLayer.requiresFlushToResumeDecoding))",
            type: "Info"
        )
        commandSync(handle, ["set", "hwdec", "no"])
        if !reset.isLast {
            commandSync(handle, ["set", "hwdec", VideoDeinterlace.hwdecAfterReset(
                filterOn: isDeinterlaceFilterOn, configured: configuredHwdec)])
        }
    }

    #if os(iOS)
    /// iOS ends VideoToolbox while the phone sleeps or the app is away, and mpv falls back to software for
    /// good. Once video shows again, a decoder that worked for this file gets another try.
    func retryVideoToolboxAfterWake(_ context: VideoToolboxRecovery.Wake) {
        onQueue { [weak self] in
            guard let self, !self.isStopping, !self.isLoadPending, let handle = self.mpv,
                  let paused = self.readPause(handle) else { return }
            if context == .foreground { self.decoderResetBudget.startNewRun() }
            self.videoToolboxRecovery.wake(context, at: ProcessInfo.processInfo.systemUptime, paused: paused)
            self.refreshVideoToolboxRecovery()
        }
    }

    func cancelVideoToolboxWakeRetry(_ context: VideoToolboxRecovery.Wake) {
        onQueue { [weak self] in self?.videoToolboxRecovery.cancelWake(context) }
    }

    /// Takes a sample of the decoder and the pause state, and retries VideoToolbox when a wake is waiting.
    func refreshVideoToolboxRecovery() {
        guard !isStopping, !isLoadPending, let handle = mpv else { return }
        let active = getStringProperty(handle: handle, name: "hwdec-current")
        let now = ProcessInfo.processInfo.systemUptime
        // Read with the decoder: mpv sends no event for a pause kept across a load.
        if let paused = readPause(handle) {
            videoToolboxRecovery.playbackPauseChanged(paused, at: now)
            decoderResetBudget.playbackPauseChanged(paused, at: now)
        }
        videoToolboxRecovery.observe(active: active)
        if let active {
            decoderResetBudget.observeDecoder(hardware: VideoToolboxRecovery.isVideoToolbox(active), at: now)
        }
        // A failed layer is `performDecoderReset`'s to recover.
        guard active == "no", displayLayer.status != .failed else { return }

        // mpv seeks to rebuild the reference frames; some Live TV cannot, and stays on software.
        var seekable: Int32 = 0
        guard getProperty(handle: handle, name: "seekable", format: MPV_FORMAT_FLAG, value: &seekable) >= 0,
              seekable != 0,
              let mode = videoToolboxRecovery.retryMode(
                requested: getStringProperty(handle: handle, name: "hwdec"), active: active, at: now)
        else { return }

        Logger.shared.log("Trying VideoToolbox again after the wake", type: "Info")
        // The fallback leaves the requested hwdec as it was, so only a change restarts the decoder.
        commandSync(handle, ["set", "hwdec", "no"])
        commandSync(handle, ["set", "hwdec", mode])
    }

    private func readPause(_ handle: OpaquePointer) -> Bool? {
        var paused: Int32 = 0
        return getProperty(handle: handle, name: "pause", format: MPV_FORMAT_FLAG, value: &paused) >= 0
            ? paused != 0 : nil
    }
    #endif

    /// The filter chain and decoder outlive a loadfile; a filter left on meets the next file's
    /// VideoToolbox frames and mpv drops the chain.
    func resetDeinterlace(_ handle: OpaquePointer) {
        if isDeinterlaceFilterOn {
            isDeinterlaceFilterOn = false
            commandSync(handle, ["set", "vf", ""])
        }
        if let hwdec = VideoDeinterlace.hwdecBeforeLoad(
            requested: getStringProperty(handle: handle, name: "hwdec"),
            configured: configuredHwdec
        ) {
            commandSync(handle, ["set", "hwdec", hwdec])
        }
    }

    /// Deinterlaces SD only (see `VideoDeinterlace`). Compares with what mpv runs now
    /// (`hwdec-current`), since the switches reconfigure and land here again.
    func updateDeinterlace() {
        guard let handle = mpv else { return }
        var height: Int64 = 0
        guard getProperty(handle: handle, name: "video-params/h", format: MPV_FORMAT_INT64, value: &height) >= 0
        else { return }

        let plan = VideoDeinterlace.plan(
            height: Int(height),
            configured: configuredHwdec,
            active: getStringProperty(handle: handle, name: "hwdec-current")
        )
        let switchDecoder = {
            guard let hwdec = plan.hwdec else { return }
            Logger.shared.log("Deinterlace decoder \(hwdec) at \(height) lines", type: "Info")
            self.commandSync(handle, ["set", "hwdec", hwdec])
        }
        // The filter must never see a VideoToolbox frame: on, decoder first; off, filter first.
        if plan.filterOn { switchDecoder() }
        if plan.filterOn != isDeinterlaceFilterOn {
            isDeinterlaceFilterOn = plan.filterOn
            Logger.shared.log("Deinterlace \(plan.filterOn ? "on" : "off") at \(height) lines", type: "Info")
            commandSync(handle, ["set", "vf", plan.filterOn ? VideoDeinterlace.filter : ""])
        }
        if !plan.filterOn { switchDecoder() }
    }
}
