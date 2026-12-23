import Foundation

/// When the iOS player runs a deinterlacing filter. The avfoundation output draws decoder frames as they
/// are, so mpv's `deinterlace` does nothing here. The filter needs software frames, which VideoToolbox only
/// gives through its copying mode, cheap at SD and costly at 4K or HDR: only SD takes it. Progressive
/// frames pass unchanged.
enum VideoDeinterlace {
    /// The tallest picture, in lines, that gets the filter. 576 is PAL.
    static let maxHeight = 576

    /// Keeps frames that are not flagged interlaced as they are.
    static let filter = "lavfi=[bwdif=mode=send_frame:deint=interlaced]"

    static let zeroCopyHwdec = "videotoolbox"

    /// The decoder mode that lets software filters see VideoToolbox frames.
    static let copyHwdec = "videotoolbox-copy"

    static func isEligible(height: Int) -> Bool {
        height > 0 && height <= maxHeight
    }

    struct Plan: Equatable {
        var filterOn: Bool
        /// The decoder mode to switch to, or nil to leave the decoder alone.
        var hwdec: String?
    }

    /// What to do for a picture of this height. `configured` is the decoder asked for, `active` the one in
    /// use (`hwdec-current`): they differ when mpv fell back to software, which needs no switch.
    static func plan(height: Int, configured: String, active: String?) -> Plan {
        let eligible = isEligible(height: height)
        // The filter does not depend on the decoder: software frames work as they are.
        var plan = Plan(filterOn: eligible, hwdec: nil)
        // Only VideoToolbox needs to switch between zero-copy and copying.
        guard configured == zeroCopyHwdec else { return plan }

        if eligible, active == zeroCopyHwdec {
            plan.hwdec = copyHwdec
        } else if !eligible, active == copyHwdec {
            plan.hwdec = zeroCopyHwdec
        }
        return plan
    }

    /// The decoder mode to put back after a decoder reset: the filter must not meet zero-copy frames.
    static func hwdecAfterReset(filterOn: Bool, configured: String) -> String {
        filterOn && configured == zeroCopyHwdec ? copyHwdec : configured
    }

    /// The decoder mode to restore before a new file loads, or nil. `requested` is the `hwdec` property: only
    /// the copying mode this filter asked for is undone, and `plan` decides again for the next file.
    static func hwdecBeforeLoad(requested: String?, configured: String) -> String? {
        requested == copyHwdec ? configured : nil
    }
}
