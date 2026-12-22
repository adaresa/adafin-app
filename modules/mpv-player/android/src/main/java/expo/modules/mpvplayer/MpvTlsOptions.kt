package expo.modules.mpvplayer

/**
 * Has mpv check https certificates; off, its default, it plays from a server with any certificate.
 * Set on every handle before initialize(). There is no setting to turn it off: a server the app
 * does not trust refuses the app's own requests too.
 */
internal fun checkMpvCertificates(setOption: (name: String, value: String) -> Int, warn: (String) -> Unit) {
    val result = setOption("tls-verify", "yes")
    if (result < 0) warn("mpv refused to check https certificates (error $result)")
}

/** Names the CAs to check against (see [MpvTrustAnchors]); without them every https stream fails. */
internal fun trustMpvCas(caFile: String?, setOption: (name: String, value: String) -> Int, warn: (String) -> Unit) {
    if (caFile == null) return
    val result = setOption("tls-ca-file", caFile)
    if (result < 0) warn("mpv refused the CA file (error $result), https streams will not open")
}
