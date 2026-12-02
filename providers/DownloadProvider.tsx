import * as Application from "expo-application";
import { Directory, Paths } from "expo-file-system";
import { atom, useAtom, useStore } from "jotai";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import { Platform } from "react-native";
import { useHaptic } from "@/hooks/useHaptic";
import { useSettings } from "@/utils/atoms/settings";
import {
  getAllDownloadedItems,
  getDownloadedItemById,
  getDownloadsDatabase,
  updateDownloadedItem,
} from "./Downloads/database";
import { getDownloadedItemSize } from "./Downloads/fileOperations";
import { useDownloadEventHandlers } from "./Downloads/hooks/useDownloadEventHandlers";
import { useDownloadedItems } from "./Downloads/hooks/useDownloadedItems";
import { useDownloadOperations } from "./Downloads/hooks/useDownloadOperations";
import { useDownloadReconciliation } from "./Downloads/hooks/useDownloadReconciliation";
import { setDownloadLiveActivityEnabled } from "./Downloads/liveActivity";
import type { JobStatus } from "./Downloads/types";
import { apiAtom } from "./JellyfinProvider";

export const processesAtom = atom<JobStatus[]>([]);
export const downloadsRefreshAtom = atom<number>(0);

const DownloadContext = createContext<ReturnType<
  typeof useDownloadProvider
> | null>(null);

function useDownloadProvider() {
  const [api] = useAtom(apiAtom);
  const [processes, setProcesses] = useAtom<JobStatus[]>(processesAtom);
  const [refreshKey, setRefreshKey] = useAtom(downloadsRefreshAtom);
  const successHapticFeedback = useHaptic("success");
  const { settings } = useSettings();

  // Native owns the Live Activity, so the preference has to be pushed across rather than read at
  // the point of use — the URLSession delegate runs when JS does not.
  const liveActivityEnabled = settings?.showDownloadLiveActivity ?? true;
  useEffect(() => {
    setDownloadLiveActivityEnabled(liveActivityEnabled);
  }, [liveActivityEnabled]);

  const downloadedItems = useDownloadedItems(refreshKey);

  // Trigger refresh of download lists
  const triggerRefresh = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, [setRefreshKey]);

  const authHeader = useMemo(() => {
    return api?.accessToken;
  }, [api]);

  const APP_CACHE_DOWNLOAD_DIRECTORY = new Directory(
    Paths.cache,
    `${Application.applicationId}/Downloads/`,
  );

  const updateProcess = useCallback(
    (
      processId: string,
      updater:
        | Partial<JobStatus>
        | ((current: JobStatus) => Partial<JobStatus>),
    ) => {
      setProcesses((prev) => {
        const processIndex = prev.findIndex((p) => p.id === processId);
        if (processIndex === -1) return prev;

        const currentProcess = prev[processIndex];
        if (!currentProcess) return prev;

        const newStatus =
          typeof updater === "function" ? updater(currentProcess) : updater;

        // Create new array with updated process
        const newProcesses = [...prev];
        newProcesses[processIndex] = {
          ...currentProcess,
          ...newStatus,
        };

        return newProcesses;
      });
    },
    [setProcesses],
  );

  const removeProcess = useCallback(
    (id: string) => {
      // Use setTimeout to defer removal and avoid race conditions during rendering
      setTimeout(() => {
        setProcesses((prev) => prev.filter((process) => process.id !== id));
      }, 0);
    },
    [setProcesses],
  );

  // Set up download event handlers
  useDownloadEventHandlers({
    processes,
    updateProcess,
    removeProcess,
    onSuccess: successHapticFeedback,
    onDataChange: triggerRefresh,
  });

  // Settle downloads left over from a previous app session (finished while JS was dead,
  // still transferring natively, or queued and lost with the process).
  useDownloadReconciliation({
    setProcesses,
    onDataChange: triggerRefresh,
  });

  // Get download operation functions
  const {
    startBackgroundDownload,
    cancelDownload,
    deleteFile,
    deleteItems,
    deleteAllFiles,
    deleteFileByType,
    appSizeUsage,
  } = useDownloadOperations({
    processes,
    setProcesses,
    removeProcess,
    api,
    authHeader,
    onDataChange: triggerRefresh,
  });

  return {
    processes,
    startBackgroundDownload,
    downloadedItems, // Reactive value that auto-updates
    refreshKey,
    getDownloadedItems: getAllDownloadedItems, // Keep for backward compatibility
    getDownloadsDatabase,
    deleteAllFiles,
    deleteFile,
    deleteItems,
    deleteFileByType,
    removeProcess,
    cancelDownload,
    getDownloadedItemSize,
    getDownloadedItemById,
    updateDownloadedItem,
    triggerRefresh,
    APP_CACHE_DOWNLOAD_DIRECTORY: APP_CACHE_DOWNLOAD_DIRECTORY.uri,
    appSizeUsage,
    // Deprecated/not implemented in simple version
    startDownload: async () => {},
    cleanCacheDirectory: async () => {},
    dumpDownloadDiagnostics: async () => "",
  };
}

