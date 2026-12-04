import NetInfo, { useNetInfo } from "@react-native-community/netinfo";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { onProgressSettled } from "@/features/manhwa/progress/progressSync";
import { manhwaAccessAtom } from "@/features/manhwa/session/state";
import type { ManhwaAccess } from "@/features/manhwa/session/transport";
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

export const useDownloadRecords = (): DownloadRecord[] => {
  const owner = useAtomValue(downloadOwnerAtom);
  const version = useIndexVersion();
  // The version stands for the index's contents.
  return useMemo(() => downloadIndex.forOwner(owner), [owner, version]);
};

export const useDownloadRecord = (
  bookId: string | undefined,
): DownloadRecord | undefined => {
  const owner = useAtomValue(downloadOwnerAtom);
  useIndexVersion();
  return owner && bookId ? downloadIndex.get(owner, bookId) : undefined;
};

/** The service is unavailable, or an offline cold start. */
export const useManhwaOffline = (access: ManhwaAccess): boolean => {
  const { isConnected } = useNetInfo();
  return (
    access.state === "unavailable" ||
    (access.state === "connecting" && isConnected === false)
  );
};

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
 * Mounted once by `useAdaFinSession`. Another account signing in deletes the
 * previous one's chapters; signing out only stops and hides them.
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
      // Stop now on a network it may not use; its pages so far stay.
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
