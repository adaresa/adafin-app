/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import type { DeviceProfile } from "@jellyfin/sdk/lib/generated-client/models";
import { Platform } from "react-native";
import MediaTypes from "../../constants/MediaTypes";
import type { PlatformType } from "./native";
import { getSubtitleProfiles } from "./subtitles";

export interface TrackPlayerProfileOptions {
  platform?: PlatformType;
}

// react-native-track-player: AVPlayer on iOS, ExoPlayer on Android. MPV takes
// the same audio profiles for standalone audio items.
export const getAudioDirectPlayProfile = (platform: PlatformType) => {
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

export const getAudioCodecProfile = (platform: PlatformType) => {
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

const generateTrackPlayerProfile = (
  options: TrackPlayerProfileOptions = {},
): DeviceProfile => {
  const platform = (options.platform || Platform.OS) as PlatformType;

  return {
    Name: "Track Player",
    MaxStaticBitrate: 320_000_000,
    MaxStreamingBitrate: 320_000_000,
    CodecProfiles: [getAudioCodecProfile(platform)],
    DirectPlayProfiles: [getAudioDirectPlayProfile(platform)],
    TranscodingProfiles: [
      {
        Type: MediaTypes.Audio,
        Context: "Streaming",
        Protocol: "http",
        Container: "mp3",
        AudioCodec: "mp3",
        MaxAudioChannels: "2",
      },
    ],
    SubtitleProfiles: getSubtitleProfiles({ target: "music" }),
  };
};

export default generateTrackPlayerProfile();
