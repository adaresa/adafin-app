import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import {
  DraggableQueueList,
  type QueueRow,
} from "@/components/common/DraggableQueueList";
import { TideText } from "@/design/components/TideText";
import { layout, radii } from "@/design/space";
import {
  type SyncPlayQueueItems,
  syncPlayQueuePosterUrl,
  syncPlayQueueSubtitle,
  syncPlayQueueTitle,
} from "@/features/syncplay/queueDisplay";
import type { SyncPlayQueueItem } from "@/features/syncplay/types";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";

/** The group's queue in the music player's layout. The server owns the order: a drag is a request, corrected by the answer. */
export function SyncPlayQueue({
  items,
  onDragActiveChange,
}: {
  items: SyncPlayQueueItems;
  /** See DraggableQueueList: the sheet around this stops scrolling meanwhile. */
  onDragActiveChange?: (active: boolean) => void;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const sync = useSyncPlay();
  const { group, connected, busy, playlist, currentPlaylistItemId } = sync;
  const [dragged, setDragged] = useState<SyncPlayQueueItem[] | null>(null);
  const disabled = !group || !connected || busy;

  // Whatever the server says replaces the order a drag left on screen.
  useEffect(() => {
    setDragged(null);
  }, [playlist]);

  const entries = dragged ?? playlist;
  const rows = useMemo<QueueRow[]>(
    () =>
      entries.map((entry) => {
        const item = items[entry.ItemId];
        return {
          key: entry.PlaylistItemId,
          title: syncPlayQueueTitle(t, item),
          subtitle: item ? syncPlayQueueSubtitle(item) : undefined,
          imageUrl: syncPlayQueuePosterUrl(api, item),
        };
      }),
    [entries, items, api, t],
  );

  const move = useCallback(
    (from: number, to: number) => {
      const next = [...entries];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setDragged(next);
      void sync
        .movePlaylistItem(moved.PlaylistItemId, to)
        // A refused move sends no queue update; a copy, not null, re-renders the server's order.
        .catch(() =>
          setDragged((current) => (current === next ? [...playlist] : current)),
        );
    },
    [entries, playlist, sync.movePlaylistItem],
  );

  if (!group) return null;

  return (
    <View>
      <TideText
        variant='secondary'
        color='text2'
        accessibilityRole='header'
        style={styles.title}
      >
        {t("syncplay.queue")}
      </TideText>
      <View style={styles.list}>
        <DraggableQueueList
          testID='syncplay-queue'
          rows={rows}
          currentIndex={entries.findIndex(
            (entry) => entry.PlaylistItemId === currentPlaylistItemId,
          )}
          artwork='poster'
          icon='movie'
          // Not empty for certain while a group is being joined or made again.
          emptyText={t(busy ? "common.loading" : "syncplay.empty_queue")}
          // The sheet around this scrolls.
          scrollable={false}
          disabled={disabled}
          canRemoveCurrent
          onPressRow={(index) =>
            void sync
              .requestPlaylistItem(entries[index].PlaylistItemId)
              .catch(() => {})
          }
          onRemoveRow={(index) =>
            void sync
              .removePlaylistItems([entries[index].PlaylistItemId])
              .catch(() => {})
          }
          onMoveRow={move}
          onDragActiveChange={onDragActiveChange}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // As `ListGroup` sets its title.
  title: {
    marginLeft: 4,
    marginBottom: layout.sectionGapBelow,
    fontWeight: "500",
  },
  list: { borderRadius: radii.group, overflow: "hidden" },
});
