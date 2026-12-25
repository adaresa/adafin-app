package expo.modules.mpvplayer

import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.mpvplayer.nativeplayer.DisplayModeSwitcher
import expo.modules.mpvplayer.nativeplayer.SyncPlayCommandRecord
import expo.modules.mpvplayer.nativeplayer.SyncPlayStateRecord
import expo.modules.mpvplayer.nativeplayer.engine.VideoLoadConfig

class MpvPlayerModule : Module() {
    private val displayMode = DisplayModeSwitcher { appContext.currentActivity }

    override fun definition() = ModuleDefinition {
        Name("MpvPlayer")

        Events("onChange")

        Function("hello") {
            "Hello from MPV Player! 👋"
        }

        AsyncFunction("setValueAsync") { value: String ->
            sendEvent("onChange", mapOf("value" to value))
        }

        // Whether Jellyfin may transcode *to* AV1: without a hardware decoder mpv decodes it on the CPU.
        Function("supportsAv1HardwareDecode") {
            hasHardwareAv1Decoder()
        }

        // Android TV: the display's mode follows the video's frame rate, for either engine.
        AsyncFunction("matchDisplayRefreshRate") { contentFrameRate: Double ->
            displayMode.matchContentFrameRate(contentFrameRate)
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("restoreDisplayRefreshRate") {
            displayMode.restore()
        }.runOnQueue(Queues.MAIN)

        View(MpvPlayerView::class) {
            Prop("source") { view: MpvPlayerView, source: Map<String, Any?>? ->
                videoLoadConfig(source)?.let(view::loadVideoFromProp)
            }

            // Typed loosely: Expo rejects the whole prop when a nested value (artworkHeaders) does not convert.
            Prop("nowPlayingMetadata") { view: MpvPlayerView, metadata: Map<String, Any?>? ->
                view.setNowPlayingMetadata(metadata)
            }

            // The media session and service, for the player screen only.
            Prop("backgroundPlayback") { view: MpvPlayerView, enabled: Boolean? ->
                view.setBackgroundPlayback(enabled == true)
            }

            // Live TV: no seek from the media session or the notification.
            Prop("liveStream") { view: MpvPlayerView, live: Boolean? ->
                view.setLiveStream(live == true)
            }

            // The user's skip settings, for the session's fast forward and rewind.
            Prop("sessionSkipSeconds") { view: MpvPlayerView, skip: Map<String, Any?>? ->
                view.setSessionSkipSeconds(
                    (skip?.get("forward") as? Number)?.toDouble(),
                    (skip?.get("backward") as? Number)?.toDouble(),
                )
            }

            // The SyncPlay group being followed, null when alone.
            Prop("syncPlay") { view: MpvPlayerView, state: SyncPlayStateRecord? ->
                view.updateSyncPlay(state)
            }

            // Answers once the command has run, or false when something newer replaced it.
            AsyncFunction("applySyncPlayCommand") { view: MpvPlayerView, command: SyncPlayCommandRecord, promise: Promise ->
                view.applySyncPlayCommand(command) { promise.resolve(it) }
            }

            AsyncFunction("cancelSyncPlayCommands") { view: MpvPlayerView ->
                view.cancelSyncPlayCommands()
            }

            // React applies no props in picture in picture: what a group's next video changes comes here.
            AsyncFunction("updateInPictureInPicture") { view: MpvPlayerView,
                                                        source: Map<String, Any?>?,
                                                        metadata: Map<String, Any?>?,
                                                        syncPlay: SyncPlayStateRecord? ->
                view.updateInPictureInPicture(videoLoadConfig(source), metadata, syncPlay)
            }

            AsyncFunction("setAudioDelay") { view: MpvPlayerView, seconds: Double ->
                view.setAudioDelay(seconds)
            }

            AsyncFunction("play") { view: MpvPlayerView ->
                view.play()
            }

            AsyncFunction("pause") { view: MpvPlayerView ->
                view.pause()
            }

            // Releases the decoder and the mpv handle off main; call before leaving the player screen.
            AsyncFunction("destroy") { view: MpvPlayerView ->
                view.destroy()
            }

            AsyncFunction("seekTo") { view: MpvPlayerView, position: Double ->
                view.seekTo(position)
            }

            AsyncFunction("seekBy") { view: MpvPlayerView, offset: Double ->
                view.seekBy(offset)
            }

            AsyncFunction("setSpeed") { view: MpvPlayerView, speed: Double ->
                view.setSpeed(speed)
            }

            AsyncFunction("setMute") { view: MpvPlayerView, muted: Boolean ->
                view.setMute(muted)
            }

            AsyncFunction("getSpeed") { view: MpvPlayerView, promise: Promise ->
                view.whenSettled { promise.resolve(view.getSpeed()) }
            }

            AsyncFunction("isPaused") { view: MpvPlayerView ->
                view.isPaused()
            }

            AsyncFunction("getCurrentPosition") { view: MpvPlayerView ->
                view.getCurrentPosition()
            }

            AsyncFunction("getDuration") { view: MpvPlayerView ->
                view.getDuration()
            }

            AsyncFunction("startPictureInPicture") { view: MpvPlayerView ->
                view.startPictureInPicture()
            }

            AsyncFunction("stopPictureInPicture") { view: MpvPlayerView ->
                view.stopPictureInPicture()
            }

            AsyncFunction("isPictureInPictureSupported") { view: MpvPlayerView ->
                view.isPictureInPictureSupported()
            }

            AsyncFunction("isPictureInPictureActive") { view: MpvPlayerView ->
                view.isPictureInPictureActive()
            }

            AsyncFunction("getSubtitleTracks") { view: MpvPlayerView, promise: Promise ->
                view.whenSettled { promise.resolve(view.getSubtitleTracks()) }
            }

            AsyncFunction("setSubtitleTrack") { view: MpvPlayerView, trackId: Int ->
                view.setSubtitleTrack(trackId)
            }

            AsyncFunction("disableSubtitles") { view: MpvPlayerView ->
                view.disableSubtitles()
            }

            AsyncFunction("getCurrentSubtitleTrack") { view: MpvPlayerView, promise: Promise ->
                view.whenSettled { promise.resolve(view.getCurrentSubtitleTrack()) }
            }

            AsyncFunction("addSubtitleFile") { view: MpvPlayerView, url: String, select: Boolean ->
                view.addSubtitleFile(url, select)
            }

            AsyncFunction("setSubtitlePosition") { view: MpvPlayerView, position: Int ->
                view.setSubtitlePosition(position)
            }

            AsyncFunction("setSubtitleScale") { view: MpvPlayerView, scale: Double ->
                view.setSubtitleScale(scale)
            }

            AsyncFunction("setSubtitleDelay") { view: MpvPlayerView, seconds: Double ->
                view.setSubtitleDelay(seconds)
            }

            AsyncFunction("setSubtitleMarginY") { view: MpvPlayerView, margin: Int ->
                view.setSubtitleMarginY(margin)
            }

            AsyncFunction("setSubtitleAlignX") { view: MpvPlayerView, alignment: String ->
                view.setSubtitleAlignX(alignment)
            }

            AsyncFunction("setSubtitleAlignY") { view: MpvPlayerView, alignment: String ->
                view.setSubtitleAlignY(alignment)
            }

            AsyncFunction("setSubtitleStyle") { view: MpvPlayerView, config: Map<String, Any> ->
                view.setSubtitleStyle(config)
            }

            AsyncFunction("setSubtitleFontSize") { view: MpvPlayerView, size: Int ->
                view.setSubtitleFontSize(size)
            }

            AsyncFunction("setSubtitleBorderStyle") { view: MpvPlayerView, style: String ->
                view.setSubtitleBorderStyle(style)
            }

            AsyncFunction("setSubtitleBackgroundColor") { view: MpvPlayerView, color: String ->
                view.setSubtitleBackgroundColor(color)
            }

            AsyncFunction("setSubtitleAssOverride") { view: MpvPlayerView, mode: String ->
                view.setSubtitleAssOverride(mode)
            }

            AsyncFunction("getAudioTracks") { view: MpvPlayerView, promise: Promise ->
                view.whenSettled { promise.resolve(view.getAudioTracks()) }
            }

            AsyncFunction("setAudioTrack") { view: MpvPlayerView, trackId: Int ->
                view.setAudioTrack(trackId)
            }

            AsyncFunction("getCurrentAudioTrack") { view: MpvPlayerView, promise: Promise ->
                view.whenSettled { promise.resolve(view.getCurrentAudioTrack()) }
            }

            AsyncFunction("setZoomedToFill") { view: MpvPlayerView, zoomed: Boolean ->
                view.setZoomedToFill(zoomed)
            }

            AsyncFunction("isZoomedToFill") { view: MpvPlayerView ->
                view.isZoomedToFill()
            }

            AsyncFunction("getTechnicalInfo") { view: MpvPlayerView, promise: Promise ->
                view.whenSettled { promise.resolve(view.getTechnicalInfo()) }
            }

            Events("onLoad", "onPlaybackStateChange", "onProgress", "onError", "onTracksReady", "onPictureInPictureChange", "onSyncPlayAction")
        }
    }
}

private fun videoLoadConfig(source: Map<String, Any?>?): VideoLoadConfig? {
    val url = source?.get("url") as? String ?: return null

    @Suppress("UNCHECKED_CAST")
    val cacheConfig = source["cacheConfig"] as? Map<String, Any?>

    @Suppress("UNCHECKED_CAST")
    return VideoLoadConfig(
        url = url,
        headers = source["headers"] as? Map<String, String>,
        externalSubtitles = source["externalSubtitles"] as? List<String>,
        startPosition = (source["startPosition"] as? Number)?.toDouble(),
        autoplay = (source["autoplay"] as? Boolean) ?: true,
        initialSubtitleId = (source["initialSubtitleId"] as? Number)?.toInt(),
        initialAudioId = (source["initialAudioId"] as? Number)?.toInt(),
        loop = (source["loop"] as? Boolean) ?: false,
        voDriver = source["voDriver"] as? String,
        tvDecoder = source["tvDecoder"] as? String,
        cacheEnabled = cacheConfig?.get("enabled") as? String,
        cacheSeconds = (cacheConfig?.get("cacheSeconds") as? Number)?.toInt(),
        demuxerMaxBytes = (cacheConfig?.get("maxBytes") as? Number)?.toInt(),
        demuxerMaxBackBytes = (cacheConfig?.get("maxBackBytes") as? Number)?.toInt()
    )
}

/** Whether a hardware MediaCodec decoder advertises AV1 (`video/av01`). */
private fun hasHardwareAv1Decoder(): Boolean =
    try {
        MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.any { info ->
            !info.isEncoder &&
                info.supportedTypes.any { it.equals("video/av01", ignoreCase = true) } &&
                isHardwareCodec(info)
        }
    } catch (e: Exception) {
        // A vendor codec list that fails to load is no reason to advertise AV1.
        false
    }

private fun isHardwareCodec(info: MediaCodecInfo): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        info.isHardwareAccelerated && !info.isSoftwareOnly
    } else {
        // Before API 29 the platform's software codecs are only recognisable by name.
        val name = info.name.lowercase()
        !name.startsWith("omx.google.") && !name.startsWith("c2.android.")
    }
