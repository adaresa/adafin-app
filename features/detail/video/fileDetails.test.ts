import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import "@/augmentations/number";
import { fileDetailRows, qualityLabels } from "./fileDetails";

const t = ((key: string, values?: { rate?: number }) =>
  values?.rate
    ? `${values.rate} fps`
    : key.split(".").at(-1)) as unknown as TFunction;

const file = (video: object, rest: MediaSourceInfo = {}): MediaSourceInfo => ({
  ...rest,
  MediaStreams: [{ Type: "Video", ...video }, ...(rest.MediaStreams ?? [])],
});

describe("qualityLabels", () => {
  test("says 4K for a wide film cut below 2160 lines", () => {
    expect(qualityLabels(t, file({ Width: 3840, Height: 1600 }))).toEqual([
      "quality_4k",
    ]);
  });

  test("says HDR for HDR and Dolby Vision", () => {
    expect(qualityLabels(t, file({ VideoRange: "HDR" }))).toEqual([
      "quality_hdr",
    ]);
    expect(
      qualityLabels(
        t,
        file({ Width: 3840, Height: 2160, VideoRangeType: "DOVIWithHDR10" }),
      ),
    ).toEqual(["quality_4k", "quality_hdr"]);
  });

  test("says nothing about an ordinary file, or before one is known", () => {
    expect(
      qualityLabels(t, file({ Width: 1920, Height: 1080, VideoRange: "SDR" })),
    ).toEqual([]);
    expect(qualityLabels(t, undefined)).toEqual([]);
  });
});

describe("fileDetailRows", () => {
  test("lists the file and every track by name", () => {
    expect(
      fileDetailRows(
        t,
        file(
          {
            Width: 1920,
            Height: 1080,
            VideoRange: "SDR",
            Codec: "h264",
            BitRate: 8_000_000,
            ReferenceFrameRate: 23.976,
          },
          {
            Size: 4_200_000_000,
            MediaStreams: [
              { Type: "Audio", DisplayTitle: "English 5.1" },
              { Type: "Audio", Language: "jpn", Codec: "aac" },
              { Type: "Subtitle", DisplayTitle: "English" },
            ],
          },
        ),
      ),
    ).toEqual([
      { label: "size", values: ["4.2 GB"] },
      { label: "resolution", values: ["1920 × 1080"] },
      { label: "picture", values: ["SDR"] },
      { label: "codec", values: ["H264"] },
      { label: "bitrate", values: ["8 Mbps"] },
      { label: "frame_rate", values: ["24 fps"] },
      { label: "audio", values: ["English 5.1", "jpn · aac"] },
      { label: "subtitles", values: ["English"] },
    ]);
  });

  // The page used to print "N/A" and "undefinedxundefined".
  test("leaves out what the server does not know", () => {
    expect(fileDetailRows(t, file({ VideoRange: "Unknown" }))).toEqual([]);
  });
});
