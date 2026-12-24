import AVFoundation
import MPVKit

// Subtitle fonts, layout under zoom, and subtitle styling.
extension MPVLayerRenderer {
    // MARK: - Subtitle Fonts

    /// Links the bundled Noto faces into libass' font slots that do not go through CoreText,
    /// whose fallback fails in the sandbox (CJK tofu; see mpv-on-apple).
    func setupSubtitleFonts(_ handle: OpaquePointer) {
        guard let configDir = Self.mpvConfigDirectory() else { return }

        let fm = FileManager.default
        let fontsDir = configDir.appendingPathComponent("fonts", isDirectory: true)
        do {
            try fm.createDirectory(at: fontsDir, withIntermediateDirectories: true)
        } catch {
            Logger.shared.log(
                "Could not prepare subtitle font directory: \(error.localizedDescription)",
                type: "Warn"
            )
            return
        }

        // Links, not 17 MB of copies; refreshed when an update moves the bundle.
        for name in Self.subtitleFontResources {
            Self.linkFont(named: name, at: fontsDir.appendingPathComponent(name))
        }
        Self.linkFont(
            named: Self.subtitleFallbackFontResource,
            at: configDir.appendingPathComponent("subfont.ttf")
        )

        checkError(mpv_set_option_string(handle, "config", "yes"))
        checkError(mpv_set_option_string(handle, "config-dir", configDir.path))
        checkError(mpv_set_option_string(handle, "sub-font", Self.subtitleFontFamily))
    }

    /// Faces that go into libass' font DB (`<config-dir>/fonts`).
    static let subtitleFontResources = [
        "NotoSans-Regular.ttf",
        "NotoSansArabic-Regular.ttf",
        "NotoSansHebrew-Regular.ttf",
    ]

    /// Face linked to `<config-dir>/subfont.ttf`, libass' unconditional last resort.
    static let subtitleFallbackFontResource = "NotoSansCJKsc-Regular.otf"

    /// Family name of `NotoSans-Regular.ttf`, used as `--sub-font`.
    static let subtitleFontFamily = "Noto Sans"

    /// mpv `sub-font` for a font setting. "System" is the bundled face: an empty one is the tofu path.
    static func mpvSubtitleFont(_ font: String) -> String {
        switch font {
        case "System":
            return subtitleFontFamily
        case "sans-serif":
            return "Helvetica"
        case "serif":
            return "Georgia"
        case "monospace":
            return "Menlo"
        case "opendyslexic":
            return "OpenDyslexic"
        default:
            return font
        }
    }

    /// Writable, backup-excluded directory handed to mpv as `--config-dir`.
    static func mpvConfigDirectory() -> URL? {
        let fm = FileManager.default
        do {
            let root = try fm.url(
                for: .cachesDirectory,
                in: .userDomainMask,
                appropriateFor: nil,
                create: true
            )
            let dir = root.appendingPathComponent("mpv", isDirectory: true)
            try fm.createDirectory(at: dir, withIntermediateDirectories: true)
            return dir
        } catch {
            Logger.shared.log(
                "Could not prepare mpv cache directory: \(error.localizedDescription)",
                type: "Warn"
            )
            return nil
        }
    }

    /// Links an immutable bundled font into mpv's isolated font directory.
    static func linkFont(named resource: String, at destination: URL) {
        let fm = FileManager.default
        let name = (resource as NSString).deletingPathExtension
        let ext = (resource as NSString).pathExtension

        guard let source = Bundle.main.url(forResource: name, withExtension: ext) else {
            Logger.shared.log("Bundled subtitle font \(resource) is missing", type: "Warn")
            return
        }

        let currentTarget = try? fm.destinationOfSymbolicLink(atPath: destination.path)
        if let currentTarget,
            URL(fileURLWithPath: currentTarget).standardizedFileURL
                == source.standardizedFileURL
        {
            return
        }

        do {
            if currentTarget != nil || fm.fileExists(atPath: destination.path) {
                try fm.removeItem(at: destination)
            }
            try fm.createSymbolicLink(at: destination, withDestinationURL: source)
        } catch {
            Logger.shared.log(
                "Could not link subtitle font \(resource): \(error.localizedDescription)",
                type: "Warn"
            )
        }
    }

