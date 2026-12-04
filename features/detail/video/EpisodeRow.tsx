import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { UnitRow } from "@/design/components/UnitRow";
import { sizes } from "@/design/space";
import { useItemActionSheet } from "@/hooks/useItemActionSheet";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom } from "@/utils/atoms/api";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { VideoDownloadControl } from "./VideoDownload";

// `unavailable` ("Missing", "Not yet aired") replaces the status and drops the download.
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
