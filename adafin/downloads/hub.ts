/**
 * The downloads hub: one read model and one set of commands over both
 * engines, the facade Downloads is built on. Neither engine knows about it:
 * reads come from their own state, and each command goes to the engine the
 * job or title belongs to.
 *
 * - Video: the video engine's `useDownload()` (jobs, the downloads database,
 *   start, cancel) plus the hub's parked and failed downloads.
 * - Chapters: the chapter index, engine state and commands
 *   (`manhwa/downloads`).
 */
import { useNetInfo } from "@react-native-community/netinfo";
import { Paths } from "expo-file-system";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  downloadOwnerAtom,
  getDownloadEngine,
  isChapterRead,
  pauseDownload,
  removeDownload,
  removeDownloads,
  resumeAllDownloads,
  resumeDownload,
  retryAllDownloads,
  retryDownload,
} from "@/features/manhwa/downloads/downloads";
import { useDownloadRecords } from "@/features/manhwa/downloads/useDownloads";
import { queuedProgress } from "@/features/manhwa/progress/progressSync";
import { processesAtom, useDownload } from "@/providers/DownloadProvider";
import { removeDownloadedItem } from "@/providers/Downloads/database";
import { deleteAllAssociatedFiles } from "@/providers/Downloads/fileOperations";
import { writeToLog } from "@/utils/log";
import { videoRule } from "./cellular";
import { failedVideos } from "./failedVideos";
import {
  chapterJobs,
  chapterTitles,
  type HubJob,
  pendingJobs,
  type StorageUse,
  type StoredTitle,
  storageUse,
  storedTitles,
  type VideoRule,
  videoJobs,
  videoTitles,
} from "./model";
import {
  cancelParkedVideo,
  parkedStore,
  parkVideo,
  resumeVideo,
} from "./parked";
import { hubSettingsAtom, setHubSettings } from "./settings";
import { useVideoRetry } from "./useVideoRetry";
import {
  useAtomValueWhileFocused,
  useSnapshotWhileFocused,
} from "./whileFocused";

const engineSubscribe = (onChange: () => void) =>
  getDownloadEngine().subscribe(onChange);
const engineVersion = () => getDownloadEngine().version;

/**
 * The chapter engine's state as `useDownloadEngineState` gives it, following
 * its per-page progress only while the screen is focused (`whileFocused.ts`).
 */
const useEngineStateWhileFocused = () => {
  useSnapshotWhileFocused(engineSubscribe, engineVersion);
  const engine = getDownloadEngine();
  const owner = useAtomValue(downloadOwnerAtom);
  return {
    blocker: engine.blocker,
    progress: (bookId: string) =>
      owner ? engine.progress(owner, bookId) : undefined,
  };
};

const useParked = () => {
  const version = useSyncExternalStore(
    parkedStore.subscribe,
    () => parkedStore.version,
  );
  // The version stands for the store's contents.
  return useMemo(() => parkedStore.list(), [version]);
};

const useFailedVideos = () => {
  const version = useSyncExternalStore(
    failedVideos.subscribe,
    () => failedVideos.version,
  );
  return useMemo(() => [...failedVideos.list()], [version]);
};

const diskSpace = () => {
  try {
    return {
      freeBytes: Paths.availableDiskSpace,
      totalBytes: Paths.totalDiskSpace,
    };
  } catch {
    return { freeBytes: 0, totalBytes: 0 };
  }
};

export const isRecordStarted = (
  record: Parameters<typeof isChapterRead>[0],
): boolean => {
  const queued = queuedProgress(record.bookId);
  return queued ? queued.position > 0 : (record.serverProgress?.page ?? 0) > 0;
};

export const isRecordRead = (record: Parameters<typeof isChapterRead>[0]) =>
  isChapterRead(record, queuedProgress(record.bookId));

export interface DownloadsHub {
  /** Every job not done yet, both engines. */
  jobs: HubJob[];
  /** Downloaded titles, both engines. */
  titles: StoredTitle[];
  storage: StorageUse;
  rule: VideoRule;
  settings: { allowCellular: boolean; paused: boolean; smart: boolean };
  pause(job: HubJob): Promise<void>;
  resume(job: HubJob): Promise<void>;
  cancel(job: HubJob): Promise<void>;
  retry(job: HubJob): Promise<void>;
  /** Deletes a downloaded title's units from the device. */
  remove(title: StoredTitle): Promise<void>;
  pauseAll(): void;
  resumeAll(): Promise<void>;
  retryAll(): Promise<void>;
}

