/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import type { DeviceProfile } from "@jellyfin/sdk/lib/generated-client/models";
import { Platform } from "react-native";
import MediaTypes from "../../constants/MediaTypes";
import {
  supportsAv1HardwareDecode,
  supportsAv1Transcode,
  supportsDolbyVisionHardwareDecode,
} from "./codecSupport";
import { getSubtitleProfiles } from "./subtitles";

export type PlatformType = "ios" | "android";
export type PlayerType = "mpv" | "exoplayer";
export type AudioTranscodeModeType = "auto" | "stereo" | "5.1" | "passthrough";

export interface ProfileOptions {
  platform?: PlatformType;
  player?: PlayerType;
  audioMode?: AudioTranscodeModeType;
  // The three below default to the `./codecSupport` probes; pass them only in tests.
  supportsAv1?: boolean;
  supportsAv1Transcode?: boolean;
  /** A DV decoder that accepts a Profile 5 MediaFormat, not merely the MIME. */
  supportsDolbyVision?: boolean;
}

/** Standalone audio items in MPV. */
const getAudioDirectPlayProfile = (platform: PlatformType) => {
  if (platform === "ios") {
    return {
      Type: MediaTypes.Audio,
      Container: "mp3,m4a,aac,flac,alac,wav,aiff,caf",
      AudioCodec: "mp3,aac,alac,flac,opus,pcm",
    };
  }

  return {
    Type: MediaTypes.Audio,
    Container: "mp3,m4a,aac,ogg,flac,wav,webm,mka",
    AudioCodec: "mp3,aac,flac,vorbis,opus,pcm",
  };
};

const getAudioCodecProfile = (platform: PlatformType) => {
  if (platform === "ios") {
    return {
      Type: MediaTypes.Audio,
      Codec: "aac,ac3,eac3,mp3,flac,alac,opus,pcm",
    };
  }

  return {
    Type: MediaTypes.Audio,
    Codec: "aac,ac3,eac3,mp3,flac,vorbis,opus,pcm",
  };
};

/** Player-agnostic: the cap only tells the server when to transcode down. */
const maxChannelsForMode = (audioMode: AudioTranscodeModeType): string => {
  switch (audioMode) {
    case "stereo":
      return "2";
    case "5.1":
      return "6";
    case "passthrough":
      return "8";
    default:
      return "6";
  }
};

/** MPV (FFmpeg) decodes every audio codec, TrueHD included; audioMode only caps channels. */
const getVideoAudioCodecs = (
  platform: PlatformType,
  audioMode: AudioTranscodeModeType,
): { directPlayCodec: string; maxAudioChannels: string } => {
  const baseCodecs = "aac,mp3,flac,opus,vorbis";
  const surroundCodecs = "ac3,eac3,dts";
  const losslessHdCodecs = "truehd";
  const platformCodecs = platform === "ios" ? "alac,wma" : "wma";
  const allCodecs = `${baseCodecs},${surroundCodecs},${losslessHdCodecs},${platformCodecs}`;

  return {
    directPlayCodec: allCodecs,
    maxAudioChannels: maxChannelsForMode(audioMode),
  };
};

/**
 * Media3's documented formats; what MediaCodec lacks falls to the FFmpeg
 * extension (ExoPlayerView.kt:ensurePlayer). No FLV: Media3 has no extractor for it.
 */
const getExoPlayerDirectPlayProfile = () => {
  const audioCodecs =
    "vorbis,opus,flac,alac,pcm,mp3,aac,ac3,eac3,dts,dtshd,truehd";

  return {
    video: {
      Type: MediaTypes.Video,
      Container: "mp4,mkv,webm,ts,mpegts,mov",
      VideoCodec: "h263,h264,hevc,vp8,vp9,av1",
      AudioCodec: audioCodecs,
    },
    audio: {
      Type: MediaTypes.Audio,
      Container: "mp3,m4a,aac,ogg,flac,wav,webm,mka",
      AudioCodec: "vorbis,opus,flac,alac,pcm,mp3,aac",
    },
  };
};

/**
 * AV1 only with a hardware decoder: on tvOS dav1d's 10-bit planar frames stall
 * `vo_avfoundation` and the player hangs instead of erroring.
 */
const getMpvVideoCodecs = (supportsAv1: boolean) => {
  const codecProfileCodecs = [
    "h264",
    "mpeg4",
    "divx",
    "xvid",
    "wmv",
    "vc1",
    "vp8",
    "vp9",
  ];
  const directPlayCodecs = [
    "h264",
    "hevc",
    "mpeg4",
    "divx",
    "xvid",
    "wmv",
    "vc1",
    "vp8",
    "vp9",
  ];

  if (supportsAv1) {
    codecProfileCodecs.push("av1");
    directPlayCodecs.push("av1");
  }

  // Container-ish entries Jellyfin also matches on.
  directPlayCodecs.push("avi", "mpeg", "mpeg2video");

  return {
    codecProfile: codecProfileCodecs.join(","),
    directPlay: directPlayCodecs.join(","),
  };
};

