import type { MediaStream } from "@jellyfin/sdk/lib/generated-client";
import { getLocales } from "expo-localization";
import { userAtom } from "@/utils/atoms/api";
import { store } from "@/utils/store";
import {
  accountLeavesSubtitlesOpen,
  deviceLanguages,
  subtitlesForDevice,
} from "./deviceSubtitles";

jest.mock("expo-localization", () => ({ getLocales: jest.fn() }));

const locales = (...tags: string[]) =>
  (getLocales as jest.Mock).mockReturnValue(
    tags.map((languageTag) => ({
      languageTag,
      languageCode: languageTag.split("-")[0],
    })),
  );

const sub = (
  Index: number,
  Language: string | undefined,
  extra: Partial<MediaStream> = {},
): MediaStream => ({ Type: "Subtitle", Index, Language, ...extra });

const pick = (
  streams: MediaStream[],
  serverIndex: number,
  audio: string | undefined,
) => subtitlesForDevice(streams, serverIndex, audio, deviceLanguages());

beforeEach(() => locales("en-US"));

describe("subtitlesForDevice", () => {
  const estonian = sub(2, "est", { IsDefault: true });

  test("an English show on an English phone starts without Estonian", () => {
    expect(pick([estonian, sub(3, "eng")], 2, "eng")).toBe(-1);
  });

  test("the lines translated by a forced track in the phone's language stay", () => {
    const forced = sub(4, "eng", { IsForced: true });
    expect(pick([estonian, sub(3, "eng"), forced], 2, "eng")).toBe(4);
  });

  test("a show in another language gets the phone's language, in full", () => {
    const forced = sub(3, "eng", { IsForced: true });
    expect(pick([estonian, forced, sub(4, "eng")], 2, "jpn")).toBe(4);
  });

  test("a second language of the phone counts too", () => {
    locales("en-US", "et-EE");
    expect(pick([estonian, sub(3, "eng")], 2, "eng")).toBe(2);
  });

  test("nothing in the phone's language: the server's pick is better than none", () => {
    expect(pick([estonian], 2, "jpn")).toBe(2);
  });

  test("the server's off stays off, and an unnamed language is left alone", () => {
    expect(pick([sub(3, "eng")], -1, "jpn")).toBe(-1);
    expect(pick([sub(2, undefined)], 2, "eng")).toBe(2);
    expect(pick([sub(2, "und")], 2, "eng")).toBe(2);
  });

  test("regions and Norwegian's two written forms are the same language", () => {
    expect(pick([sub(2, "en-GB")], 2, "jpn")).toBe(2);
    locales("nb-NO");
    expect(pick([sub(2, "nor")], 2, "eng")).toBe(2);
  });
});

test("an account that chose on the server keeps the server's pick", () => {
  const account = (Configuration: object) =>
    store.set(userAtom, { Id: "u", Configuration } as never);
  account({ SubtitleMode: "Default", SubtitleLanguagePreference: "" });
  expect(accountLeavesSubtitlesOpen()).toBe(true);
  account({ SubtitleMode: "Default", SubtitleLanguagePreference: "est" });
  expect(accountLeavesSubtitlesOpen()).toBe(false);
  account({ SubtitleMode: "Always" });
  expect(accountLeavesSubtitlesOpen()).toBe(false);
});
