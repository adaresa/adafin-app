// The facade Downloads is built on: reads the engines' state, sends each
// command to the engine that owns the job.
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
import {
  audioStorageEvents,
  cancelDownload as cancelSong,
  deleteTrack,
} from "@/providers/AudioStorage";
import { processesAtom, useDownload } from "@/providers/DownloadProvider";
import { removeDownloadedItem } from "@/providers/Downloads/database";
import { deleteAllAssociatedFiles } from "@/providers/Downloads/fileOperations";
import { userAtom } from "@/utils/atoms/api";
import { writeToLog } from "@/utils/log";
import { getOfflineProgress } from "@/utils/offlineProgressQueue";
import { store } from "@/utils/store";
import { cancelJob } from "./cancel";
import { videoRule } from "./cellular";
import { failedVideos } from "./failedVideos";
import {
  chapterJobs,
  chapterTitles,
  type HubJob,
  pendingJobs,
  type StorageUse,
  type StoredTitle,
  songTitles,
  splitUnsynced,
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
import { resumeJobs } from "./resume";
import { hubSettingsAtom, setHubSettings } from "./settings";
import { useKeptSongs } from "./songs";
import { useVideoRetry } from "./useVideoRetry";
import {
  useAtomValueWhileFocused,
  useSnapshotWhileFocused,
} from "./whileFocused";

const engineSubscribe = (onChange: () => void) =>
  getDownloadEngine().subscribe(onChange);
const engineVersion = () => getDownloadEngine().version;

/** `useDownloadEngineState`, following per-page progress only while focused. */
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

const useStoreList = <T>(source: {
  subscribe: (onChange: () => void) => () => void;
  readonly version: number;
  list(): readonly T[];
}) => {
  const version = useSyncExternalStore(source.subscribe, () => source.version);
  return useMemo(() => [...source.list()], [source, version]);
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

const isRecordStarted = (
  record: Parameters<typeof isChapterRead>[0],
): boolean => {
  const queued = queuedProgress(record.bookId);
  return queued ? queued.position > 0 : (record.serverProgress?.page ?? 0) > 0;
};

export const isRecordRead = (record: Parameters<typeof isChapterRead>[0]) =>
  isChapterRead(record, queuedProgress(record.bookId));

export interface DownloadsHub {
  /** Every job not done yet. */
  jobs: HubJob[];
  titles: StoredTitle[];
  storage: StorageUse;
  rule: VideoRule;
  settings: { allowCellular: boolean; paused: boolean; smart: boolean };
  pause(job: HubJob): Promise<void>;
  /** A row's jobs in one call, as Pause all is lifted once for them all. */
  resume(jobs: readonly HubJob[]): Promise<void>;
  cancel(job: HubJob): Promise<void>;
  retry(job: HubJob): Promise<void>;
  remove(title: StoredTitle): Promise<void>;
  /**
   * Every watched or read download, also of a title not finished yet. Resolves
   * to how many stayed for the server to hear of first.
   */
  removeFinished(): Promise<number>;
  pauseAll(): void;
  resumeAll(): Promise<void>;
  retryAll(): Promise<void>;
}

export const useDownloadsHub = (): DownloadsHub => {
  // Progress is followed only while the screen is focused: tabs stay mounted.
  const { downloadedItems, cancelDownload, triggerRefresh } = useDownload();
  const processes = useAtomValueWhileFocused(processesAtom);
  const records = useDownloadRecords();
  const songs = useKeptSongs();
  const engine = useEngineStateWhileFocused();
  const settings = useAtomValue(hubSettingsAtom);
  const network = useNetInfo();
  const parked = useStoreList(parkedStore);
  const failed = useStoreList(failedVideos);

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
    [processes, parked, failed, rule, records, engine],
  );

  const titles = useMemo(
    () =>
      storedTitles(
        videoTitles(downloadedItems ?? []),
        chapterTitles(records, isRecordRead, isRecordStarted),
        songTitles(songs),
      ),
    [downloadedItems, records, songs],
  );

  // Free space is read again whenever the lists change.
  const storage = useMemo(
    () => storageUse(titles, diskSpace()),
    [titles, jobs],
  );

  const pause = useCallback(async (job: HubJob) => {
    if (job.engine === "chapter") return pauseDownload(job.unitId);
    parkVideo(job.unitId, "user");
  }, []);

  const resume = useCallback(
    (picked: readonly HubJob[]) =>
      resumeJobs(
        picked,
        { pausedAll: settings.paused, all: jobs },
        {
          pause,
          liftPauseAll: () => setHubSettings({ paused: false }),
          resumeChapter: resumeDownload,
          resumeVideo,
        },
      ),
    [settings.paused, jobs, pause],
  );

  const cancel = useCallback(
    (job: HubJob) =>
      cancelJob(job, {
        removeChapter: removeDownload,
        isParked: (itemId) => parkedStore.has(itemId),
        cancelParked: cancelParkedVideo,
        forgetFailed: (itemId) => {
          if (!failedVideos.get(itemId)) return false;
          failedVideos.remove(itemId);
          return true;
        },
        cancelVideo: cancelDownload,
      }),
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

  const removeVideos = useCallback(
    (ids: readonly string[]) => {
      // The engine's deleteFile without its toast per episode.
      for (const id of ids) {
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

  const remove = useCallback(
    async (title: StoredTitle) => {
      if (title.engine === "chapter") {
        await removeDownloads((record) => record.seriesId === title.titleId);
        return;
      }
      if (title.engine === "song") {
        audioStorageEvents.emit("removed", { titleId: title.titleId });
        for (const id of title.unitIds) {
          cancelSong(id);
          await deleteTrack(id);
        }
        return;
      }
      removeVideos(title.unitIds);
    },
    [removeVideos],
  );

  const removeFinished = useCallback(async () => {
    const finished = (engine: StoredTitle["engine"]) =>
      titles
        .filter((title) => title.engine === engine)
        .flatMap((title) => title.finishedIds);
    const chapters = new Set(finished("chapter"));
    if (chapters.size > 0) {
      await removeDownloads((record) => chapters.has(record.bookId));
    }
    // The offline sync reads a watched video from its download: removed before
    // it has run, the server would never learn it was watched.
    const userId = store.get(userAtom)?.Id;
    const { remove: videos, keep } = splitUnsynced(
      finished("video"),
      userId ? getOfflineProgress(userId) : {},
    );
    if (videos.length > 0) removeVideos(videos);
    return keep.length;
  }, [titles, removeVideos]);

  const pauseAll = useCallback(() => {
    setHubSettings({ paused: true });
  }, []);

  const resumeAll = useCallback(async () => {
    setHubSettings({ paused: false });
    resumeAllDownloads();
    // One the Wi-Fi rule still holds is parked again at its started event.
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
    removeFinished,
    pauseAll,
    resumeAll,
    retryAll,
  };
};
