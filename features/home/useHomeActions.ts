import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useCallback, useMemo } from "react";
import { useCastOrDevicePlay } from "@/components/PlayButton";
import useRouter from "@/hooks/useAppRouter";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import type { HomeAction } from "./cards";

// Play goes through the player's entry point with no position ("where you
// left off"); with a Chromecast connected it asks first, unless offline.
export const useHomeActions = () => {
  const router = useRouter();
  const playMedia = usePlayMedia();
  const castOrDevice = useCastOrDevicePlay();

  const play = useCallback(
    (item: BaseItemDto, offline = false) => {
      if (!item.Id) return;
      if (offline) {
        void playMedia({ itemId: item.Id, offline }, { item });
        return;
      }
      void castOrDevice({
        item,
        playRequest: { itemId: item.Id, offline: false },
        positionTicks: item.UserData?.PlaybackPositionTicks ?? 0,
      });
    },
    [playMedia, castOrDevice],
  );

  const open = useCallback((href: Href) => router.push(href), [router]);

  const run = useCallback(
    (action: HomeAction) => {
      if (action.kind === "play") play(action.item);
      else open(action.href);
    },
    [play, open],
  );

  return useMemo(() => ({ play, open, run }), [play, open, run]);
};
