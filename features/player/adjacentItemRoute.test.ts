import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { defaultValues } from "@/utils/atoms/settings";
import { adjacentItemRoute } from "./adjacentItemRoute";

const RUNTIME = 1440 * 10_000_000;
const video = { Type: "Video" as const, Index: 0, Codec: "h264" };
const audio = {
  Type: "Audio" as const,
  Index: 1,
  Language: "eng",
  Codec: "aac",
};
const subtitle = (Index: number, Language: string) => ({
  Type: "Subtitle" as const,
  Index,
  Language,
  Codec: "subrip",
  DisplayTitle: `${Language} - SUBRIP`,
});
// One release of a show: every episode has the same tracks, subtitles off by
// default.
const release = (Id: string): MediaSourceInfo => ({
  Id,
  Name: "1080p",
  DefaultAudioStreamIndex: 1,
  DefaultSubtitleStreamIndex: -1,
  MediaStreams: [video, audio, subtitle(2, "eng"), subtitle(3, "fre")],
});
const episode = (Id: string): BaseItemDto => ({
  Id,
  Name: Id,
  Type: "Episode",
  SeriesId: "series-1",
  RunTimeTicks: RUNTIME,
  MediaSources: [release(`${Id}-source`)],
});
const recorded = (audioStreamIndex: number, subtitleStreamIndex: number) => ({
  audioStreamIndex,
  subtitleStreamIndex,
  isTranscoded: false,
});

const advance = ({
  next = episode("ep2"),
  route,
  offline = true,
  downloaded = null,
  nextDownload,
}: {
  next?: BaseItemDto;
  route: { audioIndex: string; subtitleIndex: string };
  offline?: boolean;
  downloaded?: ReturnType<typeof recorded> | null;
  nextDownload?: Parameters<typeof adjacentItemRoute>[0]["nextDownload"];
}) =>
  adjacentItemRoute({
    item: next,
    settings: defaultValues,
    route: { ...route, bitrateValue: "" },
    offline,
    playing: { mediaSource: release("ep1-source"), downloaded },
    nextDownload,
    serverVersion: undefined,
  });

describe("moving to the next episode", () => {
  // A download opens with no track in its route: the record says which ones
  // play, and the player shows them. The next episode was handed the route's
  // blank instead, and played without the subtitles the viewer had on.
  test("carries the subtitle a download plays on to the next one", () => {
    const next = advance({
      route: { audioIndex: "", subtitleIndex: "" },
      downloaded: recorded(1, 3),
    });

    expect(next).toEqual(
      expect.objectContaining({
        offline: "true",
        itemId: "ep2",
        subtitleIndex: "3",
      }),
    );
  });

  test("carries a track picked in the route over the download's", () => {
    const next = advance({
      route: { audioIndex: "1", subtitleIndex: "-1" },
      downloaded: recorded(1, 3),
    });

    expect(next).toEqual(
      expect.objectContaining({ itemId: "ep2", subtitleIndex: "-1" }),
    );
  });

  // Online, a blank route is no selection to carry: the next episode starts
  // on its own default.
  test("carries nothing from a blank route online", () => {
    const next = advance({
      offline: false,
      route: { audioIndex: "", subtitleIndex: "" },
      next: {
        ...episode("ep2"),
        MediaSources: [
          { ...release("ep2-source"), DefaultSubtitleStreamIndex: 2 },
        ],
      },
    });

    expect(next).toEqual(
      expect.objectContaining({ itemId: "ep2", subtitleIndex: "2" }),
    );
    expect(next.offline).toBeUndefined();
  });

  // The next episode was downloaded as the second server version, a remux
  // with an extra audio track: its subtitles are numbered one higher than on
  // the first version, which the carry-over used to be resolved against.
  describe("when the next download is another version", () => {
    const remux: MediaSourceInfo = {
      Id: "ep2-remux",
      Name: "2160p",
      DefaultAudioStreamIndex: 1,
      DefaultSubtitleStreamIndex: -1,
      MediaStreams: [
        video,
        audio,
        { ...audio, Index: 2, Codec: "truehd" },
        subtitle(3, "eng"),
        subtitle(4, "fre"),
      ],
    };
    const next = {
      ...episode("ep2"),
      MediaSources: [release("ep2-source"), remux],
    };

    test("resolves the carry-over on the file it plays", () => {
      const route = advance({
        next,
        route: { audioIndex: "", subtitleIndex: "" },
        downloaded: recorded(1, 3),
        nextDownload: { mediaSource: remux, userData: recorded(1, 3) },
      });

      expect(route).toEqual(
        expect.objectContaining({
          mediaSourceId: "ep2-remux",
          subtitleIndex: "4",
        }),
      );
    });

    // Nothing names the episode playing's tracks, so nothing carries over:
    // the file plays the tracks its download recorded.
    test("keeps the tracks the download recorded when nothing carries over", () => {
      const route = advance({
        next,
        route: { audioIndex: "", subtitleIndex: "" },
        nextDownload: { mediaSource: remux, userData: recorded(2, 4) },
      });

      expect(route).toEqual(
        expect.objectContaining({
          mediaSourceId: "ep2-remux",
          audioIndex: "2",
          subtitleIndex: "4",
        }),
      );
    });
  });
});