    #if os(iOS)
    /// SpringBoard can leave mpv's OSD stale even when video resumes.
    func restoreSubtitlesAfterForeground() {
        guard isRunning, !isStopping, let expectedHandle = mpv else { return }
        syncSubtitleLayerFrame()
        queue.async { [weak self] in
            guard let self, self.mpv == expectedHandle, !self.isStopping else { return }
            var sid: Int64 = 0
            guard self.getProperty(
                handle: expectedHandle, name: "sid", format: MPV_FORMAT_INT64, value: &sid) >= 0,
                sid > 0
            else { return }
            self.commandSync(expectedHandle, ["set", "sub-visibility", "no"])
            if self.subtitlesHidden { return }
            self.commandSync(expectedHandle, ["set", "sub-visibility", "yes"])
        }
    }
    #endif

    /// Lays subtitles into the clipping viewport, which can be smaller than the zoomed layer;
    /// MPVKit restores the overlay's own frame on redraw.
    func syncSubtitleLayerFrame() {
        let canvas = displayLayer.bounds.size
        let viewport = displayLayer.superlayer?.bounds.size ?? canvas
        let fill = displayLayer.videoGravity == .resizeAspectFill
        onQueue { [weak self] in
            guard let self else { return }
            self.subtitleCanvas = canvas
            self.subtitleViewport = viewport
            self.subtitleFill = fill
            self.applySubtitleLayout()
        }
    }

    func applySubtitleLayout() {
        guard let handle = mpv else { return }
        var canvas = subtitleCanvas
        var reference = subtitleViewport
        if Self.compositesSubtitles {
            // A composited OSD follows the video's fit or fill; an overlay is already layer-sized.
            var width: Int64 = 0
            var height: Int64 = 0
            _ = getProperty(handle: handle, name: "video-out-params/w", format: MPV_FORMAT_INT64, value: &width)
            _ = getProperty(handle: handle, name: "video-out-params/h", format: MPV_FORMAT_INT64, value: &height)
            guard width > 0, height > 0 else { return }
            let w = CGFloat(width), h = CGFloat(height)
            let fit = min(subtitleCanvas.width / w, subtitleCanvas.height / h)
            let fill = max(subtitleCanvas.width / w, subtitleCanvas.height / h)
            reference = CGSize(width: w * fit, height: h * fit)
            let zoom = subtitleFill ? fill : fit
            canvas = CGSize(width: w * zoom, height: h * zoom)
        }
        var sid: Int64 = -1
        _ = getProperty(handle: handle, name: "sid", format: MPV_FORMAT_INT64, value: &sid)
        let codec = sid >= 0 ? subtitleCodec(handle: handle, trackId: sid) : nil
        var style = subtitleStyle.drawing(codec: codec)
        style.position = style.raised(
            by: subtitleClearance, canvasHeight: canvas.height, viewportHeight: subtitleViewport.height
        )
        let layout = style.fitting(canvas: canvas, viewport: subtitleViewport, reference: reference)
        setProperty(name: "sub-scale", value: String(layout.scale))
        setProperty(name: "sub-pos", value: String(layout.position))
        setProperty(name: "sub-margin-x", value: String(Int(layout.marginX.rounded())))
        setProperty(name: "sub-margin-y", value: String(Int(layout.marginY.rounded())))
        // The lift is left out below: a new override reloads the decoder.
        // ASS ignores sub-margin-x/y: override only its style margins, in PlayRes coordinates.
        let metadata = getStringProperty(handle: handle, name: "sub-ass-extradata")
        if metadata != subtitleASSMetadata {
            subtitleASSMetadata = metadata
            subtitleASSLayout = metadata.flatMap { ASSSubtitleLayout(extradata: $0) }
        }
        let marginOverrides = subtitleASSLayout?.overrides(
            canvas: canvas, viewport: subtitleViewport, reference: reference,
            position: subtitleStyle.position
        ) ?? []
        let isASS = codec == "ass" || codec == "ssa"
        let overrides = (isASS ? ["Encoding=-1"] : []) + marginOverrides
        guard overrides != subtitleASSOverrides else { return }
        // Setting it reloads the decoder, hence the dedupe; a node array keeps commas in style names.
        let strings = overrides.map { strdup($0)! }
        defer { strings.forEach { free($0) } }
        var nodes = strings.map { string -> mpv_node in
            var node = mpv_node()
            node.format = MPV_FORMAT_STRING
            node.u.string = string
            return node
        }
        let status = nodes.withUnsafeMutableBufferPointer { buffer -> Int32 in
            var list = mpv_node_list(num: Int32(buffer.count), values: buffer.baseAddress, keys: nil)
            return withUnsafeMutablePointer(to: &list) { listPointer in
                var node = mpv_node()
                node.format = MPV_FORMAT_NODE_ARRAY
                node.u.list = listPointer
                return mpv_set_property(handle, "sub-ass-style-overrides", MPV_FORMAT_NODE, &node)
            }
        }
        if status >= 0 { subtitleASSOverrides = overrides }
    }

