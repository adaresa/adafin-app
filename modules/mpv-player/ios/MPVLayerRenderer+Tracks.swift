import Foundation
import MPVKit

// Track lists and selection, and the technical info snapshot.
extension MPVLayerRenderer {
    // MARK: - Subtitle Controls

    /// Completes on the mpv queue: the reads block (see onQueue).
    func getSubtitleTracks(completion: @escaping ([[String: Any]]) -> Void) {
        onQueue { [weak self] in
            completion(self?.getSubtitleTracksOnQueue() ?? [])
        }
    }

    func getSubtitleTracksOnQueue() -> [[String: Any]] {
        guard let handle = mpv else {
            Logger.shared.log("getSubtitleTracks: mpv handle is nil", type: "Warn")
            return []
        }
        var tracks: [[String: Any]] = []
        
        var trackCount: Int64 = 0
        getProperty(handle: handle, name: "track-list/count", format: MPV_FORMAT_INT64, value: &trackCount)
        
        for i in 0..<trackCount {
            guard let trackType = getStringProperty(handle: handle, name: "track-list/\(i)/type"),
                  trackType == "sub" else { continue }
            
            var trackId: Int64 = 0
            guard getProperty(handle: handle, name: "track-list/\(i)/id", format: MPV_FORMAT_INT64, value: &trackId) >= 0 else { continue }

            var track: [String: Any] = ["id": Int(trackId)]
            
            if let title = getStringProperty(handle: handle, name: "track-list/\(i)/title") {
                track["title"] = title
            }
            
            if let lang = getStringProperty(handle: handle, name: "track-list/\(i)/lang") {
                track["lang"] = lang
            }

            if let codec = getStringProperty(handle: handle, name: "track-list/\(i)/codec") {
                track["codec"] = codec
            }

            // Identity for the JS resolver (see track-selection); ff-index is diagnostic only.
            var external: Int32 = 0
            getProperty(handle: handle, name: "track-list/\(i)/external", format: MPV_FORMAT_FLAG, value: &external)
            track["external"] = external != 0

            if let extFilename = getStringProperty(handle: handle, name: "track-list/\(i)/external-filename") {
                track["externalFilename"] = extFilename
            }

            var ffIndex: Int64 = 0
            if getProperty(handle: handle, name: "track-list/\(i)/ff-index", format: MPV_FORMAT_INT64, value: &ffIndex) >= 0 {
                track["ffIndex"] = Int(ffIndex)
            }

            var selected: Int32 = 0
            getProperty(handle: handle, name: "track-list/\(i)/selected", format: MPV_FORMAT_FLAG, value: &selected)
            track["selected"] = selected != 0

            Logger.shared.log("getSubtitleTracks: found sub track id=\(trackId), title=\(track["title"] ?? "none"), lang=\(track["lang"] ?? "none"), external=\(external != 0)", type: "Info")
            tracks.append(track)
        }
        
        Logger.shared.log("getSubtitleTracks: returning \(tracks.count) subtitle tracks", type: "Info")
        return tracks
    }

    func setSubtitleTrack(_ trackId: Int) {
        Logger.shared.log("setSubtitleTrack: setting sid to \(trackId)", type: "Info")
        guard mpv != nil else {
            Logger.shared.log("setSubtitleTrack: mpv handle is nil!", type: "Error")
            return
        }
        
        if trackId < 0 {
            setProperty(name: "sid", value: "no")
        } else {
            setProperty(name: "sid", value: String(trackId))
        }
        refreshSubtitleLayout()
    }

    func disableSubtitles() {
        setProperty(name: "sid", value: "no")
        refreshSubtitleLayout()
    }

    func getCurrentSubtitleTrack(completion: @escaping (Int) -> Void) {
        onQueue { [weak self] in
            guard let self, let handle = self.mpv else { return completion(0) }
            var sid: Int64 = 0
            self.getProperty(handle: handle, name: "sid", format: MPV_FORMAT_INT64, value: &sid)
            completion(Int(sid))
        }
    }

    func addSubtitleFile(url: String, select: Bool = true) {
        let flag = select ? "select" : "cached"
        onQueue { [weak self] in
            guard let self, let handle = self.mpv else { return }
            self.commandSync(handle, ["sub-add", url, flag])
            guard select else { return }
            self.applySubtitleLayout()
        }
    }

    // MARK: - Audio Track Controls

    /// Completes on the mpv queue.
    func getAudioTracks(completion: @escaping ([[String: Any]]) -> Void) {
        onQueue { [weak self] in
            completion(self?.getAudioTracksOnQueue() ?? [])
        }
    }

    func getAudioTracksOnQueue() -> [[String: Any]] {
        guard let handle = mpv else {
            Logger.shared.log("getAudioTracks: mpv handle is nil", type: "Warn")
            return []
        }
        var tracks: [[String: Any]] = []
        
        var trackCount: Int64 = 0
        getProperty(handle: handle, name: "track-list/count", format: MPV_FORMAT_INT64, value: &trackCount)
        
        for i in 0..<trackCount {
            guard let trackType = getStringProperty(handle: handle, name: "track-list/\(i)/type"),
                  trackType == "audio" else { continue }
            
            var trackId: Int64 = 0
            guard getProperty(handle: handle, name: "track-list/\(i)/id", format: MPV_FORMAT_INT64, value: &trackId) >= 0 else { continue }

            var track: [String: Any] = ["id": Int(trackId)]
            
            if let title = getStringProperty(handle: handle, name: "track-list/\(i)/title") {
                track["title"] = title
            }
            
            if let lang = getStringProperty(handle: handle, name: "track-list/\(i)/lang") {
                track["lang"] = lang
            }
            
            if let codec = getStringProperty(handle: handle, name: "track-list/\(i)/codec") {
                track["codec"] = codec
            }
            
            var channels: Int64 = 0
            getProperty(handle: handle, name: "track-list/\(i)/audio-channels", format: MPV_FORMAT_INT64, value: &channels)
            if channels > 0 {
                track["channels"] = Int(channels)
            }
            
            var selected: Int32 = 0
            getProperty(handle: handle, name: "track-list/\(i)/selected", format: MPV_FORMAT_FLAG, value: &selected)
            track["selected"] = selected != 0
            
            Logger.shared.log("getAudioTracks: found audio track id=\(trackId), title=\(track["title"] ?? "none"), lang=\(track["lang"] ?? "none")", type: "Info")
            tracks.append(track)
        }
        
        Logger.shared.log("getAudioTracks: returning \(tracks.count) audio tracks", type: "Info")
        return tracks
    }

