import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import {
  type FC,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import { useTranscodingProgress } from "@/hooks/useTranscodingProgress";
import type { TechnicalInfo } from "@/modules/mpv-player";
import { getStreamFrameRate } from "@/utils/jellyfin/media/getStreamFrameRate";
import { TECHNICAL_INFO_OFFSET } from "./constants";

type PlayMethod = "DirectPlay" | "DirectStream" | "Transcode";

interface TechnicalInfoOverlayProps {
  showControls: boolean;
  /** The height of the controls above it, while they show. */
  topOffset?: number;
  visible: boolean;
  getTechnicalInfo: () => Promise<TechnicalInfo>;
  playMethod?: PlayMethod;
  transcodeReasons?: string[];
  mediaSource?: MediaSourceInfo | null;
  item?: BaseItemDto | null;
  currentSubtitleIndex?: number;
  currentAudioIndex?: number;
}

// PlaybackInfo's mediaSource does not always carry BitRate: the library item does.
const getSourceBitrate = (
  mediaSource?: MediaSourceInfo | null,
  item?: BaseItemDto | null,
): number | undefined => {
  const videoBitrateOf = (source?: MediaSourceInfo | null) =>
    source?.MediaStreams?.find((s) => s.Type === "Video")?.BitRate ?? undefined;

  const itemSource =
    item?.MediaSources?.find((s) => s.Id === mediaSource?.Id) ??
    item?.MediaSources?.[0];

  return (
    videoBitrateOf(mediaSource) ??
    videoBitrateOf(itemSource) ??
    (mediaSource?.Bitrate || undefined) ??
    (itemSource?.Bitrate || undefined)
  );
};

const formatBitrate = (bitsPerSecond: number): string => {
  const mbps = bitsPerSecond / 1_000_000;
  if (mbps >= 1) {
    return `${mbps.toFixed(1)} Mbps`;
  }
  const kbps = bitsPerSecond / 1_000;
  return `${kbps.toFixed(0)} Kbps`;
};

const formatCodec = (codec: string): string => {
  const codecMap: Record<string, string> = {
    h264: "H.264",
    hevc: "HEVC",
    h265: "HEVC",
    vp9: "VP9",
    vp8: "VP8",
    av1: "AV1",
    aac: "AAC",
    ac3: "AC3",
    eac3: "E-AC3",
    dts: "DTS",
    truehd: "TrueHD",
    flac: "FLAC",
    opus: "Opus",
    mp3: "MP3",
    srt: "SRT",
    subrip: "SRT",
    ass: "ASS",
    ssa: "SSA",
    webvtt: "WebVTT",
    vtt: "WebVTT",
    pgs: "PGS",
    hdmv_pgs_subtitle: "PGS",
    dvd_subtitle: "VobSub",
    dvdsub: "VobSub",
    mov_text: "MOV Text",
    cc_dec: "CC",
    eia_608: "CC",
  };
  return codecMap[codec.toLowerCase()] || codec.toUpperCase();
};

const formatAudioChannels = (channels: number): string => {
  switch (channels) {
    case 1:
      return "Mono";
    case 2:
      return "Stereo";
    case 6:
      return "5.1";
    case 8:
      return "7.1";
    default:
      return `${channels}ch`;
  }
};

const formatVideoRange = (range?: string | null): string | null => {
  if (!range || range === "SDR") return null;
  const rangeMap: Record<string, string> = {
    HDR10: "HDR10",
    HDR10Plus: "HDR10+",
    HLG: "HLG",
    "Dolby Vision": "Dolby Vision",
    DolbyVision: "Dolby Vision",
  };
  return rangeMap[range] || range;
};

const formatFps = (fps: number): string => {
  if (Math.abs(fps - 23.976) < 0.01) return "23.976";
  if (Math.abs(fps - 29.97) < 0.01) return "29.97";
  if (Math.abs(fps - 59.94) < 0.01) return "59.94";
  if (Number.isInteger(fps)) return fps.toString();
  return fps.toFixed(2);
};

const getPlayMethodLabel = (method: PlayMethod): string => {
  switch (method) {
    case "DirectPlay":
      return "Direct Play";
    case "DirectStream":
      return "Direct Stream";
    case "Transcode":
      return "Transcoding";
    default:
      return method;
  }
};

const getPlayMethodColor = (method: PlayMethod): string => {
  switch (method) {
    case "DirectPlay":
      return "#4ade80"; // green
    case "DirectStream":
      return "#60a5fa"; // blue
    case "Transcode":
      return "#fbbf24"; // yellow/amber
    default:
      return "white";
  }
};

const formatTranscodeReason = (reason: string): string => {
  const reasonMap: Record<string, string> = {
    ContainerNotSupported: "Container not supported",
    VideoCodecNotSupported: "Video codec not supported",
    AudioCodecNotSupported: "Audio codec not supported",
    SubtitleCodecNotSupported: "Subtitle codec not supported",
    AudioIsExternal: "Audio is external",
    SecondaryAudioNotSupported: "Secondary audio not supported",
    VideoProfileNotSupported: "Video profile not supported",
    VideoLevelNotSupported: "Video level not supported",
    VideoResolutionNotSupported: "Resolution not supported",
    VideoBitDepthNotSupported: "Bit depth not supported",
    VideoFramerateNotSupported: "Framerate not supported",
    RefFramesNotSupported: "Ref frames not supported",
    AnamorphicVideoNotSupported: "Anamorphic video not supported",
    InterlacedVideoNotSupported: "Interlaced video not supported",
    AudioChannelsNotSupported: "Audio channels not supported",
    AudioProfileNotSupported: "Audio profile not supported",
    AudioSampleRateNotSupported: "Sample rate not supported",
    AudioBitDepthNotSupported: "Audio bit depth not supported",
    ContainerBitrateExceedsLimit: "Bitrate exceeds limit",
    VideoBitrateNotSupported: "Video bitrate not supported",
    AudioBitrateNotSupported: "Audio bitrate not supported",
    UnknownVideoStreamInfo: "Unknown video stream",
    UnknownAudioStreamInfo: "Unknown audio stream",
    DirectPlayError: "Direct play error",
    VideoRangeTypeNotSupported: "HDR not supported",
    VideoCodecTagNotSupported: "Video codec tag not supported",
  };
  return reasonMap[reason] || reason;
};

export const TechnicalInfoOverlay: FC<TechnicalInfoOverlayProps> = memo(
  ({
    showControls: _showControls,
    visible,
    getTechnicalInfo,
    playMethod,
    transcodeReasons,
    mediaSource,
    item,
    currentSubtitleIndex,
    currentAudioIndex,
    topOffset = 0,
  }) => {
    const typography = useScaledTVTypography();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const safeInsets = useControlsSafeAreaInsets();
    const [info, setInfo] = useState<TechnicalInfo | null>(null);
    // Asked only for a transcode: nothing else has a server-side progress.
    const transcoding = useTranscodingProgress(
      visible && playMethod === "Transcode",
      item?.Id,
    );

    const opacity = useSharedValue(0);

    const streamInfo = useMemo(() => {
      if (!mediaSource?.MediaStreams) return null;

      const videoStream = mediaSource.MediaStreams.find(
        (s) => s.Type === "Video",
      );
      const audioStream = mediaSource.MediaStreams.find(
        (s) =>
          s.Type === "Audio" &&
          (currentAudioIndex !== undefined
            ? s.Index === currentAudioIndex
            : s.IsDefault),
      );
      const subtitleStream = mediaSource.MediaStreams.find(
        (s) =>
          s.Type === "Subtitle" &&
          currentSubtitleIndex !== undefined &&
          currentSubtitleIndex >= 0 &&
          s.Index === currentSubtitleIndex,
      );

      return {
        videoRange: videoStream?.VideoRangeType,
        bitDepth: videoStream?.BitDepth,
        frameRate: getStreamFrameRate(videoStream),
        audioChannels: audioStream?.Channels,
        subtitleCodec: subtitleStream?.Codec,
        // The source file's, steady even while transcoding.
        sourceBitrate: getSourceBitrate(mediaSource, item),
      };
    }, [mediaSource, item, currentAudioIndex, currentSubtitleIndex]);

    useEffect(() => {
      opacity.value = withTiming(visible ? 1 : 0, {
        duration: 300,
        easing: Easing.out(Easing.quad),
      });
    }, [visible, opacity]);

    const fetchInfo = useCallback(async () => {
      try {
        const data = await getTechnicalInfo();
        setInfo(data);
      } catch (_error) {
        // Optional info.
      }
    }, [getTechnicalInfo]);

    useEffect(() => {
      if (!visible) {
        return;
      }

      fetchInfo();

      const interval = setInterval(fetchInfo, 2000);
      return () => clearInterval(interval);
    }, [visible, fetchInfo]);

    const animatedStyle = useAnimatedStyle(() => ({
      opacity: opacity.value,
    }));

    if (!visible) return null;

    const containerStyle = Platform.isTV
      ? {
          top: Math.max(insets.top, 48) + 20,
          left: Math.max(insets.left, 48) + 20,
        }
      : {
          top: safeInsets.top + TECHNICAL_INFO_OFFSET.TOP + topOffset,
          left: safeInsets.left + TECHNICAL_INFO_OFFSET.LEFT,
        };

    const textStyle = Platform.isTV
      ? [
          styles.infoTextTV,
          { fontSize: typography.body, lineHeight: typography.body * 1.5 },
        ]
      : styles.infoText;
    const reasonStyle = Platform.isTV
      ? [styles.reasonTextTV, { fontSize: typography.callout }]
      : styles.reasonText;
    const boxStyle = Platform.isTV ? styles.infoBoxTV : styles.infoBox;

    // The player's own rate wins. Jellyfin's fills a gap (ExoPlayer may omit
    // it), never for a transcode, whose rate the server may cap or double.
    const videoFps =
      info?.fps ||
      (playMethod === "Transcode" ? undefined : streamInfo?.frameRate);

    return (
      <Animated.View
        style={[styles.container, animatedStyle, containerStyle]}
        pointerEvents='none'
      >
        <View style={boxStyle}>
          {playMethod && (
            <Text
              style={[textStyle, { color: getPlayMethodColor(playMethod) }]}
            >
              {getPlayMethodLabel(playMethod)}
            </Text>
          )}
          {transcodeReasons && transcodeReasons.length > 0 && (
            <Text style={[textStyle, reasonStyle]}>
              {transcodeReasons.map(formatTranscodeReason).join(", ")}
            </Text>
          )}
          {transcoding?.percent !== undefined && (
            <Text style={textStyle}>
              {t("player.technical_info.transcode_progress", {
                percent: transcoding.percent,
              })}
            </Text>
          )}
          {transcoding?.fps !== undefined && (
            <Text style={textStyle}>
              {t("player.technical_info.transcode_speed", {
                fps: transcoding.fps,
              })}
            </Text>
          )}
          {transcoding?.hardware !== undefined && (
            <Text style={textStyle}>
              {t("player.technical_info.transcode_hardware", {
                type: transcoding.hardware,
              })}
            </Text>
          )}
          {info?.videoWidth && info?.videoHeight && (
            <Text style={textStyle}>
              {info.videoWidth}x{info.videoHeight}
              {streamInfo?.bitDepth ? ` ${streamInfo.bitDepth}bit` : ""}
              {/* The player's HDR format over Jellyfin's metadata. */}
              {info?.hdrFormat
                ? ` ${info.hdrFormat}`
                : (() => {
                    const videoRange = formatVideoRange(streamInfo?.videoRange);
                    return videoRange ? ` ${videoRange}` : "";
                  })()}
            </Text>
          )}
          {info?.videoCodec && (
            <Text style={textStyle}>
              {t("player.technical_info.video")} {formatCodec(info.videoCodec)}
              {videoFps ? ` @ ${formatFps(videoFps)} fps` : ""}
            </Text>
          )}
          {info?.audioCodec && (
            <Text style={textStyle}>
              {t("player.technical_info.audio")} {formatCodec(info.audioCodec)}
              {/* mpv reports no channel count: Jellyfin's fills in. */}
              {(() => {
                const audioChannels =
                  info.audioChannels ?? streamInfo?.audioChannels;
                return audioChannels
                  ? ` ${formatAudioChannels(audioChannels)}`
                  : "";
              })()}
              {info.audioSampleRate
                ? ` @ ${(info.audioSampleRate / 1000).toFixed(1)}kHz`
                : ""}
            </Text>
          )}
          {streamInfo?.subtitleCodec && (
            <Text style={textStyle}>
              {t("player.technical_info.subtitle")}{" "}
              {formatCodec(streamInfo.subtitleCodec)}
            </Text>
          )}
          {(info?.videoBitrate || info?.audioBitrate) && (
            <Text style={textStyle}>
              {t("player.technical_info.bitrate")}{" "}
              {info.videoBitrate
                ? formatBitrate(info.videoBitrate)
                : info.audioBitrate
                  ? formatBitrate(info.audioBitrate)
                  : "N/A"}
            </Text>
          )}
          {streamInfo?.sourceBitrate ? (
            <Text style={textStyle}>
              {t("player.technical_info.source_bitrate")}{" "}
              {formatBitrate(streamInfo.sourceBitrate)}
            </Text>
          ) : null}
          {(info?.colorSpace || info?.colorRange || info?.colorTransfer) && (
            <Text style={textStyle}>
              Color:{" "}
              {[info.colorSpace, info.colorRange, info.colorTransfer]
                .filter(Boolean)
                .join(" / ")}
            </Text>
          )}
          {info?.videoCodecs && (
            <Text style={textStyle}>Codec tag: {info.videoCodecs}</Text>
          )}
          {info?.cacheSeconds !== undefined && (
            <Text style={textStyle}>
              {t("player.technical_info.buffer_seconds", {
                seconds: info.cacheSeconds.toFixed(1),
              })}
              {info?.demuxerMaxBytes !== undefined
                ? ` (cap ${info.demuxerMaxBytes}MB` +
                  `${info.demuxerMaxBackBytes !== undefined ? ` / ${info.demuxerMaxBackBytes}MB back` : ""}` +
                  `${info?.cacheSecsLimit !== undefined && info.cacheSecsLimit < 3600 ? ` · ${info.cacheSecsLimit.toFixed(0)}s` : ""}` +
                  ")"
                : ""}
            </Text>
          )}
          {info?.voDriver && (
            <Text style={textStyle}>
              {t("player.technical_info.vo")} {info.voDriver}
              {info.hwdec ? ` / ${info.hwdec}` : ""}
            </Text>
          )}
          {info?.decoderName && (
            <Text style={textStyle}>
              Decoder: {info.decoderName}
              {info.decoderType ? ` (${info.decoderType})` : ""}
            </Text>
          )}
          {info?.estimatedVfFps !== undefined && (
            <Text style={textStyle}>
              Output FPS: {info.estimatedVfFps.toFixed(2)}
              {info?.fps ? ` (container ${formatFps(info.fps)})` : ""}
            </Text>
          )}
          {info?.droppedFrames !== undefined && info.droppedFrames > 0 && (
            <Text style={[textStyle, styles.warningText]}>
              {t("player.technical_info.dropped_frames", {
                count: info.droppedFrames,
              })}
            </Text>
          )}
          {!info && !playMethod && (
            <Text style={textStyle}>{t("player.technical_info.loading")}</Text>
          )}
        </View>
      </Animated.View>
    );
  },
);

TechnicalInfoOverlay.displayName = "TechnicalInfoOverlay";

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    zIndex: 15,
  },
  infoBox: {
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 150,
  },
  infoBoxTV: {
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    minWidth: 250,
  },
  infoText: {
    color: "white",
    fontSize: 12,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    lineHeight: 18,
  },
  infoTextTV: {
    color: "white",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  warningText: {
    color: "#ff9800",
  },
  reasonText: {
    color: "#fbbf24",
    fontSize: 10,
  },
  reasonTextTV: {
    color: "#fbbf24",
  },
});
