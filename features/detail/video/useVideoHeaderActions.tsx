import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { Platform } from "react-native";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { useCastOffered } from "@/features/casting/useCastOffered";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useDetailHeader } from "../useDetailHeader";

// Cast is off on TV, and TV never draws these pages.
const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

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
 * Cast with a Chromecast on the network, SyncPlay inside a group (the More menu
 * starts one). With neither there is no group at all, or iOS draws an empty pill.
 * Returns the handlers of `useDetailHeader`.
 */
export function useVideoHeaderActions({
  items,
  title,
  cast,
  syncPlay,
}: Options) {
  const castOffered = useCastOffered();
  const { group, available } = useSyncPlay();
  const showCast = Boolean(Chromecast) && cast && castOffered;
  const showSyncPlay = syncPlay && available && Boolean(group);
  const headerRight = useCallback(
    () => (
      <HeaderButtonGroup>
        {showCast ? <Chromecast.Chromecast /> : null}
        {showSyncPlay ? <SyncPlayButton items={items} title={title} /> : null}
      </HeaderButtonGroup>
    ),
    [showCast, showSyncPlay, items, title],
  );
  return useDetailHeader(title, showCast || showSyncPlay ? headerRight : null);
}
