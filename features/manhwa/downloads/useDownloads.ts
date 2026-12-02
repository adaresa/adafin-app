import NetInfo, { useNetInfo } from "@react-native-community/netinfo";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { onProgressSettled } from "@/features/manhwa/progress/progressSync";
import type { ManhwaAccess } from "@/features/manhwa/session/ManhwaSession";
import { manhwaAccessAtom } from "@/features/manhwa/session/state";
import { onAppForeground } from "@/utils/onAppForeground";
import type { DownloadRecord } from "./downloadIndex";
import {
  downloadBlocker,
  downloadIndex,
  downloadOwnerAtom,
  downloadSettingsAtom,
  getDownloadEngine,
  onReadSettled,
  purgeOtherAccounts,
  reconcileSeries,
  refreshNetworkState,
  setNetworkState,
} from "./downloads";

const useIndexVersion = () =>
  useSyncExternalStore(downloadIndex.subscribe, () => downloadIndex.version);

/** The signed-in account's offline chapters; none while signed out. */
export const useDownloadRecords = (): DownloadRecord[] => {
  const owner = useAtomValue(downloadOwnerAtom);
  const version = useIndexVersion();
  // The version stands for the index's contents.
  return useMemo(() => downloadIndex.forOwner(owner), [owner, version]);
};

/** One chapter's record for the signed-in account. */
export const useDownloadRecord = (
  bookId: string | undefined,
): DownloadRecord | undefined => {
  const owner = useAtomValue(downloadOwnerAtom);
  useIndexVersion();
  return owner && bookId ? downloadIndex.get(owner, bookId) : undefined;
};

/**
 * Whether the Manhwa screens should show downloaded chapters only: the
 * reading service is unavailable, or the app is still connecting with no
 * network at all (an offline cold start, before the exchange gives up).
 */
export const useManhwaOffline = (access: ManhwaAccess): boolean => {
  const { isConnected } = useNetInfo();
  return (
    access.state === "unavailable" ||
    (access.state === "connecting" && isConnected === false)
  );
};

/** The engine's live state: why it waits, and the running chapter's pages. */
export const useDownloadEngineState = () => {
  const engine = getDownloadEngine();
  useSyncExternalStore(engine.subscribe, () => engine.version);
  const owner = useAtomValue(downloadOwnerAtom);
  return {
    blocker: engine.blocker,
    progress: (bookId: string) =>
      owner ? engine.progress(owner, bookId) : undefined,
  };
};

/**
 * Keeps a series' downloads in step with its chapter list whenever the list
 * loads: numbers, progress for offline display, and changed editions.
 */
export const useReconcileDownloads = (
  seriesId: string | undefined,
  chapters: readonly Chapter[] | undefined,
  seriesTitle: string | undefined,
) => {
  useEffect(() => {
    if (seriesId && chapters) reconcileSeries(seriesId, chapters, seriesTitle);
  }, [seriesId, chapters, seriesTitle]);
};

/**
 * Runs the offline chapters for the signed-in session, mounted once by
 * `useAdaFinSession`:
 *
 * - another account signing in deletes the previous account's chapters;
 *   signing out stops the queue and hides them (they stay on disk for the
 *   same account's next sign-in);
 * - the queue starts when a session is ready, on reconnect, on foreground and
 *   when the settings change, and stops when the network turns metered with
 *   cellular downloads off;
 * - finished reads that reached the server are remembered, and deleted when
 *   "Delete chapters after reading" is on.
 */
export const useDownloadsLifecycle = () => {
  const owner = useAtomValue(downloadOwnerAtom);
  const { access, generation } = useAtomValue(manhwaAccessAtom);
  const settings = useAtomValue(downloadSettingsAtom);
  const ready = access.state === "ready";

  useEffect(() => {
    const engine = getDownloadEngine();
    if (!owner) {
      void engine.stop();
      return;
    }
    purgeOtherAccounts(owner);
    engine.kick();
  }, [owner]);

  // A new session (generation) and changed settings are worth a kick too.
  useEffect(() => {
    getDownloadEngine().kick();
  }, [ready, generation, settings]);

  useEffect(() => {
    const engine = getDownloadEngine();
    void refreshNetworkState().then(() => engine.kick());
    const stopNetInfo = NetInfo.addEventListener((state) => {
      setNetworkState(state);
      // A chapter that is running on a network it may not use stops now;
      // its pages so far stay for when it resumes.
      const blocker = downloadBlocker();
      if (blocker === "wifi_only" || blocker === "offline") void engine.stop();
      engine.kick();
    });
    const stopForeground = onAppForeground(() => engine.kick());
    const stopSettled = onProgressSettled(onReadSettled);
    return () => {
      stopNetInfo();
      stopForeground();
      stopSettled();
    };
  }, []);
};
