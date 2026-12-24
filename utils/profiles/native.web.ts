import type { DeviceProfile } from "@jellyfin/sdk/lib/generated-client/models";

export type {
  AudioTranscodeModeType,
  PlatformType,
  PlayerType,
  ProfileOptions,
} from "./native";

const plays = (type: string) =>
  typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(type);

/**
 * What this browser plays, asked of the browser itself: the picture is only
 * converted where it has no decoder for it. Nothing direct-plays an mkv, so
 * the server repacks the file into HLS, which costs it next to nothing.
 */
export const generateDeviceProfile = (): DeviceProfile => {
  const hevc = plays('video/mp4; codecs="hvc1.2.4.L150.B0"');
  const av1 = plays('video/mp4; codecs="av01.0.08M.10"');
  const audio = ["aac", "mp3", "opus", "flac"].filter((codec) =>
    plays(`audio/mp4; codecs="${codec === "aac" ? "mp4a.40.2" : codec}"`),
  );
  if (plays('audio/mp4; codecs="ec-3"')) audio.push("eac3", "ac3");
  const video = ["h264", ...(hevc ? ["hevc"] : []), ...(av1 ? ["av1"] : [])];
  return {
    Name: "Adafin web",
    MaxStaticBitrate: 200_000_000,
    MaxStreamingBitrate: 200_000_000,
    DirectPlayProfiles: [
      {
        Type: "Video",
        Container: "mp4,m4v",
        VideoCodec: video.join(","),
        AudioCodec: audio.join(","),
      },
      {
        Type: "Video",
        Container: "webm",
        VideoCodec: "vp8,vp9,av1",
        AudioCodec: "opus,vorbis",
      },
    ],
    TranscodingProfiles: [
      {
        Type: "Video",
        Context: "Streaming",
        Protocol: "hls",
        Container: "mp4",
        // The first is what a file gets converted to; the others are repacked.
        VideoCodec: video.join(","),
        AudioCodec: audio.join(","),
        MaxAudioChannels: "6",
        MinSegments: 1,
        BreakOnNonKeyFrames: true,
      },
    ],
    CodecProfiles: [
      {
        Type: "Video",
        Codec: "h264",
        Conditions: [
          {
            Condition: "LessThanEqual",
            Property: "VideoBitDepth",
            Value: "8",
            IsRequired: false,
          },
        ],
      },
    ],
    // Drawn by the page over the picture; only pictures go into the video.
    SubtitleProfiles: [
      { Format: "ass", Method: "External" },
      { Format: "ssa", Method: "External" },
      { Format: "srt", Method: "External" },
      { Format: "subrip", Method: "External" },
      { Format: "vtt", Method: "External" },
      { Format: "pgssub", Method: "Encode" },
      { Format: "dvdsub", Method: "Encode" },
    ],
  };
};
