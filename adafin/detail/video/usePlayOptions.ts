import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useMemo, useState } from "react";
import type { SelectedOptions } from "@/components/ItemContent";
import useDefaultPlaySettings from "@/hooks/useDefaultPlaySettings";
import { useVersionItemState } from "@/hooks/useVersionItem";
import { useDownload } from "@/providers/DownloadProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSettings } from "@/utils/atoms/settings";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";

/**
 * What Play starts with on a film or an episode page: quality, version,
 * audio and subtitles, from the settings' defaults and then the More menu's
 * choices. Upstream `ItemContent`'s state, moved with the page shell: the
 * template replaces the page, not how playback is chosen.
 *
 * - A download pins the tracks it was pulled with; offline, those win.
 * - On Jellyfin 12 each version keeps its own resume point and played state:
 *   `playItem` is the item as the chosen version has it, and `pending` is
 *   true while that is still loading.
 */
export function usePlayOptions(
  item: BaseItemDto | null | undefined,
  itemWithSources: BaseItemDto | null | undefined,
) {
  const isOffline = useOfflineMode();
  const { settings } = useSettings();
  const { getDownloadedItemById } = useDownload();
  const downloadedTracks =
    isOffline && item?.Id
      ? getDownloadedItemById(item.Id)?.userData
      : undefined;

  const [selectedOptions, setSelectedOptions] = useState<
    SelectedOptions | undefined
  >(undefined);

  const isDownloaded = !!item?.Id && !!getDownloadedItemById(item.Id);
  const { versionItem, isPending } = useVersionItemState(
    item,
    itemWithSources?.MediaSources,
    isDownloaded ? undefined : selectedOptions?.mediaSource?.Id,
  );
  const playItem = useMemo(
    () =>
      item && versionItem && versionItem !== item
        ? {
            ...item,
            RunTimeTicks: getPlayingRunTimeTicks(item, versionItem),
            UserData: versionItem.UserData,
          }
        : item,
    [item, versionItem],
  );

  const {
    defaultAudioIndex,
    defaultBitrate,
    defaultMediaSource,
    defaultSubtitleIndex,
  } = useDefaultPlaySettings(itemWithSources ?? item, settings);

  useEffect(() => {
    setSelectedOptions({
      bitrate: defaultBitrate,
      mediaSource: defaultMediaSource ?? undefined,
      subtitleIndex:
        downloadedTracks?.subtitleStreamIndex ?? defaultSubtitleIndex ?? -1,
      audioIndex: downloadedTracks?.audioStreamIndex ?? defaultAudioIndex,
    });
  }, [
    defaultAudioIndex,
    defaultBitrate,
    defaultSubtitleIndex,
    defaultMediaSource,
    downloadedTracks,
  ]);

  return {
    selectedOptions,
    setSelectedOptions,
    playItem,
    versionItem,
    pending: isPending,
  };
}