    func setAudioTrack(_ trackId: Int) {
        guard mpv != nil else {
            Logger.shared.log("setAudioTrack: mpv handle is nil", type: "Warn")
            return
        }
        Logger.shared.log("setAudioTrack: setting aid to \(trackId)", type: "Info")
        setProperty(name: "aid", value: String(trackId))
    }

    func getCurrentAudioTrack(completion: @escaping (Int) -> Void) {
        onQueue { [weak self] in
            guard let self, let handle = self.mpv else { return completion(0) }
            var aid: Int64 = 0
            self.getProperty(handle: handle, name: "aid", format: MPV_FORMAT_INT64, value: &aid)
            completion(Int(aid))
        }
    }

    // MARK: - Technical Info

    /// Completes on the mpv queue.
    func getTechnicalInfo(completion: @escaping ([String: Any]) -> Void) {
        onQueue { [weak self] in
            completion(self?.getTechnicalInfoOnQueue() ?? [:])
        }
    }

    func getTechnicalInfoOnQueue() -> [String: Any] {
        guard let handle = mpv else { return [:] }

        var info: [String: Any] = [:]

        var videoWidth: Int64 = 0
        var videoHeight: Int64 = 0
        if getProperty(handle: handle, name: "video-params/w", format: MPV_FORMAT_INT64, value: &videoWidth) >= 0 {
            info["videoWidth"] = Int(videoWidth)
        }
        if getProperty(handle: handle, name: "video-params/h", format: MPV_FORMAT_INT64, value: &videoHeight) >= 0 {
            info["videoHeight"] = Int(videoHeight)
        }

        if let videoCodec = getStringProperty(handle: handle, name: "video-format") {
            info["videoCodec"] = videoCodec
        }

        if let audioCodec = getStringProperty(handle: handle, name: "audio-codec-name") {
            info["audioCodec"] = audioCodec
        }

        var fps: Double = 0
        if getProperty(handle: handle, name: "container-fps", format: MPV_FORMAT_DOUBLE, value: &fps) >= 0 && fps > 0 {
            info["fps"] = fps
        }

        var videoBitrate: Int64 = 0
        if getProperty(handle: handle, name: "video-bitrate", format: MPV_FORMAT_INT64, value: &videoBitrate) >= 0 && videoBitrate > 0 {
            info["videoBitrate"] = Int(videoBitrate)
        }

        var audioBitrate: Int64 = 0
        if getProperty(handle: handle, name: "audio-bitrate", format: MPV_FORMAT_INT64, value: &audioBitrate) >= 0 && audioBitrate > 0 {
            info["audioBitrate"] = Int(audioBitrate)
        }

        var cacheSeconds: Double = 0
        if getProperty(handle: handle, name: "demuxer-cache-duration", format: MPV_FORMAT_DOUBLE, value: &cacheSeconds) >= 0 {
            info["cacheSeconds"] = cacheSeconds
        }

        // The configured limits, read back to confirm they took; bytes to MiB.
        var demuxerMaxBytes: Int64 = 0
        if getProperty(handle: handle, name: "demuxer-max-bytes", format: MPV_FORMAT_INT64, value: &demuxerMaxBytes) >= 0 {
            info["demuxerMaxBytes"] = Int(demuxerMaxBytes / (1024 * 1024))
        }
        var demuxerMaxBackBytes: Int64 = 0
        if getProperty(handle: handle, name: "demuxer-max-back-bytes", format: MPV_FORMAT_INT64, value: &demuxerMaxBackBytes) >= 0 {
            info["demuxerMaxBackBytes"] = Int(demuxerMaxBackBytes / (1024 * 1024))
        }
        var cacheSecsLimit: Double = 0
        if getProperty(handle: handle, name: "cache-secs", format: MPV_FORMAT_DOUBLE, value: &cacheSecsLimit) >= 0 {
            info["cacheSecsLimit"] = cacheSecsLimit
        }

        var droppedFrames: Int64 = 0
        if getProperty(handle: handle, name: "frame-drop-count", format: MPV_FORMAT_INT64, value: &droppedFrames) >= 0 {
            info["droppedFrames"] = Int(droppedFrames)
        }

        if let voDriver = getStringProperty(handle: handle, name: "vo") {
            info["voDriver"] = voDriver
        }

        if let hwdec = getStringProperty(handle: handle, name: "hwdec-current") {
            info["hwdec"] = hwdec
        }

        var estimatedVfFps: Double = 0
        if getProperty(handle: handle, name: "estimated-vf-fps", format: MPV_FORMAT_DOUBLE, value: &estimatedVfFps) >= 0 && estimatedVfFps > 0 {
            info["estimatedVfFps"] = estimatedVfFps
        }

        return info
    }
}
