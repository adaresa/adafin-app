import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import { Platform } from "react-native";
import { episodePosition } from "@/utils/media/format";

/** The line over an episode's title in the native player: on a phone as the JS player writes it. */
export const episodeLine = (
  t: TFunction,
  { SeriesName, ParentIndexNumber, IndexNumber }: BaseItemDto,
): string => {
  const parts = Platform.isTV
    ? [
        SeriesName,
        ParentIndexNumber != null && IndexNumber != null
          ? `S${ParentIndexNumber}E${IndexNumber}`
          : undefined,
      ]
    : [episodePosition(t, ParentIndexNumber, IndexNumber), SeriesName];
  return parts.filter(Boolean).join(" · ");
};
