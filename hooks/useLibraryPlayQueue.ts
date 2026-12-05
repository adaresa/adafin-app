import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { NavigationContext } from "expo-router/react-navigation";
import { useAtomValue } from "jotai";
import { useCallback, useContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import {
  buildLibraryQueueQuery,
  type LibraryItemsFilter,
  libraryLanguageOptions,
} from "@/features/watch/library/libraryItemsQuery";
import { useShuffleQueue } from "@/hooks/useShuffleQueue";
import { apiAtom } from "@/providers/JellyfinProvider";
import { writeErrorLog } from "@/utils/log";

/** Play All and Shuffle: queues what the filters select and plays the first. */
export const useLibraryPlayQueue = (filter: LibraryItemsFilter | null) => {
  const api = useAtomValue(apiAtom);
  const { t } = useTranslation();
  const { startQueue } = useShuffleQueue();
  const navigation = useContext(NavigationContext);
  const [isStarting, setIsStarting] = useState(false);
  // State lags a render, long enough for a second tap to open a second player.
  const startingRef = useRef(false);

  const start = useCallback(
    async (shuffle: boolean) => {
      if (!api || !filter || startingRef.current) return;
      startingRef.current = true;
      setIsStarting(true);
      try {
        const response = await getLibraryApi(api).getItems(
          buildLibraryQueueQuery(filter, { shuffle }),
          libraryLanguageOptions(filter),
        );
        // The user left the page, or an earlier tap already opened the player.
        if (navigation?.isFocused?.() === false) return;
        // Empty for an audio playlist, or a library whose last match just went.
        if (!startQueue(response.data.Items ?? [])) {
          toast(t("library.no_results"));
        }
      } catch (error) {
        writeErrorLog("Library play queue failed to start", error);
        toast.error(t("common.something_went_wrong"));
      } finally {
        startingRef.current = false;
        setIsStarting(false);
      }
    },
    [api, filter, startQueue, t, navigation],
  );

  const playAll = useCallback(() => start(false), [start]);
  const shuffle = useCallback(() => start(true), [start]);

  return { playAll, shuffle, isStarting };
};
