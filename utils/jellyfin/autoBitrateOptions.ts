import {
  BITRATE_DETECTION_TTL_MS,
  DETECTED_BITRATE_RATIO,
  IN_NETWORK_MIN_BITRATE,
} from "@/constants/Bitrate";
import type { Settings } from "@/utils/atoms/settings";

export type AutoBitrateOptions = {
  /** The share of the measured rate a stream may take. */
  ratio: number;
  ttlMs: number;
  /** The least a client in the server's network is given; 0 gives none. */
  inNetworkMinBitrate: number;
};

type AutoBitrateSettings = Partial<
  Pick<
    Settings,
    "autoBitrateRatio" | "autoBitrateTtlMinutes" | "autoBitrateInNetworkMin"
  >
>;

/** jellyfin-web's choices where the settings have none. */
export const autoBitrateOptions = (
  settings: AutoBitrateSettings | null | undefined,
): AutoBitrateOptions => ({
  ratio: settings?.autoBitrateRatio ?? DETECTED_BITRATE_RATIO,
  ttlMs:
    settings?.autoBitrateTtlMinutes === undefined
      ? BITRATE_DETECTION_TTL_MS
      : settings.autoBitrateTtlMinutes * 60_000,
  inNetworkMinBitrate:
    settings?.autoBitrateInNetworkMin ?? IN_NETWORK_MIN_BITRATE,
});
