import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useCallback } from "react";
import useRouter from "@/hooks/useAppRouter";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import type { HomeAction } from "./cards";

/**
 * What Home's taps do: Resume and Play start the player at the item's saved
 * place (upstream's entry point, as a top shelf link does: no position means
 * "where you left off", the default tracks from the settings, SyncPlay and the
 * native player handled there); anything else opens a page, the reader among
 * them at its saved page.
 */
export const useHomeActions = () => {
  const router = useRouter();
  const playMedia = usePlayMedia();

  const play = useCallback(
    (item: BaseItemDto, offline = false) => {
      if (!item.Id) return;
      void playMedia({ itemId: item.Id, offline }, { item });
    },
    [playMedia],
  );

  const open = useCallback((href: Href) => router.push(href), [router]);

  const run = useCallback(
    (action: HomeAction) => {
      if (action.kind === "play") play(action.item);
      else open(action.href);
    },
    [play, open],
  );

  return { play, open, run };
};
