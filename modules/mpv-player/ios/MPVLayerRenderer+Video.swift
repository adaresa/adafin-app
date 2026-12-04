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
                    self.performDecoderReset()
                }
            }
        }
    }

    /// Bounded per file: a codec with no hardware decoder (AV1 on Apple TV) fails every retry,
    /// which hangs; after the last one mpv stays on software decoding.
    func performDecoderReset() {
        guard let handle = mpv else { return }

        let attempt = decoderResetCount + 1
        guard attempt <= Self.maxDecoderResets else {
            Logger.shared.log(
                "Display layer failed again after \(Self.maxDecoderResets) decoder resets; staying on software decoding",
                type: "Warn"
            )
            return
        }
        decoderResetCount = attempt

        print("🔧 Resetting decoder (\(attempt)/\(Self.maxDecoderResets)): status=\(displayLayer.status.rawValue), requiresFlush=\(displayLayer.requiresFlushToResumeDecoding)")
        commandSync(handle, ["set", "hwdec", "no"])

        if attempt < Self.maxDecoderResets {
            commandSync(handle, ["set", "hwdec", configuredHwdec])
        }
    }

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
