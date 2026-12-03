import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useCallback, useMemo } from "react";
import { useCastOrDevicePlay } from "@/components/PlayButton";
import useRouter from "@/hooks/useAppRouter";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import type { HomeAction } from "./cards";

/**
 * What Home's taps do: Resume and Play start the player at the item's saved
 * place (the player's entry point, as a top shelf link does: no position
 * means "where you left off", the default tracks from the settings, SyncPlay
 * and the native player handled there); anything else opens a page, the
 * reader among them at its saved page.
 *
 * With a Chromecast connected, Resume and Play first ask "Chromecast or this
 * device", through the detail page's own flow (`useCastOrDevicePlay`).
 * A downloaded copy played offline never asks.
 */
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