export const useDownloadsHub = (): DownloadsHub => {
  // Progress (videos twice a second, chapters per page) is followed only
  // while the screen using the hub is on screen: tabs stay mounted.
  const { downloadedItems, cancelDownload, triggerRefresh } = useDownload();
  const processes = useAtomValueWhileFocused(processesAtom);
  const records = useDownloadRecords();
  const engine = useEngineStateWhileFocused();
  const settings = useAtomValue(hubSettingsAtom);
  const network = useNetInfo();
  const parked = useParked();
  const failed = useFailedVideos();

  const rule = useMemo(
    () =>
      videoRule({
        allowCellular: settings.allowCellular,
        pausedAll: settings.paused,
        network,
      }),
    [settings.allowCellular, settings.paused, network],
  );

  const jobs = useMemo(
    () =>
      pendingJobs([
        ...videoJobs(processes, parked, failed, rule),
        ...chapterJobs(records, engine.blocker, engine.progress),
      ]),
    // engine.progress is a new function per engine version; the blocker and
    // the records cover what it answers.
    [processes, parked, failed, rule, records, engine],
  );

  const titles = useMemo(
    () =>
      storedTitles(
        videoTitles(downloadedItems ?? []),
        chapterTitles(records, isRecordRead, isRecordStarted),
      ),
    [downloadedItems, records],
  );

  // Free space changes with every download; it is read when the lists do.
  const storage = useMemo(
    () => storageUse(titles, diskSpace()),
    [titles, jobs],
  );

  const pause = useCallback(async (job: HubJob) => {
    if (job.engine === "chapter") return pauseDownload(job.unitId);
    // A start still writing its assets has no record yet; it is parked at
    // its started event if Pause all is on, else it has to be paused again.
    parkVideo(job.unitId, "user");
  }, []);

  const resume = useCallback(
    async (job: HubJob) => {
      // Resuming one row under Pause all means "this one now": Pause all
      // lifts, and every other job stays paused on its own. Otherwise the
      // global hold would take this one straight back off the network.
      if (settings.paused) {
        for (const other of jobs) {
          if (other.key === job.key || other.state === "failed") continue;
          if (other.engine === "chapter") await pauseDownload(other.unitId);
          else parkVideo(other.unitId, "user");
        }
        setHubSettings({ paused: false });
      }
      if (job.engine === "chapter") return resumeDownload(job.unitId);
      await resumeVideo(job.unitId);
    },
    [settings.paused, jobs],
  );

  const cancel = useCallback(
    async (job: HubJob) => {
      if (job.engine === "chapter") return removeDownload(job.unitId);
      if (parkedStore.has(job.unitId)) return cancelParkedVideo(job.unitId);
      if (job.state === "failed" && failedVideos.get(job.unitId)) {
        failedVideos.remove(job.unitId);
        return;
      }
      await cancelDownload(job.unitId);
    },
    [cancelDownload],
  );

  const retryEntry = useVideoRetry();
  const retryVideo = useCallback(
    async (itemId: string) => {
      const entry = failedVideos.get(itemId);
      if (entry) await retryEntry(entry);
    },
    [retryEntry],
  );

  const retry = useCallback(
    async (job: HubJob) => {
      if (job.engine === "chapter") return retryDownload(job.unitId);
      await retryVideo(job.unitId);
    },
    [retryVideo],
  );

  const remove = useCallback(
    async (title: StoredTitle) => {
      if (title.engine === "chapter") {
        await removeDownloads((record) => record.seriesId === title.titleId);
        return;
      }
      // The engine's deleteFile, without a toast per episode: the screen says
      // it once for the whole title.
      for (const id of title.unitIds) {
        const removed = removeDownloadedItem(id);
        if (!removed) continue;
        try {
          deleteAllAssociatedFiles(removed);
        } catch (error) {
          writeToLog("ERROR", "Removing a downloaded video failed", error);
        }
      }
      triggerRefresh();
    },
    [triggerRefresh],
  );

  const pauseAll = useCallback(() => {
    // The lifecycle parks the video downloads; the chapter engine stops.
    setHubSettings({ paused: true });
  }, []);

  const resumeAll = useCallback(async () => {
    setHubSettings({ paused: false });
    resumeAllDownloads();
    // Paused one by one too. One the Wi-Fi rule still holds is parked again
    // as waiting, at its started event.
    for (const entry of parkedStore.list()) await resumeVideo(entry.itemId);
  }, []);

  const retryAll = useCallback(async () => {
    retryAllDownloads();
    for (const entry of [...failedVideos.list()]) {
      await retryVideo(entry.itemId);
    }
  }, [retryVideo]);

  return {
    jobs,
    titles,
    storage,
    rule,
    settings,
    pause,
    resume,
    cancel,
    retry,
    remove,
    pauseAll,
    resumeAll,
    retryAll,
  };
};
