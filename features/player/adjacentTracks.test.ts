import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { SubtitlePlaybackMode } from "@jellyfin/sdk/lib/generated-client/models";
import { clearMmkv } from "@/test-utils/mmkv";
import { defaultValues, type Settings } from "@/utils/atoms/settings";
import { rememberSeriesTrack } from "@/utils/seriesTrackMemory";
import { adjacentTracks } from "./adjacentTracks";
import {
  followsOffline,
  type NativePlayerCore,
  type NativeSession,
  tracksForNext,
} from "./native/session";

jest.mock("@/modules/mpv-player", () => ({}));

const source = (Id: string, ...languages: string[]): MediaSourceInfo => ({
  Id,
  Name: "1080p",
  DefaultAudioStreamIndex: 1,
  DefaultSubtitleStreamIndex: -1,
  MediaStreams: [
    { Type: "Video", Index: 0, Codec: "h264" },
    { Type: "Audio", Index: 1, Language: "jpn", Codec: "aac" },
    ...languages.map((Language, position) => ({
      Type: "Subtitle" as const,
      Index: position + 2,
      Language,
      Codec: "subrip",
      DisplayTitle: `${Language} - SUBRIP`,
    })),
  ],
});
const episode = (Id: string, ...languages: string[]): BaseItemDto => ({
  Id,
  Type: "Episode",
  SeriesId: "series-1",
  MediaSources: [source(`${Id}-source`, ...languages)],
});
const english: Partial<Settings> = {
  defaultSubtitleLanguage: { ThreeLetterISOLanguageName: "eng" },
};

const nextSubtitle = (
  playing: MediaSourceInfo,
  settings: Partial<Settings> = english,
) =>
  adjacentTracks({
    item: episode("ep2", "fre", "eng"),
    settings: { ...defaultValues, ...settings },
    previous: { audioIndex: 1, subtitleIndex: -1 },
    playing,
    offline: false,
  }).subtitleIndex;

beforeEach(() => clearMmkv());

describe("subtitles off on the episode before", () => {
  // One episode without English subtitles used to turn them off for the rest
  // of the show.
  test("come back when that file had none in the viewer's language", () => {
    expect(nextSubtitle(source("ep1"))).toBe(3);
    expect(nextSubtitle(source("ep1", "fre"))).toBe(3);
  });

  test("come back in the language the show was watched with", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "fre" });
    expect(nextSubtitle(source("ep1", "eng"))).toBe(2);
  });

  test("stay off when the viewer could have had them", () => {
    expect(nextSubtitle(source("ep1", "eng"))).toBe(-1);
  });

  test("stay off when the viewer turned them off for the show", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "off" });
    expect(nextSubtitle(source("ep1", "fre"))).toBe(-1);
  });

  test("stay off with subtitles off in Settings, or no language named", () => {
    expect(
      nextSubtitle(source("ep1"), {
        ...english,
        subtitleMode: SubtitlePlaybackMode.None,
      }),
    ).toBe(-1);
    expect(nextSubtitle(source("ep1"), {})).toBe(-1);
  });
});

describe("subtitles the app left off because the audio was understood", () => {
  const dubbed: MediaSourceInfo = {
    ...source("ep1", "est", "eng"),
    DefaultSubtitleStreamIndex: 2,
  };
  dubbed.MediaStreams = dubbed.MediaStreams?.map((stream) =>
    stream.Type === "Audio" ? { ...stream, Language: "eng" } : stream,
  );
  const next = (settings: Partial<Settings>, playing = dubbed) => {
    const item = episode("ep2", "est", "eng");
    item.MediaSources![0].DefaultSubtitleStreamIndex = 2;
    return adjacentTracks({
      item,
      settings: { ...defaultValues, ...settings },
      previous: { audioIndex: 1, subtitleIndex: -1 },
      playing,
      offline: false,
    }).subtitleIndex;
  };

  test("come on for the next episode in another language", () => {
    expect(next({})).toBe(3);
    expect(next({ subtitleMode: SubtitlePlaybackMode.Smart })).toBe(3);
  });

  test("come back after a file without any, with Always and no language", () => {
    expect(
      next({ subtitleMode: SubtitlePlaybackMode.Always }, source("ep1")),
    ).toBe(3);
  });

  test("stay off when the viewer turned off ones that had started", () => {
    const japanese = {
      ...source("ep1", "est", "eng"),
      DefaultSubtitleStreamIndex: 2,
    };
    expect(next({}, japanese)).toBe(-1);
  });
});