type DownloadContextValue = ReturnType<typeof useDownloadProvider>;

/**
 * Adafin (M15): a video download's progress events arrive twice a second and
 * replace `processes`. When the context carried them, every `useDownload()`
 * consumer re-rendered on each one, the tab screens that stay mounted among
 * them: an idle app with a download running kept the JS thread busy. The
 * context value is now stable, and `processes` is read through a getter that
 * subscribes only the components that read it while rendering.
 */
export function useDownload() {
  const context = useContext(DownloadContext);
  const store = useStore();
  const readsProcesses = useRef(false);
  readsProcesses.current = false;
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  useEffect(
    () =>
      store.sub(processesAtom, () => {
        if (readsProcesses.current) rerender();
      }),
    [store],
  );

  const tracked = useMemo(() => {
    if (!context) return null;
    // defineProperty, not a getter in an object literal: Babel's spread
    // helper reads such a getter once and stores the value.
    const value = { ...context };
    Object.defineProperty(value, "processes", {
      enumerable: true,
      get() {
        readsProcesses.current = true;
        return store.get(processesAtom);
      },
    });
    return value;
  }, [context, store]);

  if (Platform.isTV) {
    return {
      processes: [],
      startBackgroundDownload: async () => {},
      downloadedItems: [],
      refreshKey: 0,
      getDownloadedItems: () => [],
      getDownloadsDatabase: () => ({ movies: {}, series: {}, other: {} }),
      deleteAllFiles: async () => {},
      deleteFile: async () => {},
      deleteItems: async () => {},
      deleteFileByType: async () => {},
      removeProcess: () => {},
      cancelDownload: async () => {},
      triggerRefresh: () => {},
      startDownload: async () => {},
      getDownloadedItemSize: () => 0,
      getDownloadedItemById: () => undefined,
      updateDownloadedItem: () => {},
      APP_CACHE_DOWNLOAD_DIRECTORY: "",
      cleanCacheDirectory: async () => {},
      appSizeUsage: async () => ({ total: 0, remaining: 0, appSize: 0 }),
      dumpDownloadDiagnostics: async () => "",
    };
  }

  if (context === null) {
    throw new Error("useDownload must be used within a DownloadProvider");
  }

  return tracked as DownloadContextValue;
}

/** A value's functions as stable forwarders to the latest render's ones. */
const useStableFunctions = <T extends object>(value: T): Partial<T> => {
  const latest = useRef(value);
  latest.current = value;
  return useMemo(() => {
    const forwarders: Record<string, unknown> = {};
    for (const [key, member] of Object.entries(latest.current)) {
      if (typeof member !== "function") continue;
      forwarders[key] = (...args: unknown[]) =>
        (latest.current as Record<string, (...a: unknown[]) => unknown>)[key](
          ...args,
        );
    }
    return forwarders as Partial<T>;
  }, []);
};

export function DownloadProvider({ children }: { children: React.ReactNode }) {
  const downloadUtils = useDownloadProvider();
  const functions = useStableFunctions(downloadUtils);
  const { downloadedItems, refreshKey, APP_CACHE_DOWNLOAD_DIRECTORY } =
    downloadUtils;

  // Adafin (M15): a new value only when the data consumers render changes;
  // `processes` is read live through `useDownload()`, never from here.
  const value = useMemo(
    () => ({ ...downloadUtils, ...functions }),
    // The rest of downloadUtils is functions (forwarded) and processes (read live).
    [downloadedItems, refreshKey, APP_CACHE_DOWNLOAD_DIRECTORY, functions],
  );

  return (
    <DownloadContext.Provider value={value}>
      {children}
    </DownloadContext.Provider>
  );
}
