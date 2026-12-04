import type { TFunction } from "i18next";
import {
  AUTO_BITRATE_KEY,
  AUTO_BITRATE_VALUE,
  MAX_BITRATE_KEY,
  MAX_BITRATE_VALUE,
  NATIVE_AUTO_QUALITY_INDEX,
  NATIVE_MAX_QUALITY_INDEX,
} from "@/constants/Bitrate";
import { BITRATES, type Bitrate } from "@/constants/Playback";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";

export const formatBitrate = (bitrate?: number | null) => {
  if (!bitrate) return "N/A";

  const sizes = ["bps", "Kbps", "Mbps", "Gbps", "Tbps"];
  if (bitrate === 0) return "0 bps";
  const i = Number.parseInt(
    Math.floor(Math.log(bitrate) / Math.log(1000)).toString(),
    10,
  );
  return `${Math.round((bitrate / 1000 ** i) * 100) / 100} ${sizes[i]}`;
};

export const AUTO_BITRATE: Bitrate = {
  key: AUTO_BITRATE_KEY,
  value: undefined,
};
export const MAX_BITRATE: Bitrate = { key: MAX_BITRATE_KEY, value: undefined };

/** The default, Auto, first. */
export const PLAYBACK_BITRATES: Bitrate[] = [AUTO_BITRATE, ...BITRATES];

/** A bitrate in bit/s, Auto, or Max (no cap); none plays at the default. */
export type BitrateRequest =
  | number
  | typeof AUTO_BITRATE_VALUE
  | typeof MAX_BITRATE_VALUE;

/** Live TV plays uncapped unless a bitrate was picked by hand: Auto never measures for it. */
export const liveTvBitrateRequest = <T extends BitrateRequest | undefined>(
  item: { Type?: string | null } | null | undefined,
  request: T,
): T | typeof MAX_BITRATE_VALUE =>
  isLiveTvItem(item) &&
  (request === undefined || request === AUTO_BITRATE_VALUE)
    ? MAX_BITRATE_VALUE
    : request;

/** By key: neither Auto nor Max has a bitrate. */
const isAutoBitrate = (bitrate?: Pick<Bitrate, "key"> | null) =>
  bitrate?.key === AUTO_BITRATE_KEY;

export const toBitrateRequest = (bitrate: Bitrate): BitrateRequest => {
  if (isAutoBitrate(bitrate)) return AUTO_BITRATE_VALUE;
  return bitrate.value ?? MAX_BITRATE_VALUE;
};

export const toBitrateParam = (bitrate: Bitrate): string =>
  toBitrateRequest(bitrate).toString();

export const parseBitrateParam = (
  param?: string | null,
): BitrateRequest | undefined => {
  if (param === AUTO_BITRATE_VALUE || param === MAX_BITRATE_VALUE) {
    return param;
  }
  const bitrate = param ? Number.parseInt(param, 10) : Number.NaN;
  return Number.isFinite(bitrate) ? bitrate : undefined;
};

/** The default covers plays started with none: a remote Play command, Top Shelf, SyncPlay. */
export const withDefaultBitrate = (
  request: BitrateRequest | undefined,
  defaultBitrate: Bitrate | null | undefined,
): BitrateRequest =>
  request ?? toBitrateRequest(defaultBitrate ?? AUTO_BITRATE);

export const routeBitrateParam = (
  param: string | null | undefined,
  defaultBitrate: Bitrate | null | undefined,
  item?: { Type?: string | null } | null,
): string =>
  withDefaultBitrate(
    liveTvBitrateRequest(item, parseBitrateParam(param)),
    defaultBitrate,
  ).toString();

export const playerQualityOptions = (
  t: TFunction,
  routeParam: string | null | undefined,
  defaultBitrate: Bitrate | null | undefined,
  item?: { Type?: string | null } | null,
) => {
  const playing = routeBitrateParam(routeParam, defaultBitrate, item);
  return PLAYBACK_BITRATES.map((bitrate) => ({
    label: bitrateLabel(t, bitrate),
    value: toBitrateParam(bitrate),
    selected: playing === toBitrateParam(bitrate),
  }));
};

export const toNativeQualityIndex = (request: BitrateRequest): number => {
  if (request === AUTO_BITRATE_VALUE) return NATIVE_AUTO_QUALITY_INDEX;
  return request === MAX_BITRATE_VALUE ? NATIVE_MAX_QUALITY_INDEX : request;
};

export const fromNativeQualityIndex = (index: number): BitrateRequest => {
  if (index === NATIVE_AUTO_QUALITY_INDEX) return AUTO_BITRATE_VALUE;
  return index === NATIVE_MAX_QUALITY_INDEX ? MAX_BITRATE_VALUE : index;
};

/** A download has no connection to adapt to: Auto is Max. */
export const toDownloadBitrate = (bitrate: Bitrate): Bitrate =>
  isAutoBitrate(bitrate) ? MAX_BITRATE : bitrate;

/** Other qualities are named by their key in every language. */
export const bitrateLabel = (t: TFunction, bitrate: Bitrate): string =>
  isAutoBitrate(bitrate) ? t("item_card.quality_auto") : bitrate.key;
