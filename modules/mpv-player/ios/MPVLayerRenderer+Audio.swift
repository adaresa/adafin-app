import AVFoundation
import MPVKit

// Audio filters and the audio route log.
extension MPVLayerRenderer {
    /// Logs the output route, for silent-audio reports. Off main on its own queue: each getter
    /// can block on the audio server (see ios-audio-session).
    func logAudioRoute(_ reason: String) {
        Self.audioRouteLogQueue.async {
            let session = AVAudioSession.sharedInstance()
            let outputs = session.currentRoute.outputs.map { port -> String in
                let channels = port.channels ?? []
                let labels = channels.map { String($0.channelLabel) }.joined(separator: ",")
                return "\(port.portType.rawValue)(\(channels.count)ch labels=[\(labels)])"
            }
            Logger.shared.log(
                "Audio route (\(reason)): outputs=\(outputs.joined(separator: " + ")) "
                    + "outputChannels=\(session.outputNumberOfChannels) "
                    + "maxChannels=\(session.maximumOutputNumberOfChannels) "
                    + "sampleRate=\(Int(session.sampleRate)) "
                    + "outputLatency=\(Int(session.outputLatency * 1000))ms",
                type: "Info"
            )
        }
    }

    /// Serial, so the route lines keep the order they were requested in.
    static let audioRouteLogQueue = DispatchQueue(label: "mpv.audio-route-log", qos: .utility)

    func setAudioDelay(_ seconds: Double) {
        setProperty(name: "audio-delay", value: String(seconds))
    }

    func setVolumeBoost(_ percent: Int) {
        // volume-max defaults to 130, which would clamp 150 and 200.
        setProperty(name: "volume-max", value: "200")
        setProperty(name: "volume", value: String(percent))
    }

    /// Dialogue boost: cut the rumble, lift the consonants. An EQ because MPVKit's FFmpeg has
    /// no compressor filters.
    func setDialogueBoost(_ enabled: Bool) {
        if enabled {
            setProperty(
                name: "af",
                value: "lavfi=[equalizer=f=100:t=q:w=1.2:g=-6,equalizer=f=2800:t=q:w=1.2:g=5]"
            )
        } else {
            setProperty(name: "af", value: "")
        }
    }

    /// "auto-safe" is mpv's default layout.
    func setMonoDownmix(_ enabled: Bool) {
        setProperty(name: "audio-channels", value: enabled ? "mono" : "auto-safe")
    }
}
