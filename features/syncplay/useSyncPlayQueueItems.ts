import { useCallback, useEffect, useState } from "react";
import type { SyncPlayQueueItems } from "@/features/syncplay/queueDisplay";
import { syncPlayLookupKey } from "@/features/syncplay/queueItems";
import { useSyncPlay } from "@/providers/SyncPlayProvider";

/** The queue's videos by media id: the queue carries only ids, titles and posters come from the library. */
export function useSyncPlayQueueItems() {
  const { playlist, connected, resolveVideos } = useSyncPlay();
  const [items, setItems] = useState<SyncPlayQueueItems>({});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ids = syncPlayLookupKey(playlist);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (ids && connected) {
      const wanted = ids.split(",");
      const missing = Object.fromEntries(wanted.map((id) => [id, null]));
      void resolveVideos(wanted)
        .then((resolved) => {
          if (active)
            setItems({
              ...missing,
              ...Object.fromEntries(resolved.map((item) => [item.Id, item])),
            });
        })
        .catch(() => {
          if (!active) return;
          setFailed(true);
          setItems((known) => ({ ...missing, ...known }));
        });
    }
    return () => {
      active = false;
    };
  }, [ids, connected, resolveVideos, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { items, failed, retry };
}
