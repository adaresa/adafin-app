import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { UnitRow } from "@/design/components/UnitRow";
import { sizes } from "@/design/space";
import { useItemActionSheet } from "@/hooks/useItemActionSheet";
import { useMarkItemsPlayed } from "@/hooks/useMarkAsPlayed";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom } from "@/utils/atoms/api";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { earlierUnwatched } from "./earlierEpisodes";
import { episodeShort } from "./presentation";
import { VideoDownloadControl } from "./VideoDownload";

// `unavailable` ("Missing", "Not yet aired") replaces the status and drops the download.
export const EpisodeRow = memo(function EpisodeRow({
  episode,
  allEpisodes,
  unavailable,
  offline,
}: {
  episode: BaseItemDto;
  /** The whole show, for marking what comes before this one. */
  allEpisodes?: readonly BaseItemDto[];
  unavailable?: string | null;
  offline: boolean;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { getDownloadedItemById } = useDownload();
  // A new function each render: read at the tap.
  const mark = useMarkItemsPlayed();
  const markItems = useRef(mark);
  markItems.current = mark;

  const markEarlier = useCallback(() => {
    // Offline the show is only its downloads, so "earlier" would be a guess.
    const earlier = offline ? [] : earlierUnwatched(episode, allEpisodes);
    if (earlier.length === 0) return [];
    const run = async () => {
      if (await markItems.current(earlier, true)) return;
      Alert.alert(
        t("adafin.detail.mark_earlier_failed_title"),
        t("adafin.detail.mark_earlier_failed_message"),
      );
    };
    return [
      {
        label: t("adafin.detail.mark_earlier"),
        // Asked first: undoing it is one episode at a time.
        run: () =>
          Alert.alert(
            t("adafin.detail.mark_earlier_title"),
            t("adafin.detail.mark_earlier_message", {
              count: earlier.length,
              episode: episodeShort(t, episode),
            }),
            [
              { text: t("common.cancel"), style: "cancel" },
              { text: t("item_card.mark_played"), onPress: () => void run() },
            ],
          ),
      },
    ];
  }, [episode, allEpisodes, offline, t]);
  const showSheet = useItemActionSheet(episode, markEarlier);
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
