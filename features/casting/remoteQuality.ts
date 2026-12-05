import {
  CHROMECAST_STICK_AUTO_MAX_BITRATE,
  CHROMECAST_STICK_MODEL,
} from "@/constants/Cast";

/** On a Chromecast stick the measure is capped, and the cap stands in for a failed one. */
export const autoBitrateOn = (
  measured: number | undefined,
  model: string | null | undefined,
): number | undefined =>
  model === CHROMECAST_STICK_MODEL
    ? Math.min(
        measured ?? CHROMECAST_STICK_AUTO_MAX_BITRATE,
        CHROMECAST_STICK_AUTO_MAX_BITRATE,
      )
    : measured;
