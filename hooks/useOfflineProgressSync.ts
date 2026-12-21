import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { OFFLINE_PROGRESS_SYNC_TIMEOUT_MS } from "@/constants/Downloads";
import { PLAYBACK_PROGRESS_QUERY_KEYS } from "@/constants/Playback";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { useDownload } from "@/providers/DownloadProvider";
import {
  checkApiReachable,
  useNetworkStatus,
} from "@/providers/NetworkStatusProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { writeErrorLog, writeToLog } from "@/utils/log";
import {
  clearOfflineProgress,
  getOfflineProgress,
  isQueuedSave,
  type OfflineProgress,
} from "@/utils/offlineProgressQueue";
import { onAppForeground } from "@/utils/onAppForeground";
import { useTwoWaySync } from "./useTwoWaySync";

/**
 * Pushes the progress of downloads watched while the server was unreachable,
 * once it answers again (useTwoWaySync decides which side wins). Only the
 * signed-in user's own queued progress (utils/offlineProgressQueue) is sent.
 */
export function useOfflineProgressSync() {
  const { serverConnected } = useNetworkStatus();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const { getDownloadedItemById, triggerRefresh } = useDownload();
  const { syncPlaybackStateDetailed } = useTwoWaySync();
  const queryClient = useNetworkAwareQueryClient();

  const latest = useRef({
    api,
    userId,
    serverConnected,
    getDownloadedItemById,
    syncPlaybackStateDetailed,
    queryClient,
    triggerRefresh,
  });
  latest.current = {
    api,
    userId,
    serverConnected,
    getDownloadedItemById,
    syncPlaybackStateDetailed,
    queryClient,
    triggerRefresh,
  };

  const runningRef = useRef(false);
  // A trigger that arrived mid-run, and whether it asked to probe.
  const rerunRef = useRef<{ probe: boolean } | null>(null);
  const syncRef = useRef<(probe?: boolean) => void>(() => {});

  /** [probe] checks the server even when it was last unreachable. */
  syncRef.current = (probe = false) => {
    // A trigger mid-run reruns once it is done.
    if (runningRef.current) {
      rerunRef.current = { probe: probe || rerunRef.current?.probe === true };
      return;
    }
    const current = latest.current;
    // null is "not probed yet"; false is unreachable.
    if ((current.serverConnected !== true && !probe) || !current.userId) {
      return;
    }
    const user = current.userId;
    const queued = getOfflineProgress(user);
    const ids = Object.keys(queued);
    if (ids.length === 0) return;
    writeToLog("DEBUG", `Offline progress sync: ${ids.length} queued`);

    const only = (keep: string[]): OfflineProgress =>
      Object.fromEntries(keep.map((id) => [id, queued[id]]));

    runningRef.current = true;
    const run = async () => {
      // Dropped: a download deleted since, or progress saved again since, by
      // another account (downloads carry no owner) or online. Not this user's.
      const stale = ids.filter((id) => {
        const local = current.getDownloadedItemById(id);
        return (
          !local ||
          !isQueuedSave(local.item.UserData?.LastPlayedDate, queued[id])
        );
      });
      const items = ids.filter((id) => !stale.includes(id));
      if (stale.length > 0) clearOfflineProgress(user, only(stale));
      if (items.length === 0) return;

      // serverConnected starts out true before anything was probed.
      if (!(await checkApiReachable(current.api?.basePath))) {
        writeToLog("DEBUG", "Offline progress sync: server not answering yet");
        return;
      }
      // Read again: everything may have changed during the probe.
      const fresh = latest.current;
      // Signed out or switched while the probe was out: not this user's turn.
      if (fresh.userId !== user) return;

      const results = await Promise.allSettled(
        items.map((id) =>
          fresh.syncPlaybackStateDetailed(id, { stamp: queued[id] }),
        ),
      );
      const outcome = (i: number) => {
        const result = results[i];
        return result.status === "fulfilled" ? result.value : "failed";
      };
      // Reconciled or gone from the server leaves the queue; a failure stays,
      // and so does progress saved during the sync (clearOfflineProgress compares).
      clearOfflineProgress(
        user,
        only(items.filter((_, i) => outcome(i) !== "failed")),
      );

      const count = (result: string) =>
        items.filter((_, i) => outcome(i) === result).length;
      const pushed = count("pushed");
      writeToLog(
        "DEBUG",
        `Offline progress sync: ${items.map((_, i) => outcome(i)).join(", ")}`,
      );
      if (pushed > 0) {
        writeToLog("INFO", `Synced offline progress of ${pushed} item(s)`);
      }
      // A pull rewrote a downloaded record the cached pages still show.
      if (pushed + count("pulled") === 0) return;
      fresh.triggerRefresh();
      await Promise.all(
        PLAYBACK_PROGRESS_QUERY_KEYS.map((queryKey) =>
          fresh.queryClient.invalidateQueries({ queryKey: [...queryKey] }),
        ),
      );
    };

    // A request that never settles must not keep the sync off: the run is
    // released after a bound. Pushing an entry twice is harmless.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bound = new Promise<"timeout">((resolve) => {
      timer = setTimeout(
        () => resolve("timeout"),
        OFFLINE_PROGRESS_SYNC_TIMEOUT_MS,
      );
    });
    Promise.race([run(), bound])
      .then((outcome) => {
        if (outcome === "timeout") {
          writeToLog(
            "WARN",
            "Offline progress sync timed out, retrying on the next trigger",
          );
        }
      })
      .catch((error) => {
        writeErrorLog("Offline progress sync failed", error);
      })
      .finally(() => {
        clearTimeout(timer);
        runningRef.current = false;
        const rerun = rerunRef.current;
        if (rerun) {
          rerunRef.current = null;
          syncRef.current(rerun.probe);
        }
      });
  };

  // The server answering again, a sign-in (the queue is per user), a new server.
  const basePath = api?.basePath;
  useEffect(() => {
    syncRef.current();
  }, [serverConnected, userId, basePath]);

  // Progress can be queued while the server counts as reachable (a failed
  // report), and then its state never changes to trigger the effect above.
  useEffect(() => onAppForeground(() => syncRef.current(true)), []);
}
