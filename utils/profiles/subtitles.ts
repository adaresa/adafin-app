/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import type { SubtitleProfile } from "@jellyfin/sdk/lib/generated-client/models";

export type SubtitleProfileTarget = "mpv" | "exoplayer" | "music";

// MPV cannot load these externally over HTTP, so they are burned in.
const IMAGE_BASED_FORMATS = [
  "dvdsub",
  "idx",
  "pgs",
  "pgssub",
  "teletext",
  "vobsub",
  "xsub",
] as const;

const TEXT_BASED_FORMATS = [
  "webvtt",
  "vtt",
  "srt",
  "subrip",
  "ttml",
  "ass",
  "ssa",
  "microdvd",
  "mov_text",
  "mpl2",
  "pjs",
  "realtext",
  "scc",
  "smi",
  "stl",
  "sub",
  "subviewer",
  "text",
  "vplayer",
] as const;

// No "webvtt" for External: a .vtt sidecar probes as "webvtt", and that exact
// match makes the server rewrite it through VttWriter, whose non-spec "Region:"
// header loses every cue. Under "vtt" the file is sent as is.
const TEXT_EXTERNAL_FORMATS: readonly string[] = TEXT_BASED_FORMATS.filter(
  (format) => format !== "webvtt",
);

// SubRip is read from the Matroska file itself: without Embed the server reads
// the whole file to extract each track before it sends the first byte. A
// transcode skips Embed, so External still serves that case and real sidecars.
// Not ASS (Media3 drops most of its styling), WebVTT (ffmpeg writes it as
// D_WEBVTT, which Media3 skips) or MP4 text (Media3 does not expose it). The
// server still answers Embed for those: see `withSidecarsForUnreadTracks`.
// PGS is burned in: Media3's PGS support is inconsistent.
const EXOPLAYER_SUBTITLE_PROFILES: SubtitleProfile[] = [
  { Format: "subrip", Method: "Embed", Container: "mkv" },
  { Format: "srt", Method: "External" },
  { Format: "vtt", Method: "External" },
  { Format: "ttml", Method: "External" },
  { Format: "pgssub", Method: "Encode" },
];

const buildMpvSubtitleProfiles = (): SubtitleProfile[] => {
  const profiles: SubtitleProfile[] = [];
  for (const format of IMAGE_BASED_FORMATS) {
    profiles.push({ Format: format, Method: "Embed" });
    profiles.push({ Format: format, Method: "Encode" });
  }
  for (const format of TEXT_BASED_FORMATS) {
    profiles.push({ Format: format, Method: "Embed" });
    if (TEXT_EXTERNAL_FORMATS.includes(format)) {
      profiles.push({ Format: format, Method: "External" });
    }
  }
  return profiles;
};

export const getSubtitleProfiles = (options?: {
  target?: SubtitleProfileTarget;
}): SubtitleProfile[] => {
  const target = options?.target ?? "mpv";

  switch (target) {
    case "exoplayer":
      return [...EXOPLAYER_SUBTITLE_PROFILES];
    case "music":
      return [];
    default:
      return buildMpvSubtitleProfiles();
  }
};
