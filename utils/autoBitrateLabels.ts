import type { TFunction } from "i18next";

export const autoBitrateRatioLabel = (ratio: number, language: string) =>
  new Intl.NumberFormat(language, { style: "percent" }).format(ratio);

// The inactivity timeout already names these durations, translated.
const TTL_KEYS: Record<number, string> = {
  15: "home.settings.security.inactivity_timeout.15_minutes",
  30: "home.settings.security.inactivity_timeout.30_minutes",
  60: "home.settings.security.inactivity_timeout.1_hour",
  240: "home.settings.security.inactivity_timeout.4_hours",
  1440: "home.settings.security.inactivity_timeout.24_hours",
};

export const autoBitrateTtlLabel = (t: TFunction, minutes: number): string =>
  TTL_KEYS[minutes] ? t(TTL_KEYS[minutes]) : `${minutes} min`;

export const autoBitrateFloorLabel = (t: TFunction, bitrate: number): string =>
  bitrate === 0
    ? t("home.settings.quality.in_network_min_none")
    : `${bitrate / 1_000_000} Mb/s`;

export const megabitsLabel = (bitrate: number, language: string) =>
  `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(
    bitrate / 1_000_000,
  )} Mb/s`;

/** A failed later measure shows next to the kept bitrate, which playback still uses. */
export const lastMeasureLabel = (
  t: TFunction,
  last: { bitrate?: number; failure?: string },
  language: string,
): string => {
  const bitrate =
    last.bitrate === undefined
      ? undefined
      : megabitsLabel(last.bitrate, language);
  if (last.failure !== undefined) {
    return bitrate === undefined
      ? t("home.settings.quality.last_measure_failed", { cause: last.failure })
      : t("home.settings.quality.last_measure_kept", {
          bitrate,
          cause: last.failure,
        });
  }
  return bitrate ?? t("home.settings.quality.last_measure_none");
};
