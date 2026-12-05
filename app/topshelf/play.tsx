import {
  type Href,
  useLocalSearchParams,
  useRootNavigationState,
} from "expo-router";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import useRouter from "@/hooks/useAppRouter";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import {
  getTopShelfPlayLanding,
  lookUpTopShelfPlayItem,
} from "@/utils/tvDiscovery/playLanding";

export default function TopShelfPlayRedirect() {
  const router = useRouter();
  const playMedia = usePlayMedia();
  const rootNavigationState = useRootNavigationState();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { id } = useLocalSearchParams<{
    id?: string;
  }>();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!rootNavigationState?.key || startedRef.current) {
      return;
    }
    startedRef.current = true;

    if (!id) {
      router.replace("/(auth)/(tabs)/(home)");
      return;
    }

    void (async () => {
      // The link carries only an id. An older build's tile can point a series or season
      // here, which the player cannot show: open the page the tile's own route leads to.
      const item = await lookUpTopShelfPlayItem({
        api,
        userId: user?.Id,
        itemId: id,
      });
      const landing = getTopShelfPlayLanding(item);
      if (landing) {
        // Untyped path; `withAnchor` puts Home under the page, as in item.tsx.
        router.replace(landing as Href, { withAnchor: true });
        return;
      }

      // Land on Home first so the player has a screen underneath.
      router.replace("/(auth)/(tabs)/(home)");
      void playMedia({ itemId: id, offline: false }, { item });
    })();
  }, [api, id, rootNavigationState?.key, router, playMedia, user?.Id]);

  return <View style={{ flex: 1, backgroundColor: "#000" }} />;
}
