import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { PlayOnButton, usePlayOnOffered } from "@/features/remote/PlayOnButton";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useDetailHeader } from "../useDetailHeader";

interface Options {
  /** What a group would queue from this page. */
  items?: BaseItemDto[];
  /** The page's name, for the bar and for a group. */
  title?: string | null;
  cast: boolean;
  syncPlay: boolean;
}

/**
 * A video page's header buttons, each only while there is something behind it:
 * Cast with something to play on, SyncPlay inside a group (the More menu
 * starts one). With neither there is no group at all, or iOS draws an empty pill.
 * Returns the handlers of `useDetailHeader`.
 */
export function useVideoHeaderActions({
  items,
  title,
  cast,
  syncPlay,
}: Options) {
  const playOnOffered = usePlayOnOffered();
  const { group, available } = useSyncPlay();
  const showCast = cast && playOnOffered;
  const showSyncPlay = syncPlay && available && Boolean(group);
  const headerRight = useCallback(
    () => (
      <HeaderButtonGroup>
        {showCast ? <PlayOnButton /> : null}
        {showSyncPlay ? <SyncPlayButton items={items} title={title} /> : null}
      </HeaderButtonGroup>
    ),
    [showCast, showSyncPlay, items, title],
  );
  const buttons = Number(showCast) + Number(showSyncPlay);
  return useDetailHeader(title, buttons > 0 ? headerRight : null, buttons);
}
