import Foundation
import MPVKit

// Certificates of the servers mpv reads from (see `MpvTls`). All on the mpv queue.
extension MPVLayerRenderer {
    /// Sets the certificate check for `url`; false when its server is not trusted. Blocks for a handshake the
    /// first time.
    func prepareTls(for url: URL, on handle: OpaquePointer) -> Bool {
        let caFile = MpvTrustAnchors.shared.caFile(for: url)
        if caFile == nil, MpvTls.server(of: url) != nil { return false }
        return applyTls(for: url, caFile: caFile, on: handle)
    }

    /// Loads the latest file once more when its server, or one it redirects to, now shows a CA mpv did not
    /// have. True when it did.
    func retryLoadWithNewCAs() -> Bool {
        guard canRetryWithNewCAs, !isReadyToSeek, !isLoadPending, let handle = mpv, let source = latestLoadSource
        else { return false }
        canRetryWithNewCAs = false
        let caFile = MpvTrustAnchors.shared.caFile(followingRedirectsOf: source.url, headers: source.headers)
        // Closed meanwhile: nothing is left to retry, or to report to.
        guard mpv == handle else { return true }
        guard let caFile, applyTls(for: source.url, caFile: caFile, on: handle) else { return false }
        Logger.shared.log("Trying the stream again with its server's new CAs", type: "Info")
        loadFile(source.url, on: handle, loadGeneration: latestLoadGeneration)
        return true
    }

    /// Sync, to keep the order. A subtitle can live on another server than the video. The check of an http
    /// or local one stays as the video left it.
    func addSubtitle(_ address: String, flag: String, on handle: OpaquePointer) {
        guard let url = URL(string: address), MpvTls.server(of: url) != nil else {
            commandSync(handle, ["sub-add", address, flag])
            return
        }
        let trusted = prepareTls(for: url, on: handle)
        guard mpv == handle else { return }
        guard trusted else {
            Logger.shared.log("Subtitle skipped: \(MpvTls.notTrusted)", type: "Warn")
            return
        }
        guard commandSync(handle, ["sub-add", address, flag]) < 0,
              let caFile = MpvTrustAnchors.shared.caFile(followingRedirectsOf: url, headers: latestLoadSource?.headers),
              mpv == handle, applyTls(for: url, caFile: caFile, on: handle)
        else { return }
        commandSync(handle, ["sub-add", address, flag])
    }

    private func applyTls(for url: URL, caFile: String?, on handle: OpaquePointer) -> Bool {
        MpvTls.apply(to: url, caFile: caFile) { name, value in
            let status = mpv_set_property_string(handle, name, value)
            if status < 0 { Logger.shared.log("mpv refused \(name) (\(status))", type: "Error") }
            return status
        }
    }
}
