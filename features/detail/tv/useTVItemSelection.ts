import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useState } from "react";
import type { SelectedOptions } from "@/components/ItemContent";
import useDefaultPlaySettings from "@/hooks/useDefaultPlaySettings";
import { useVersionItemState } from "@/hooks/useVersionItem";
import type { Settings } from "@/utils/atoms/settings";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";

interface Options {
  item: BaseItemDto | null | undefined;
  itemWithSources: BaseItemDto | null | undefined;
  settings: Settings;
  /** The tracks a download was pulled with, which the local file is limited to. */
  downloadedTracks:
    | { audioStreamIndex?: number; subtitleStreamIndex?: number }
    | undefined;
}

/** The version, quality and tracks to play, seeded from the defaults. */
export function useTVItemSelection({
  item,
  itemWithSources,
  settings,
  downloadedTracks,
}: Options) {
  const [selectedOptions, setSelectedOptions] = useState<
    SelectedOptions | undefined
  >(undefined);

  // On Jellyfin 12 each version keeps its own resume point and played
  // state, so those read the selected version's UserData.
  const { versionItem, isPending: isVersionPending } = useVersionItemState(
    item,
    itemWithSources?.MediaSources,
    selectedOptions?.mediaSource?.Id,
  );
  const userData = versionItem?.UserData;
  // A version's resume point is against its own runtime.
  const runTimeTicks = item
    ? getPlayingRunTimeTicks(item, versionItem)
    : undefined;

  const {
    defaultAudioIndex,
    defaultBitrate,
    defaultMediaSource,
    defaultSubtitleIndex,
  } = useDefaultPlaySettings(itemWithSources ?? item, settings);

  useEffect(() => {
    setSelectedOptions(() => ({
      bitrate: defaultBitrate,
      mediaSource: defaultMediaSource ?? undefined,
      subtitleIndex:
        downloadedTracks?.subtitleStreamIndex ?? defaultSubtitleIndex ?? -1,
      audioIndex: downloadedTracks?.audioStreamIndex ?? defaultAudioIndex,
    }));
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
    versionItem,
    isVersionPending,
    userData,
    runTimeTicks,
  };
}
