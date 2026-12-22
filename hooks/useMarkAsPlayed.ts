import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { writeErrorLog } from "@/utils/log";
import { rememberPlayedMark } from "@/utils/playedActions";
import { useHaptic } from "./useHaptic";
import { usePlaybackManager } from "./usePlaybackManager";
import { useInvalidatePlaybackProgressCache } from "./useRevalidatePlaybackProgressCache";

const MARK_BATCH = 8;

/**
 * Marks the items it is handed, for a caller that learns them at the tap.
 * Resolves false when the server did not take them all.
 */
export const useMarkItemsPlayed = () => {
  const queryClient = useQueryClient();
  const lightHapticFeedback = useHaptic("light");
  const { markItemPlayed, markItemUnplayed } = usePlaybackManager();
  const invalidatePlaybackProgressCache = useInvalidatePlaybackProgressCache();

  return useCallback(
    async (
      items: readonly BaseItemDto[],
      played: boolean,
    ): Promise<boolean> => {
      lightHapticFeedback();

      const itemIds = items.map((item) => item.Id).filter(Boolean) as string[];

      const previousQueriesByItemId = itemIds.map((itemId) => ({
        itemId,
        queries: queryClient.getQueriesData<BaseItemDto | null>({
          queryKey: ["item", itemId],
        }),
      }));

      for (const itemId of itemIds) {
        queryClient.setQueriesData<BaseItemDto | null | undefined>(
          { queryKey: ["item", itemId] },
          (old) => {
            if (!old) return old;
            return {
              ...old,
              UserData: {
                Key: "",
                ...old.UserData,
                Played: played,
                PlaybackPositionTicks: 0,
                PlayedPercentage: 0,
              },
            };
          },
        );
      }

      try {
        // A few at a time: a long show at once would leave its last requests
        // waiting past their timeout.
        for (let at = 0; at < itemIds.length; at += MARK_BATCH) {
          await Promise.all(
            itemIds.slice(at, at + MARK_BATCH).map(async (id) => {
              await (played ? markItemPlayed(id) : markItemUnplayed(id));
              rememberPlayedMark(id, played);
            }),
          );
        }
        return true;
      } catch (error) {
        // The update is rolled back: without a report it fails without a trace.
        writeErrorLog("Marking item played/unplayed failed", error);
        for (const { queries } of previousQueriesByItemId) {
          for (const [queryKey, data] of queries) {
            queryClient.setQueryData(queryKey, data);
          }
        }
        return false;
      } finally {
        await invalidatePlaybackProgressCache();
        for (const itemId of itemIds) {
          queryClient.invalidateQueries({ queryKey: ["item", itemId] });
        }
      }
    },
    [
      invalidatePlaybackProgressCache,
      lightHapticFeedback,
      markItemPlayed,
      markItemUnplayed,
      queryClient,
    ],
  );
};

export const useMarkAsPlayed = (items: BaseItemDto[]) => {
  const mark = useMarkItemsPlayed();
  return useCallback((played: boolean) => mark(items, played), [mark, items]);
};
