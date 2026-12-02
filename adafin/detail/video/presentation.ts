/**
 * The detail template's words for a film, a show and an episode (design
 * brief §4.3 and §4.4): the eyebrow, the meta line, the primary button and
 * the progress line. Pure, so the page's language is pinned by tests.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import {
  finishedLabel,
  runtime,
  ticksToMinutes,
  timeLeft,
} from "@/adafin/media/format";

/** "S2 E4", or "E4" for an episode without a season. */
export const episodeShort = (
  t: TFunction,
  item: Pick<BaseItemDto, "ParentIndexNumber" | "IndexNumber">,
): string | undefined => {
  if (item.IndexNumber == null) return undefined;
  if (item.ParentIndexNumber == null) {
    return t("adafin.detail.episode_short_only", { episode: item.IndexNumber });
  }
  return t("adafin.detail.episode_short", {
    season: item.ParentIndexNumber,
    episode: item.IndexNumber,
  });
};

const year = (date: string | null | undefined): string | undefined => {
  if (!date) return undefined;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? undefined
    : String(parsed.getUTCFullYear());
};

/** "2019", "2019–2023", or "2019–" for a show still airing. */
export const yearSpan = (
  item: Pick<
    BaseItemDto,
    "StartDate" | "EndDate" | "ProductionYear" | "PremiereDate" | "Status"
  >,
): string | undefined => {
  const start =
    year(item.StartDate) ??
    year(item.PremiereDate) ??
    (item.ProductionYear ? String(item.ProductionYear) : undefined);
  const end = year(item.EndDate);
  if (!start) return end;
  if (end && end !== start) return `${start}–${end}`;
  if (!end && item.Status === "Continuing") return `${start}–`;
  return start;
};

const minutesOf = (item: Pick<BaseItemDto, "RunTimeTicks">) =>
  item.RunTimeTicks ? ticksToMinutes(item.RunTimeTicks) : 0;

/**
 * The one meta line (brief §4.4 slot 2): year · genre · rating, then the
 * seasons for a show, the length for a film, the series for an episode.
 */
export const videoMeta = (
  t: TFunction,
  item: BaseItemDto,
  seasonCount?: number,
): string[] => {
  const genre = item.Genres?.[0];
  const rating = item.OfficialRating ?? undefined;
  const minutes = minutesOf(item);
  const length = minutes > 0 ? runtime(t, minutes) : undefined;
  switch (item.Type) {
    case "Series":
      return [
        yearSpan(item),
        genre,
        rating,
        seasonCount
          ? t("adafin.detail.seasons_count", { count: seasonCount })
          : undefined,
      ].filter((part): part is string => Boolean(part));
    case "Episode":
      return [
        item.SeriesName ?? undefined,
        year(item.PremiereDate),
        length,
      ].filter((part): part is string => Boolean(part));
    default:
      return [yearSpan(item), genre, rating, length].filter(
        (part): part is string => Boolean(part),
      );
  }
};

/** The kind marker's words: "Show", "Movie", "Show · S2 E4". */
export const videoEyebrow = (t: TFunction, item: BaseItemDto): string => {
  if (item.Type === "Episode") {
    const where = episodeShort(t, item);
    const show = t("adafin.media.kind_show");
    return where ? `${show} · ${where}` : show;
  }
  if (item.Type === "Series") return t("adafin.media.kind_show");
  return t("adafin.media.kind_movie");
};

const positionOf = (item: BaseItemDto) =>
  item.UserData?.PlaybackPositionTicks ?? 0;

export interface PrimaryText {
  label: string;
  /** The progress line's right side: "18 min left", "Watched". */
  side?: string;
  /** 0–1, for a title in progress or finished. */
  fraction?: number;
}

/**
 * The primary button for one video (a film, an episode, or a show's next
 * episode): "Resume" or "Play", with the episode for a show, and what's left.
 */
export const playText = (
  t: TFunction,
  item: BaseItemDto,
  { forSeries = false }: { forSeries?: boolean } = {},
): PrimaryText => {
  const where = forSeries ? episodeShort(t, item) : undefined;
  const position = positionOf(item);
  const length = item.RunTimeTicks ?? 0;
  const resuming = !item.UserData?.Played && position > 0;
  const verb = resuming ? "resume" : "play";
  const label = where
    ? t(`adafin.detail.${verb}_at`, { where })
    : t(`adafin.detail.${verb}`);
  if (item.UserData?.Played) {
    return {
      label,
      side: forSeries ? undefined : finishedLabel(t, "show"),
      fraction: forSeries ? undefined : 1,
    };
  }
  if (resuming && length > 0) {
    return {
      label,
      side: timeLeft(t, ticksToMinutes(length - position)),
      fraction: Math.min(1, position / length),
    };
  }
  return { label };
};

/** Whether an episode can be counted: one with a file, aired. */
const counts = (episode: BaseItemDto) => episode.LocationType !== "Virtual";

/** "12 of 18 episodes watched" for a show (brief §4.3), with its share. */
export const seriesProgress = (
  t: TFunction,
  episodes: readonly BaseItemDto[] | undefined,
): { line?: string; fraction?: number } => {
  const real = (episodes ?? []).filter(counts);
  if (real.length === 0) return {};
  const watched = real.filter((episode) => episode.UserData?.Played).length;
  return {
    line: t("adafin.detail.episodes_watched", {
      watched,
      count: real.length,
    }),
    fraction: watched / real.length,
  };
};
