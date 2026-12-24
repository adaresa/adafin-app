/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import type { DeviceProfile } from "@jellyfin/sdk/lib/generated-client/models";
import { type AudioTranscodeModeType, generateDeviceProfile } from "./native";
import { getSubtitleProfiles } from "./subtitles";

export const generateDownloadProfile = (
  audioMode: AudioTranscodeModeType = "auto",
): DeviceProfile => {
  const baseProfile = generateDeviceProfile({ audioMode });

  return {
    ...baseProfile,
    Name: "1. MPV Download",
    // No bitrate cap: "Max" means the source, lower picks go as maxStreamingBitrate.
    // The offline player is the same mpv: the server keeps every subtitle in an original file. An
    // mp4 transcode cannot hold them, so there text comes as files and a picked image is burned in.
    SubtitleProfiles: getSubtitleProfiles({ target: "mpv" }),
    TranscodingProfiles: baseProfile.TranscodingProfiles.map((profile) => {
      if (profile.Type === "Video") {
        return {
          ...profile,
          Protocol: "http" as const,
          Container: "mp4",
          AudioCodec: "aac,mp3,ac3,eac3",
          CopyTimestamps: false,
        };
      }
      return profile;
    }),
  };
};
