package expo.modules.exoplayerplayer

import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Whether the decoder accepts a Dolby Vision Profile 5 format (dvh1, which Jellyfin reports as
 * plain "DOVI" and a non-DV pipeline renders purple and green). Advertising `video/dolby-vision`
 * is not enough: a decoder may carry it for Profiles 7 and 8 only. 0x20 (`DolbyVisionProfileDvheStn`)
 * is the KEY_PROFILE Media3 configures a `dvh1.05` stream with, so a pass means its configure()
 * succeeds; old firmware numbered profiles differently and fails safe, to a transcode. 1080p stays
 * inside any decoder's block-count caps.
 */
private fun acceptsDolbyVisionProfile5(info: MediaCodecInfo, mimeType: String): Boolean {
    val profile5Format = MediaFormat.createVideoFormat(mimeType, 1920, 1080).apply {
        setInteger(
            MediaFormat.KEY_PROFILE,
            MediaCodecInfo.CodecProfileLevel.DolbyVisionProfileDvheStn, // DV Profile 5
        )
    }
    return info.getCapabilitiesForType(mimeType).isFormatSupported(profile5Format)
}

class ExoPlayerModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("ExoPlayer")

        // Whether pure Profile 5 may direct play (the JS device profile asks). The literal MIME:
        // MIMETYPE_VIDEO_DOLBY_VISION is API 27, minSdk is 26.
        Function("supportsDolbyVisionDecode") {
            try {
                val codecList = MediaCodecList(MediaCodecList.REGULAR_CODECS)
                codecList.codecInfos.any { info ->
                    !info.isEncoder && info.supportedTypes.any { type ->
                        type.equals("video/dolby-vision", ignoreCase = true) &&
                            acceptsDolbyVisionProfile5(info, type)
                    }
                }
            } catch (e: Exception) {
                false
            }
        }

        View(ExoPlayerView::class) {
            // One "source" prop, as MpvPlayerView's; mpv-only fields (voDriver, cacheConfig) are ignored.
            Prop("source") { view: ExoPlayerView, source: Map<String, Any?>? ->
                if (source == null) return@Prop

                val urlString = source["url"] as? String ?: return@Prop

                val config = VideoLoadConfig(
                    url = urlString,
                    headers = source["headers"] as? Map<String, String>,
                    externalSubtitles = source["externalSubtitles"] as? List<String>,
                    startPosition = (source["startPosition"] as? Number)?.toDouble(),
                    autoplay = (source["autoplay"] as? Boolean) ?: true,
                    initialSubtitleId = (source["initialSubtitleId"] as? Number)?.toInt(),
                    initialAudioId = (source["initialAudioId"] as? Number)?.toInt(),
                    loop = (source["loop"] as? Boolean) ?: false,
                )

                view.loadVideo(config)
            }

            // iOS only. Typed loosely: a Map<String, String> makes Expo reject the whole prop over its
            // nested artworkHeaders.
            Prop("nowPlayingMetadata") { _: ExoPlayerView, _: Map<String, Any?>? ->
                // No-op
            }

            AsyncFunction("play") { view: ExoPlayerView ->
                view.play()
            }

            AsyncFunction("pause") { view: ExoPlayerView ->
                view.pause()
            }

            AsyncFunction("destroy") { view: ExoPlayerView ->
                view.destroy()
            }

            AsyncFunction("seekTo") { view: ExoPlayerView, position: Double ->
                view.seekTo(position)
            }

            AsyncFunction("seekBy") { view: ExoPlayerView, offset: Double ->
                view.seekBy(offset)
            }

            AsyncFunction("setSpeed") { view: ExoPlayerView, speed: Double ->
                view.setSpeed(speed)
            }

            AsyncFunction("setMute") { view: ExoPlayerView, muted: Boolean ->
                view.setMute(muted)
            }

            AsyncFunction("getSpeed") { view: ExoPlayerView ->
                view.getSpeed()
            }

            AsyncFunction("isPaused") { view: ExoPlayerView ->
                view.isPaused()
            }

            AsyncFunction("getCurrentPosition") { view: ExoPlayerView ->
                view.getCurrentPosition()
            }

            AsyncFunction("getDuration") { view: ExoPlayerView ->
                view.getDuration()
            }

            // TV has no PiP.
            AsyncFunction("startPictureInPicture") { _: ExoPlayerView ->
                // No-op
            }

            AsyncFunction("stopPictureInPicture") { _: ExoPlayerView ->
                // No-op
            }

            AsyncFunction("isPictureInPictureSupported") { _: ExoPlayerView ->
                false
            }

            AsyncFunction("isPictureInPictureActive") { _: ExoPlayerView ->
                false
            }

            AsyncFunction("getSubtitleTracks") { view: ExoPlayerView ->
                view.getSubtitleTracks()
            }

            AsyncFunction("setSubtitleTrack") { view: ExoPlayerView, trackId: Int ->
                view.setSubtitleTrack(trackId)
            }

            AsyncFunction("disableSubtitles") { view: ExoPlayerView ->
                view.disableSubtitles()
            }

            AsyncFunction("getCurrentSubtitleTrack") { view: ExoPlayerView ->
                view.getCurrentSubtitleTrack()
            }

            AsyncFunction("addSubtitleFile") { view: ExoPlayerView, url: String, select: Boolean ->
                view.addSubtitleFile(url, select)
            }

            AsyncFunction("setSubtitlePosition") { view: ExoPlayerView, position: Int ->
                view.subtitleStyle.setPosition(position)
            }

            AsyncFunction("setSubtitleScale") { view: ExoPlayerView, scale: Double ->
                view.subtitleStyle.setScale(scale)
            }

            AsyncFunction("setSubtitleMarginY") { view: ExoPlayerView, margin: Int ->
                view.subtitleStyle.setMarginY(margin)
            }

            AsyncFunction("setSubtitleAlignX") { _: ExoPlayerView, _: String ->
                // No-op — SubtitleView follows authored cue alignment.
            }

            AsyncFunction("setSubtitleAlignY") { view: ExoPlayerView, alignment: String ->
                view.subtitleStyle.setAlignY(alignment)
            }

            AsyncFunction("setSubtitleFontSize") { view: ExoPlayerView, size: Int ->
                view.subtitleStyle.setFontSize(size)
            }

            AsyncFunction("setSubtitleColor") { view: ExoPlayerView, color: String ->
                view.subtitleStyle.setColor(color)
            }

            AsyncFunction("setSubtitleFont") { view: ExoPlayerView, font: String ->
                view.subtitleStyle.setFont(font)
            }

            AsyncFunction("setSubtitleBorderStyle") { view: ExoPlayerView, style: String ->
                view.subtitleStyle.setBorderStyle(style)
            }

            AsyncFunction("setSubtitleBackgroundColor") { view: ExoPlayerView, color: String ->
                view.subtitleStyle.setBackgroundColor(color)
            }

            AsyncFunction("setSubtitleAssOverride") { _: ExoPlayerView, _: String ->
                // No-op — libass-specific, no Media3 equivalent.
            }

            AsyncFunction("getAudioTracks") { view: ExoPlayerView ->
                view.getAudioTracks()
            }

            AsyncFunction("setAudioTrack") { view: ExoPlayerView, trackId: Int ->
                view.setAudioTrack(trackId)
            }

            AsyncFunction("getCurrentAudioTrack") { view: ExoPlayerView ->
                view.getCurrentAudioTrack()
            }

            AsyncFunction("setZoomedToFill") { view: ExoPlayerView, zoomed: Boolean ->
                view.setZoomedToFill(zoomed)
            }

            AsyncFunction("isZoomedToFill") { view: ExoPlayerView ->
                view.isZoomedToFill()
            }

            AsyncFunction("getTechnicalInfo") { view: ExoPlayerView ->
                view.getTechnicalInfo()
            }

            // Same set as MPV.
            Events("onLoad", "onPlaybackStateChange", "onProgress", "onError", "onTracksReady", "onPictureInPictureChange")
        }
    }
}
