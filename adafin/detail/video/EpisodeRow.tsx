import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { UnitRow } from "@/adafin/design/components/UnitRow";
import { sizes } from "@/adafin/design/space";
import { unitFromJellyfin } from "@/adafin/media/fromJellyfin";
import { useItemActionSheet } from "@/hooks/useItemActionSheet";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom } from "@/utils/atoms/api";
import { VideoDownloadControl } from "./VideoDownload";

/**
 * One episode on a show page (design brief §4.4 slot 6): the M7 unit row
 * with the episode's still, length and status, and upstream's download flow
 * behind Tide's control. A tap opens the episode's page, a long press
 * upstream's item sheet (mark watched or unwatched, favourite, and offline
 * the download's removal), as upstream's episode rows did.
 *
 * `unavailable` is "Missing" or "Not yet aired": such an episode offers no
 * download and says so in place of its status.
 */
export const EpisodeRow = memo(function EpisodeRow({
  episode,
  unavailable,
  offline,
}: {
  episode: BaseItemDto;
  unavailable?: string | null;
  offline: boolean;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { getDownloadedItemById } = useDownload();
  const showSheet = useItemActionSheet(episode);
  const downloaded = Boolean(episode.Id && getDownloadedItemById(episode.Id));

  const unit = useMemo(() => {
    const base = unitFromJellyfin(episode, {
      api,
      t,
      downloaded,
      wideWidth: sizes.unitThumbWidth,
    });
    if (!base || !unavailable) return base;
    return {
      ...base,
      statusLabel: unavailable,
      accessibilityLabel: `${base.accessibilityLabel}, ${unavailable}`,
    };
  }, [episode, api, t, downloaded, unavailable]);

  if (!unit) return null;
  return (
    <UnitRow
      unit={unit}
      onLongPress={() => void showSheet()}
      trailing={
        unavailable ? null : offline && !downloaded ? null : (
          <VideoDownloadControl item={episode} />
        )
      }
    />
  );
});