describe("the next episode's download", () => {
  const text = (Index: number, extra: object) => ({
    Type: "Subtitle" as const,
    Index,
    Language: "eng",
    IsTextSubtitleStream: true,
    ...extra,
  });
  const next = (
    streams: object[],
    subtitleStreamIndex: number,
    isTranscoded = false,
  ) =>
    adjacentTracks({
      item: episode("ep2", "eng"),
      settings: { ...defaultValues },
      previous: { audioIndex: 1, subtitleIndex: 2 },
      playing: source("ep1", "eng"),
      offline: true,
      nextDownload: {
        mediaSource: {
          Id: "ep2-download",
          MediaStreams: [{ Type: "Audio", Index: 1 }, ...streams],
        } as MediaSourceInfo,
        userData: { audioStreamIndex: 1, subtitleStreamIndex, isTranscoded },
      },
    }).subtitleIndex;

  test("keeps the subtitle burned into it, whatever was playing", () => {
    expect(
      next(
        [
          text(2, { DeliveryMethod: "External", DeliveryUrl: "file:///a.srt" }),
          text(3, { DeliveryMethod: "Encode", IsTextSubtitleStream: false }),
        ],
        3,
        true,
      ),
    ).toBe(3);
  });

  test("never starts with one that did not reach the phone", () => {
    expect(
      next([text(2, { DeliveryMethod: "External", DeliveryUrl: "/a.srt" })], 2),
    ).toBe(-1);
  });
});

describe("the native player's next episode", () => {
  const session = (over: Partial<NativeSession>) =>
    ({
      item: episode("ep1"),
      offline: false,
      stream: { mediaSource: source("ep1-source", "eng") },
      currentAudioIndex: 1,
      currentSubtitleIndex: -1,
      localSubtitle: null,
      ...over,
    }) as NativeSession;
  const core = (settings: Partial<Settings>, download?: object) =>
    ({
      settingsRef: { current: { ...defaultValues, ...settings } },
      env: {
        current: { downloads: { getDownloadedItemById: () => download } },
      },
    }) as unknown as NativePlayerCore;

  test("does not take a subtitle downloaded for this file as subtitles off", () => {
    const next = tracksForNext(
      core(english),
      session({ localSubtitle: { path: "a.srt", label: "a", active: true } }),
      episode("ep2", "fre", "eng"),
    );
    expect(next.subtitleIndex).toBe(3);
  });

  test("offline, plays the tracks its own download recorded", () => {
    const next = tracksForNext(
      core(
        { rememberSubtitleSelections: false, rememberAudioSelections: false },
        {
          mediaSource: source("ep2-remux", "eng", "ger", "fre"),
          userData: {
            audioStreamIndex: 1,
            subtitleStreamIndex: 4,
            isTranscoded: false,
          },
        },
      ),
      session({ offline: true }),
      episode("ep2", "fre", "eng"),
    );
    expect(next).toMatchObject({
      mediaSource: { Id: "ep2-remux" },
      subtitleIndex: 4,
    });
  });

  test("streams past the last download, and stays online once it does", () => {
    const next = episode("ep2");
    const download = { mediaSource: source("ep2-source") };
    const offline = session({ offline: true });
    expect(followsOffline(core({}, download), offline, next)).toBe(true);
    expect(followsOffline(core({}), offline, next)).toBe(false);
    expect(followsOffline(core({}, download), session({}), next)).toBe(false);
  });
});
