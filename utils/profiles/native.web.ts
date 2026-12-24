import type {
  CodecProfile,
  DeviceProfile,
  ProfileCondition,
} from "@jellyfin/sdk/lib/generated-client/models";

export type {
  AudioTranscodeModeType,
  PlatformType,
  PlayerType,
  ProfileOptions,
} from "./native";

/** Safari on an iPhone or iPad has the managed kind only. */
const mediaSource = (): typeof MediaSource | undefined =>
  (globalThis as { ManagedMediaSource?: typeof MediaSource })
    .ManagedMediaSource ?? globalThis.MediaSource;

const plays = (type: string) => mediaSource()?.isTypeSupported(type) === true;

/**
 * What the browser said it plays and then did not. A codec stays out until the
 * page is closed; the other two are about one title.
 */
const refused = { codecs: new Set<string>(), files: false, sound: false };

/** A new title is judged on its own. */
export const forgetRefusedFile = () => {
  refused.files = false;
  refused.sound = false;
};

/**
 * The picture did not start: leaves out of the next profile what is most likely
 * to blame. False when there is nothing left to leave out.
 */
export const refusePlayback = (failed: {
  /**
   * The server sent the file as it is. It does so even when asked not to, if
   * the account may not convert.
   */
  asFile: boolean;
  /** What the stream carried, which after a conversion is not what the file holds. */
  videoCodec: string | null | undefined;
}): boolean => {
  const codec = failed.videoCodec?.toLowerCase();
  if (failed.asFile) {
    if (refused.files) return false;
    refused.files = true;
  } else if (codec && codec !== "h264" && !refused.codecs.has(codec)) {
    refused.codecs.add(codec);
  } else if (!refused.sound) {
    refused.sound = true;
  } else {
    return false;
  }
  return true;
};

const atMost = (
  Property: ProfileCondition["Property"],
  Value: string,
): ProfileCondition => ({
  Condition: "LessThanEqual",
  Property,
  Value,
  IsRequired: false,
});

const hevcConditions = (tenBit: boolean): ProfileCondition[] => [
  atMost("VideoBitDepth", tenBit ? "10" : "8"),
  // Dolby Vision with no ordinary picture under it comes out purple and green.
  {
    Condition: "NotEquals",
    Property: "VideoRangeType",
    Value: "DOVI",
    IsRequired: false,
  },
];

/**
 * What this browser plays, asked of the browser itself: the picture is only
 * converted where it has no decoder for it. Nothing direct-plays an mkv, so
 * the server repacks the file into HLS, which costs it next to nothing.
 */
export const generateDeviceProfile = (): DeviceProfile => {
  const allowed = (codec: string) => !refused.codecs.has(codec);
  const hevcTenBit = plays('video/mp4; codecs="hvc1.2.4.L120.B0"');
  const hevc =
    allowed("hevc") &&
    (hevcTenBit || plays('video/mp4; codecs="hvc1.1.6.L120.B0"'));
  const av1 = allowed("av1") && plays('video/mp4; codecs="av01.0.08M.10"');
  const audio = ["aac"];
  if (!refused.sound) {
    audio.push(
      ...["mp3", "opus", "flac"].filter((codec) =>
        plays(`audio/mp4; codecs="${codec}"`),
      ),
    );
    if (plays('audio/mp4; codecs="ec-3"')) audio.push("eac3");
    if (plays('audio/mp4; codecs="ac-3"')) audio.push("ac3");
  }
  const video = ["h264", ...(hevc ? ["hevc"] : []), ...(av1 ? ["av1"] : [])];
  const codecs: CodecProfile[] = [
    {
      Type: "Video",
      Codec: "h264",
      Conditions: [atMost("VideoBitDepth", "8")],
    },
    {
      Type: "Video",
      Codec: "hevc",
      Conditions: hevcConditions(hevcTenBit),
    },
    {
      Type: "VideoAudio",
      // A browser plays a file's first sound track and offers no other.
      Conditions: [
        {
          Condition: "Equals",
          Property: "IsSecondaryAudio",
          Value: "false",
          IsRequired: false,
        },
      ],
    },
  ];
  return {
    Name: "Adafin web",
    MaxStaticBitrate: 200_000_000,
    MaxStreamingBitrate: 200_000_000,
    DirectPlayProfiles: refused.files
      ? []
      : [
          {
            Type: "Video",
            Container: "mp4,m4v",
            VideoCodec: video.join(","),
            AudioCodec: audio.join(","),
          },
          {
            Type: "Video",
            Container: "webm",
            VideoCodec: av1 ? "vp8,vp9,av1" : "vp8,vp9",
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
    CodecProfiles: codecs,
    // Drawn by the page over the picture; only a DVD's go into the video.
    SubtitleProfiles: [
      { Format: "ass", Method: "External" },
      { Format: "ssa", Method: "External" },
      { Format: "srt", Method: "External" },
      { Format: "subrip", Method: "External" },
      { Format: "vtt", Method: "External" },
      { Format: "pgssub", Method: "External" },
      { Format: "dvdsub", Method: "Encode" },
      { Format: "dvbsub", Method: "Encode" },
      { Format: "xsub", Method: "Encode" },
    ],
  };
};
