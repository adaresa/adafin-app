import type {
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import { UHD_MIN_HEIGHT, UHD_MIN_WIDTH } from "@/constants/Detail";
import { formatBitrate } from "@/utils/bitrate";
import { getStreamFrameRate } from "@/utils/jellyfin/media/getStreamFrameRate";

const streamsOf = (
  source: MediaSourceInfo | null | undefined,
  type: MediaStream["Type"],
) => source?.MediaStreams?.filter((stream) => stream.Type === type) ?? [];

const isDolbyVision = (video: MediaStream) =>
  video.VideoRangeType?.startsWith("DOVI") || video.DvVersionMajor != null;

/** What the picture is worth saying about it on the page: 4K and HDR, nothing for the rest. */
export const qualityLabels = (
  t: TFunction,
  source: MediaSourceInfo | null | undefined,
): string[] => {
  const video = streamsOf(source, "Video")[0];
  if (!video) return [];
  const labels: string[] = [];
  // Either side: a wide film cut to its picture is 3840 by 1600.
  if (
    (video.Width ?? 0) >= UHD_MIN_WIDTH ||
    (video.Height ?? 0) >= UHD_MIN_HEIGHT
  ) {
    labels.push(t("adafin.detail.quality_4k"));
  }
  if (video.VideoRange === "HDR" || isDolbyVision(video)) {
    labels.push(t("adafin.detail.quality_hdr"));
  }
  return labels;
};

export interface FileDetailRow {
  label: string;
  /** One line each: a file can hold many audio and subtitle tracks. */
  values: string[];
}

const trackName = (stream: MediaStream) =>
  stream.DisplayTitle ||
  [stream.Language, stream.Codec].filter(Boolean).join(" · ");

/** The file behind Play. What the server does not know is left out. */
export const fileDetailRows = (
  t: TFunction,
  source: MediaSourceInfo | null | undefined,
): FileDetailRow[] => {
  const video = streamsOf(source, "Video")[0];
  const bitrate = video?.BitRate || source?.Bitrate;
  const frameRate = getStreamFrameRate(video);
  const rows: [string, (string | null | undefined)[]][] = [
    ["size", [source?.Size ? source.Size.bytesToReadable() : undefined]],
    [
      "resolution",
      [
        video?.Width && video.Height
          ? `${video.Width} × ${video.Height}`
          : undefined,
      ],
    ],
    [
      "picture",
      [
        video && isDolbyVision(video)
          ? t("adafin.detail.file.dolby_vision")
          : video?.VideoRange === "Unknown"
            ? undefined
            : video?.VideoRange,
      ],
    ],
    ["codec", [video?.Codec?.toUpperCase()]],
    ["bitrate", [bitrate ? formatBitrate(bitrate) : undefined]],
    [
      "frame_rate",
      [
        frameRate
          ? t("adafin.detail.file.fps", { rate: Math.round(frameRate) })
          : undefined,
      ],
    ],
    ["audio", streamsOf(source, "Audio").map(trackName)],
    ["subtitles", streamsOf(source, "Subtitle").map(trackName)],
  ];
  return rows
    .map(([key, values]) => ({
      label: t(`adafin.detail.file.${key}`),
      values: values.filter((value): value is string => Boolean(value)),
    }))
    .filter((row) => row.values.length > 0);
};
