import type { TFunction } from "i18next";
import {
  type DownloadSummary,
  roundMinutesLeft,
} from "@/features/seerr/requestCard";
import { episodePosition, runtime, unbroken } from "@/utils/media/format";

const DAY_MINUTES = 24 * 60;

/** "about 20 min left"; nothing while the server can't say. */
export const downloadTimeLeft = (
  t: TFunction,
  { percent, minutesLeft }: DownloadSummary,
): string | undefined => {
  if (percent >= 100) return t("adafin.search.almost_ready");
  if (minutesLeft === undefined) return undefined;
  if (minutesLeft >= DAY_MINUTES) return t("adafin.search.over_a_day_left");
  return t("adafin.search.about_left", {
    time: unbroken(runtime(t, roundMinutesLeft(minutesLeft))),
  });
};

/** "S2 · E5" when a single episode is on its way. */
export const downloadWhere = (
  t: TFunction,
  { episode }: DownloadSummary,
): string | undefined =>
  episode && episodePosition(t, episode.season, episode.episode);

/** "62% downloaded · about 20 min left", for a line of its own. */
export const downloadLine = (t: TFunction, summary: DownloadSummary): string =>
  summary.percent >= 100
    ? t("adafin.search.almost_ready_line")
    : [
        t("adafin.search.percent_downloaded", { percent: summary.percent }),
        downloadTimeLeft(t, summary),
      ]
        .filter(Boolean)
        .join(" · ");