export const generateDeviceProfile = (options: ProfileOptions = {}) => {
  const platform = (options.platform || Platform.OS) as PlatformType;
  const audioMode = options.audioMode || "auto";
  const player = options.player || "mpv";
  const supportsAv1 = options.supportsAv1 ?? supportsAv1HardwareDecode();
  const av1Transcode = options.supportsAv1Transcode ?? supportsAv1Transcode();
  const supportsDolbyVision =
    options.supportsDolbyVision ?? supportsDolbyVisionHardwareDecode();

  if (player === "exoplayer" && platform === "android") {
    const exoDirect = getExoPlayerDirectPlayProfile();

    return {
      Name: "1. ExoPlayer",
      MaxStaticBitrate: 999_999_999,
      MaxStreamingBitrate: 999_999_999,
      CodecProfiles: [
        {
          Type: MediaTypes.Video,
          Codec: "h263,h264,vp8,vp9,av1",
        },
        // "NotEquals DOVI" blocks only pure Profile 5, purple/green without a DV
        // decoder; Profiles 7/8 fall back to their base layer in Media3.
        ...(supportsDolbyVision
          ? []
          : ([
              {
                Type: MediaTypes.Video,
                Codec: "hevc,h265",
                Conditions: [
                  {
                    Condition: "NotEquals",
                    Property: "VideoRangeType",
                    Value: "DOVI",
                    IsRequired: true,
                  },
                ],
              },
            ] as NonNullable<DeviceProfile["CodecProfiles"]>)),
        {
          Type: MediaTypes.Audio,
          Codec: "vorbis,opus,flac,alac,pcm,mp3,aac,ac3,eac3,dts,dtshd,truehd",
        },
      ],
      DirectPlayProfiles: [exoDirect.video, exoDirect.audio],
      TranscodingProfiles: [
        {
          Type: MediaTypes.Video,
          Context: "Streaming",
          Protocol: "hls",
          Container: "ts",
          VideoCodec: "h264,hevc",
          AudioCodec: "aac,mp3,ac3",
          MaxAudioChannels: maxChannelsForMode(audioMode),
        },
        // Without an audio target the server has no fallback for other audio.
        {
          Type: MediaTypes.Audio,
          Context: "Streaming",
          Protocol: "http",
          Container: "mp3",
          AudioCodec: "mp3",
          MaxAudioChannels: "2",
        },
      ],
      SubtitleProfiles: getSubtitleProfiles({ target: "exoplayer" }),
    } satisfies DeviceProfile;
  }

  const { directPlayCodec, maxAudioChannels } = getVideoAudioCodecs(
    platform,
    audioMode,
  );
  const videoCodecs = getMpvVideoCodecs(supportsAv1);

  const profile = {
    Name: "1. MPV",
    MaxStaticBitrate: 999_999_999,
    MaxStreamingBitrate: 999_999_999,
    CodecProfiles: [
      {
        Type: MediaTypes.Video,
        Codec: videoCodecs.codecProfile,
      },
      {
        Type: MediaTypes.Video,
        Codec: "hevc,h265",
        Conditions: [
          {
            Condition: "LessThanEqual",
            Property: "VideoLevel",
            Value: "153",
            IsRequired: false,
          },
          {
            Condition: "NotEquals",
            Property: "VideoRangeType",
            Value: "DOVI", //no dolby vision at all
            IsRequired: true,
          },
        ],
      },
      getAudioCodecProfile(platform),
    ],
    DirectPlayProfiles: [
      {
        Type: MediaTypes.Video,
        // "hls" lets a Live TV channel that is an HLS manifest direct play on
        // Jellyfin 10.11; 12 ignores it (jellyfin/jellyfin#17768).
        Container: "mp4,mkv,avi,mov,flv,ts,m2ts,webm,ogv,3gp,hls",
        VideoCodec: videoCodecs.directPlay,
        AudioCodec: directPlayCodec,
      },
      getAudioDirectPlayProfile(platform),
    ],
    TranscodingProfiles: [
      {
        Type: MediaTypes.Video,
        Context: "Streaming",
        Protocol: "hls",
        // AV1 in HLS has to travel in fragmented MP4 segments.
        Container: av1Transcode ? "mp4" : "ts",
        VideoCodec: av1Transcode ? "av1,h264,hevc" : "h264,hevc",
        AudioCodec: "aac,mp3,ac3,dts",
        MaxAudioChannels: maxAudioChannels,
      },
      {
        Type: MediaTypes.Audio,
        Context: "Streaming",
        Protocol: "http",
        Container: "mp3",
        AudioCodec: "mp3",
        MaxAudioChannels: "2",
      },
    ],
    SubtitleProfiles: getSubtitleProfiles({ target: "mpv" }),
  } satisfies DeviceProfile;

  return profile;
};