    func refreshSubtitleLayout() {
        onQueue { [weak self] in self?.applySubtitleLayout() }
    }

    func subtitleCodec(handle: OpaquePointer, trackId: Int64) -> String? {
        var trackCount: Int64 = 0
        getProperty(handle: handle, name: "track-list/count", format: MPV_FORMAT_INT64, value: &trackCount)
        for i in 0..<trackCount {
            guard getStringProperty(handle: handle, name: "track-list/\(i)/type") == "sub" else { continue }
            var id: Int64 = 0
            guard getProperty(handle: handle, name: "track-list/\(i)/id", format: MPV_FORMAT_INT64, value: &id) >= 0,
                  id == trackId else { continue }
            return getStringProperty(handle: handle, name: "track-list/\(i)/codec")
        }
        return nil
    }

    // MARK: - Subtitle Positioning

    func setSubtitlePosition(_ position: Int) {
        onQueue { [weak self] in
            self?.subtitleStyle.position = Double(position)
            self?.applySubtitleLayout()
        }
    }

    func setSubtitleClearance(_ points: CGFloat) {
        onQueue { [weak self] in
            guard let self, self.subtitleClearance != points else { return }
            self.subtitleClearance = points
            self.applySubtitleLayout()
        }
    }

    func setSubtitlesHidden(_ hidden: Bool) {
        onQueue { [weak self] in
            guard let self, self.subtitlesHidden != hidden else { return }
            self.subtitlesHidden = hidden
            self.setProperty(name: "sub-visibility", value: hidden ? "no" : "yes")
        }
    }

    func setSubtitleScale(_ scale: Double) {
        onQueue { [weak self] in
            self?.subtitleStyle.scale = scale
            self?.applySubtitleLayout()
        }
    }

    func setSubtitleDelay(_ seconds: Double) {
        setProperty(name: "sub-delay", value: String(seconds))
    }

    func setSubtitleMarginY(_ margin: Int) {
        onQueue { [weak self] in
            self?.subtitleStyle.marginY = Double(margin)
            self?.applySubtitleLayout()
        }
    }

    func setSubtitleAlignX(_ alignment: String) {
        setProperty(name: "sub-align-x", value: alignment)
    }

    func setSubtitleAlignY(_ alignment: String) {
        onQueue { [weak self] in
            self?.subtitleStyle.alignmentY = alignment
            self?.setProperty(name: "sub-align-y", value: alignment)
            self?.applySubtitleLayout()
        }
    }

    func setSubtitleStyle(config: [String: Any]) {
        let isDyslexic = (config["font"] as? String) == "opendyslexic"

        if let fontSize = config["fontSize"] as? Int {
            let size = isDyslexic ? fontSize + 20 : fontSize
            setProperty(name: "sub-font-size", value: String(size))
        } else if let fontSizeDouble = config["fontSize"] as? Double {
            let size = isDyslexic ? Int(fontSizeDouble) + 20 : Int(fontSizeDouble)
            setProperty(name: "sub-font-size", value: String(size))
        }

        if let color = config["color"] as? String {
            setProperty(name: "sub-color", value: color)
        }

        if let font = config["font"] as? String {
            setProperty(name: "sub-font", value: Self.mpvSubtitleFont(font))
        }

        if let background = config["background"] as? String {
            if background.isEmpty {
                setProperty(name: "sub-border-style", value: "outline-and-shadow")
                setProperty(name: "sub-shadow-offset", value: "1")
                setProperty(name: "sub-border-size", value: "3")
            } else {
                setProperty(name: "sub-back-color", value: background)
                setProperty(name: "sub-border-style", value: "background-box")
                let padding: Int
                if let pInt = config["backgroundPadding"] as? Int {
                    padding = pInt
                } else if let pDouble = config["backgroundPadding"] as? Double {
                    padding = Int(pDouble)
                } else {
                    padding = 12
                }
                let finalPadding = isDyslexic ? padding / 2 : padding
                setProperty(name: "sub-shadow-offset", value: String(finalPadding))
                setProperty(name: "sub-border-size", value: "0")
            }
        }
    }

    func setSubtitleFontSize(_ size: Int) {
        setProperty(name: "sub-font-size", value: String(size))
    }

    func setSubtitleBackgroundColor(_ color: String) {
        setProperty(name: "sub-back-color", value: color)
    }

    func setSubtitleBorderStyle(_ style: String) {
        setProperty(name: "sub-border-style", value: style)
    }

    func setSubtitleAssOverride(_ mode: String) {
        setProperty(name: "sub-ass-override", value: mode == "no" ? "scale" : mode)
    }
}
