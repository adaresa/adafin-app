import type { TFunction } from "i18next";
import { Platform } from "react-native";
import type { MediaKind } from "./cardModel";

const TICKS_PER_MINUTE = 600_000_000;

/** Rounded up so a few seconds left is "1 min". */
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
    case "music":
      return t("music.title");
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

export const runtime = (t: TFunction, minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t("adafin.media.runtime_minutes", { minutes });
  if (rest === 0) return t("adafin.media.runtime_hours", { hours });
  return t("adafin.media.runtime_hours_minutes", { hours, minutes: rest });
};

/** A length under a title to request. The phone and TV say it in minutes alone. */
export const requestRuntime = (t: TFunction, minutes: number): string =>
  Platform.OS === "web"
    ? runtime(t, minutes)
    : t("adafin.search.runtime", { minutes });

/** "S2 · E4", or "E4" without a season. */
export const episodePosition = (
  t: TFunction,
  season: number | null | undefined,
  episode: number | null | undefined,
): string | undefined => {
  if (episode == null) return undefined;
  if (season == null) return t("adafin.media.episode_only", { episode });
  return t("adafin.media.episode_position", { season, episode });
};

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

export const newBadgeLabel = (
  t: TFunction,
  count: number,
): string | undefined => {
  if (count <= 0) return undefined;
  return count === 1
    ? t("adafin.media.new")
    : t("adafin.media.new_count", { count });
};

/** Oldest first: "Chapter 31", "Chapters 53, 54", from three on "Chapters 88–90". */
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

export const finishedLabel = (t: TFunction, kind: MediaKind): string =>
  kind === "manhwa" ? t("adafin.media.read") : t("adafin.media.watched");

/** Kept on one line: "Jan 4", "1 h 20 min". */
export const unbroken = (text: string): string =>
  text.replaceAll(" ", "\u00a0");

export const spoken = (...parts: (string | undefined | false)[]): string =>
  parts.filter((part): part is string => Boolean(part)).join(", ");
