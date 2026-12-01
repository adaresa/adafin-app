/**
 * The progress language (design brief §4.3): "where you are · what's left",
 * with the same words for watching and reading except "Watched" and "Read".
 */
import type { TFunction } from "i18next";
import type { MediaKind } from "./cardModel";

/** Jellyfin's ticks are 100 ns. */
const TICKS_PER_MINUTE = 600_000_000;

/** Whole minutes in `ticks`, rounded up so a few seconds left is "1 min". */
export const ticksToMinutes = (ticks: number): number =>
  Math.max(0, Math.ceil(ticks / TICKS_PER_MINUTE));

export const mediaLabel = (t: TFunction, kind: MediaKind): string => {
  switch (kind) {
    case "movie":
      return t("adafin.media.kind_movie");
    case "show":
      return t("adafin.media.kind_show");
    case "manhwa":
      return t("adafin.media.kind_manhwa");
  }
};

/** "18 min left", "1 h 12 min left", "2 h left". */
export const timeLeft = (t: TFunction, minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t("adafin.media.minutes_left", { minutes });
  if (rest === 0) return t("adafin.media.hours_left", { hours });
  return t("adafin.media.hours_minutes_left", { hours, minutes: rest });
};

/** "48 min", "1 h 54 min", "2 h". */
export const runtime = (t: TFunction, minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t("adafin.media.runtime_minutes", { minutes });
  if (rest === 0) return t("adafin.media.runtime_hours", { hours });
  return t("adafin.media.runtime_hours_minutes", { hours, minutes: rest });
};

/** "S2 · E4", or "E4" for an episode without a season. */
export const episodePosition = (
  t: TFunction,
  season: number | null | undefined,
  episode: number | null | undefined,
): string | undefined => {
  if (episode == null) return undefined;
  if (season == null) return t("adafin.media.episode_only", { episode });
  return t("adafin.media.episode_position", { season, episode });
};

/** "Season 2, episode 4": what VoiceOver reads for "S2 · E4". */
export const episodePositionSpoken = (
  t: TFunction,
  season: number | null | undefined,
  episode: number | null | undefined,
): string | undefined => {
  if (episode == null) return undefined;
  if (season == null) return t("adafin.media.episode_only_spoken", { episode });
  return t("adafin.media.episode_position_spoken", { season, episode });
};

export const chapterLabel = (t: TFunction, number: string): string =>
  t("adafin.media.chapter", { number });

export const pagesLeft = (t: TFunction, count: number): string =>
  t("adafin.media.pages_left", { count });

/** The "N new" capsule: "New" for one, "3 new" for more. */
export const newBadgeLabel = (
  t: TFunction,
  count: number,
): string | undefined => {
  if (count <= 0) return undefined;
  return count === 1
    ? t("adafin.media.new")
    : t("adafin.media.new_count", { count });
};

/**
 * Chapter numbers in one phrase, as the bridge lists them (oldest first):
 * "Chapter 31", "Chapters 53, 54", and from three on the first and last,
 * "Chapters 88–90".
 */
export const chapterNumbers = (
  t: TFunction,
  numbers: readonly string[],
): string | undefined => {
  if (numbers.length === 0) return undefined;
  if (numbers.length === 1) return chapterLabel(t, numbers[0]);
  if (numbers.length === 2) {
    return t("adafin.media.chapters_list", { numbers: numbers.join(", ") });
  }
  return t("adafin.media.chapters_range", {
    first: numbers[0],
    last: numbers[numbers.length - 1],
  });
};

/** The finished word: "Watched" for video, "Read" for manhwa. */
export const finishedLabel = (t: TFunction, kind: MediaKind): string =>
  kind === "manhwa" ? t("adafin.media.read") : t("adafin.media.watched");

/** One VoiceOver sentence from a card's parts, skipping the empty ones. */
export const spoken = (...parts: (string | undefined | false)[]): string =>
  parts.filter((part): part is string => Boolean(part)).join(", ");
