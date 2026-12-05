import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  MUSIC_NORMALIZATION_MAX_VOLUME,
  type MusicNormalizationMode,
} from "@/constants/Music";

/** Gains in dB, null until the server scanned the library. `AlbumNormalizationGain` (Jellyfin 12) is not in the SDK types yet. */
export type NormalizationGains = Pick<BaseItemDto, "NormalizationGain"> & {
  AlbumNormalizationGain?: number | null;
};

/** The same gains, under the names they ride on a queued player track. */
export interface TrackNormalizationGains {
  normalizationGain?: number;
  albumNormalizationGain?: number;
}

const usableGain = (gain: number | null | undefined): number | null =>
  typeof gain === "number" && Number.isFinite(gain) ? gain : null;

/** Only real gains: 0 dB is one, so a missing gain is left off rather than sent as a placeholder. */
export const toTrackNormalizationGains = (
  item: NormalizationGains,
): TrackNormalizationGains => {
  const gains: TrackNormalizationGains = {};
  const track = usableGain(item.NormalizationGain);
  const album = usableGain(item.AlbumNormalizationGain);
  if (track !== null) gains.normalizationGain = track;
  if (album !== null) gains.albumNormalizationGain = album;
  return gains;
};

/** The gain to apply, in dB, or null when the track is to be left alone. */
export const resolveNormalizationGainDb = (
  gains: TrackNormalizationGains | null | undefined,
  mode: MusicNormalizationMode,
): number | null => {
  if (!gains) return null;
  const track = usableGain(gains.normalizationGain);
  if (mode === "track") return track;
  if (mode === "album") {
    return usableGain(gains.albumNormalizationGain) ?? track;
  }
  // Off, and any value a stored or plugin supplied setting should not hold.
  return null;
};

/** dB to the linear factor the player volume takes, never above the ceiling. */
export const gainDbToVolume = (gainDb: number): number =>
  Math.min(10 ** (gainDb / 20), MUSIC_NORMALIZATION_MAX_VOLUME);

export const getNormalizationVolume = (
  gains: TrackNormalizationGains | null | undefined,
  mode: MusicNormalizationMode,
): number => {
  const gainDb = resolveNormalizationGainDb(gains, mode);
  return gainDb === null
    ? MUSIC_NORMALIZATION_MAX_VOLUME
    : gainDbToVolume(gainDb);
};
