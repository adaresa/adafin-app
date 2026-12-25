import Foundation
import MPVKit

// mpv client calls: the work queue, properties, commands and C-string plumbing.
extension MPVLayerRenderer {
    var isOnQueue: Bool {
        DispatchQueue.getSpecific(key: Self.queueKey) == true
    }

    /// Runs `work` on the mpv queue, never blocking the caller: a blocking mpv call from main
    /// during vo_create deadlocks main, core and vo (see mpv-on-apple). Inline when already there.
    func onQueue(_ work: @escaping () -> Void) {
        if isOnQueue { work() } else { queue.async(execute: work) }
    }

    func setProperty(name: String, value: String) {
        onQueue { [weak self] in
            guard let self, let handle = self.mpv else { return }
            let status = mpv_set_property_string(handle, name, value)
            if status < 0 {
                // The headers carry the token, and this log can be exported.
                let shown = name == "http-header-fields" ? name : "\(name)=\(value)"
                Logger.shared.log("Failed to set property \(shown) (\(status))", type: "Warn")
            }
        }
    }

    /// One command per header: set as a property, a value holding a comma is split in two.
    func updateHTTPHeaders(_ headers: [String: String]?, on handle: OpaquePointer) {
        // Properties survive a loadfile: the next item must not get these credentials.
        commandSync(handle, ["no-osd", "change-list", "http-header-fields", "clr", ""])
        for (name, value) in headers ?? [:] {
            let header = "\(name): \(value)"
            let status = commandSync(handle, ["no-osd", "change-list", "http-header-fields", "append", header])
            if status < 0 {
                // Never the value: it can carry the token, and this log can be exported.
                Logger.shared.log("Failed to add the \(name) header (\(status))", type: "Warn")
            }
        }
    }

    func observeProperties() {
        guard let handle = mpv else { return }
        let properties: [(String, mpv_format)] = [
            ("duration", MPV_FORMAT_DOUBLE),
            ("time-pos", MPV_FORMAT_DOUBLE),
            ("pause", MPV_FORMAT_FLAG),
            ("track-list/count", MPV_FORMAT_INT64),
            ("sub-ass-extradata", MPV_FORMAT_STRING),
            ("sid", MPV_FORMAT_STRING),
            ("paused-for-cache", MPV_FORMAT_FLAG),
            ("demuxer-cache-duration", MPV_FORMAT_DOUBLE)
        ]
        #if os(iOS)
        mpv_observe_property(handle, 0, "hwdec-current", MPV_FORMAT_STRING)
        #endif
        for (name, format) in properties {
            mpv_observe_property(handle, 0, name, format)
        }
    }

    func apply(commands: [[String]], on handle: OpaquePointer) {
        for command in commands {
            guard !command.isEmpty else { continue }
            self.command(handle, command)
        }
    }

    @discardableResult
    func command(_ handle: OpaquePointer, _ args: [String], replyUserdata: UInt64 = 0) -> Int32 {
        guard !args.isEmpty else { return -1 }
        return withCStringArray(args) { pointer in
            mpv_command_async(handle, replyUserdata, pointer)
        }
    }

    @discardableResult
    func commandSync(_ handle: OpaquePointer, _ args: [String]) -> Int32 {
        guard !args.isEmpty else { return -1 }
        return withCStringArray(args) { pointer in
            mpv_command(handle, pointer)
        }
    }

    /// Sends "quit" and drains events. Static so stop()'s block never captures self.
    static func quitAndDrain(_ handle: OpaquePointer) {
        "quit".withCString { quit in
            var args: [UnsafePointer<CChar>?] = [quit, nil]
            args.withUnsafeMutableBufferPointer { buffer in
                _ = mpv_command(handle, buffer.baseAddress)
            }
        }
        var drainCount = 0
        let maxDrain = 100
        while drainCount < maxDrain, let event = mpv_wait_event(handle, 0.1)?.pointee {
            if event.event_id == MPV_EVENT_NONE || event.event_id == MPV_EVENT_SHUTDOWN {
                break
            }
            drainCount += 1
        }
    }

    func checkError(_ status: CInt) {
        if status < 0 {
            Logger.shared.log("MPV API error: \(String(cString: mpv_error_string(status)))", type: "Error")
        }
    }

    func getStringProperty(handle: OpaquePointer, name: String) -> String? {
        var result: String?
        if let cString = mpv_get_property_string(handle, name) {
            result = String(cString: cString)
            mpv_free(cString)
        }
        return result
    }

    @discardableResult
    func getProperty<T>(handle: OpaquePointer, name: String, format: mpv_format, value: inout T) -> Int32 {
        return withUnsafeMutablePointer(to: &value) { mutablePointer in
            return mpv_get_property(handle, name, format, mutablePointer)
        }
    }

    @inline(__always)
    func withCStringArray<R>(_ args: [String], body: (UnsafeMutablePointer<UnsafePointer<CChar>?>?) -> R) -> R {
        var cStrings = [UnsafeMutablePointer<CChar>?]()
        cStrings.reserveCapacity(args.count + 1)
        for s in args {
            cStrings.append(strdup(s))
        }
        cStrings.append(nil)
        defer {
            for ptr in cStrings where ptr != nil {
                free(ptr)
            }
        }
        
        return cStrings.withUnsafeMutableBufferPointer { buffer in
            return buffer.baseAddress!.withMemoryRebound(to: UnsafePointer<CChar>?.self, capacity: buffer.count) { rebound in
                return body(UnsafeMutablePointer(mutating: rebound))
            }
        }
    }

    /// The `playlist_entry_id` field of a loadfile result.
    static func playlistEntryId(in result: mpv_node) -> Int64? {
        guard result.format == MPV_FORMAT_NODE_MAP, let fields = result.u.list?.pointee else { return nil }
        for index in 0..<Int(fields.num) where fields.keys[index].map({ String(cString: $0) }) == "playlist_entry_id" {
            let value = fields.values[index]
            return value.format == MPV_FORMAT_INT64 ? value.u.int64 : nil
        }
        return nil
    }
}
