/**
 * The gallery's cards, built by the real adapters from made-up items, with
 * the made-up artwork put in afterwards.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import type { CardModel, UnitModel } from "@/adafin/media/cardModel";
import { fromJellyfin, unitFromJellyfin } from "@/adafin/media/fromJellyfin";
import {
  fromManhwaResume,
  fromManhwaSeries,
  unitFromManhwaChapter,
} from "@/adafin/media/fromManhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { SAMPLES, type SampleTitle, sampleArt } from "./sampleArt";

const MINUTE = 600_000_000;

/** Gallery cards open nothing. */
const withArt = <T extends CardModel>(
  card: T,
  sample: SampleTitle,
  variant = 0,
): T => ({
  ...card,
  route: undefined,
  poster: { ...card.poster, uri: sampleArt(sample, "poster") },
  wide: {
    ...card.wide,
    // A chapter's landscape box draws the cover inset; others a still.
    uri: sampleArt(
      sample,
      card.wide.fit === "inset" ? "poster" : "wide",
      variant,
    ),
  },
});

const episode = (overrides: Partial<BaseItemDto>): BaseItemDto => ({
  Id: "ep",
  Type: "Episode",
  SeriesName: "Saltwater Kings",
  ParentIndexNumber: 2,
  RunTimeTicks: 48 * MINUTE,
  ...overrides,
});

const series = (overrides: Partial<LibrarySeries>): LibrarySeries => ({
  id: "tidebound",
  title: "Tidebound",
  author: "Seo Ha-rin",
  status: "ONGOING",
  genres: ["Fantasy"],
  description: "",
  chapters: 54,
  read: 51,
  newChapters: [],
  resume: null,
  progressUnavailable: false,
  ...overrides,
});

const chapter = (
  number: number,
  overrides: Partial<Chapter> = {},
): Chapter => ({
  id: `ch-${number}`,
  number: String(number),
  numberSort: number,
  pagesCount: 63,
  ...overrides,
});

export const buildSamples = (t: TFunction) => {
  const api = undefined;
  const tidebound = series({
    resume: { bookId: "ch-52", number: "52", page: 14, pages: 63 },
  });

  const continueRow: CardModel[] = [
    withArt(
      fromJellyfin(
        episode({
          Id: "c1",
          IndexNumber: 4,
          Name: "The Undertow",
          UserData: { Key: "k", PlaybackPositionTicks: 30 * MINUTE },
        }),
        { api, t },
      )!,
      SAMPLES.saltwater,
      3,
    ),
    withArt(fromManhwaResume(tidebound, { t })!, SAMPLES.tidebound),
    withArt(
      fromJellyfin(
        {
          Id: "c3",
          Type: "Movie",
          Name: "Low Tide",
          RunTimeTicks: 114 * MINUTE,
          UserData: { Key: "k", PlaybackPositionTicks: 42 * MINUTE },
        },
        { api, t },
      )!,
      SAMPLES.lowtide,
      2,
    ),
    withArt(
      fromManhwaResume(
        series({
          id: "lantern",
          title: "The Ninth Lantern",
          resume: { bookId: "l12", number: "12", page: 0, pages: 40 },
        }),
        { t },
      )!,
      SAMPLES.lantern,
    ),
  ];

  const newForYou: CardModel[] = [
    withArt(
      fromManhwaSeries(series({ newChapters: ["53", "54"] }), { t }),
      SAMPLES.tidebound,
    ),
    withArt(
      fromJellyfin(
        { Id: "n2", Type: "Series", Name: "Saltwater Kings" },
        { api, t, newCount: 1 },
      )!,
      SAMPLES.saltwater,
    ),
    withArt(
      fromManhwaSeries(
        series({
          id: "ledger",
          title: "Moonlit Ledger",
          newChapters: ["88", "89", "90"],
        }),
        { t },
      ),
      SAMPLES.ledger,
    ),
  ];

  const posterStates: CardModel[] = [
    withArt(
      fromJellyfin(
        { Id: "p1", Type: "Movie", Name: "The Glass Orchard" },
        {
          api,
          t,
        },
      )!,
      SAMPLES.orchard,
    ),
    withArt(
      fromManhwaSeries(tidebound, { t, downloaded: true }),
      SAMPLES.tidebound,
    ),
    withArt(
      fromJellyfin(
        {
          Id: "p3",
          Type: "Movie",
          Name: "Low Tide",
          UserData: { Key: "k", Played: true },
        },
        { api, t, downloaded: true },
      )!,
      SAMPLES.lowtide,
    ),
    // No artwork: the title stands in.
    {
      ...fromJellyfin(
        { Id: "p4", Type: "Series", Name: "Signal Lost" },
        {
          api,
          t,
        },
      )!,
      route: undefined,
    },
  ];

  const episodes: UnitModel[] = [
    unitFromJellyfin(
      episode({
        Id: "e5",
        IndexNumber: 5,
        Name: "Riptide",
        UserData: { Key: "k" },
      }),
      { api, t, isNew: true },
    )!,
    unitFromJellyfin(
      episode({
        Id: "e4",
        IndexNumber: 4,
        Name: "The Undertow",
        UserData: { Key: "k", PlaybackPositionTicks: 30 * MINUTE },
      }),
      { api, t },
    )!,
    unitFromJellyfin(
      episode({
        Id: "e3",
        IndexNumber: 3,
        Name: "Harbour Lights",
        UserData: { Key: "k", Played: true },
      }),
      { api, t },
    )!,
    unitFromJellyfin(
      episode({
        Id: "e2",
        IndexNumber: 2,
        Name: "Slack Water",
        UserData: { Key: "k" },
      }),
      { api, t },
    )!,
  ].map((unit, i) => withArt(unit, SAMPLES.saltwater, i + 4));

  const chapterSeries = { ...tidebound, newChapters: ["54"] };
  const chapters: UnitModel[] = [
    unitFromManhwaChapter(chapter(54), chapterSeries, { t }),
    unitFromManhwaChapter(
      chapter(52, { progress: { page: 14, completed: false } }),
      chapterSeries,
      { t, downloaded: true },
    ),
    unitFromManhwaChapter(
      chapter(51, { progress: { page: 63, completed: true } }),
      chapterSeries,
      { t, downloaded: true },
    ),
    unitFromManhwaChapter(chapter(53), chapterSeries, { t }),
  ].map((unit) => withArt(unit, SAMPLES.tidebound));

  return { continueRow, newForYou, posterStates, episodes, chapters };
};
