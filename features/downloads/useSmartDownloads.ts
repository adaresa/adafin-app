/**
 * Runs smart downloads through each engine's own enqueue, so the Wi-Fi rule,
 * Pause all and storage checks hold. Online only: offline nothing is removed,
 * so the finished download anchoring the next pass survives.
 */

import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import NetInfo from "@react-native-community/netinfo";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import {
  SMART_DOWNLOAD_KEEP_CHAPTERS,
  SMART_DOWNLOAD_KEEP_EPISODES,
  SMART_DOWNLOAD_RECHECK_MS,
} from "@/constants/DownloadsHub";
import {
  currentOwner,
  downloadIndex,
  enqueueChapters,
  removeReadDownload,
} from "@/features/manhwa/downloads/downloads";
import { onProgressSettled } from "@/features/manhwa/progress/progressSync";
import {
  manhwaSessionAtom,
  manhwaSourceAtom,
} from "@/features/manhwa/session/state";
import { useDownload } from "@/providers/DownloadProvider";
import {
  getAllDownloadedItems,
  removeDownloadedItem,
} from "@/providers/Downloads/database";
import { deleteAllAssociatedFiles } from "@/providers/Downloads/fileOperations";
import { getPendingDownload } from "@/providers/Downloads/pendingDownloads";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { writeInfoLog, writeToLog } from "@/utils/log";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import { isRecordRead } from "./hub";
import { parkedStore } from "./parked";
import { hubSettings, smartDownloadsAtom } from "./settings";
import { chapterUnits, episodeUnits, planSmartDownloads } from "./smart";
import { startVideoDownload } from "./videoStart";

const isOnline = async () => (await NetInfo.fetch()).isConnected === true;

/** One pass per series at a time; an ask during a pass is dropped. */
const running = new Set<string>();

const runChapters = async (seriesId: string) => {
  const owner = currentOwner();
  const session = store.get(manhwaSessionAtom);
  const source = store.get(manhwaSourceAtom);
  if (!owner || !session || !source || running.has(`m:${seriesId}`)) return;
  running.add(`m:${seriesId}`);
  try {
    const chapters = await source.fetchChapters(session, seriesId);
    const records = downloadIndex
      .forOwner(owner)
      .filter((record) => record.seriesId === seriesId);
    const byId = new Map(records.map((record) => [record.bookId, record]));
    const plan = planSmartDownloads(
      chapterUnits(chapters, (bookId) => {
        const record = byId.get(bookId);
        return record
          ? {
              read: isRecordRead(record),
              downloaded: Boolean(record.copy && !record.stale),
              pending: Boolean(record.job),
            }
          : undefined;
      }),
      SMART_DOWNLOAD_KEEP_CHAPTERS,
    );
    for (const bookId of plan.remove) await removeReadDownload(bookId);
    const sample = records[0];
    const picked = plan.download
      .map((bookId) => chapters.find((chapter) => chapter.id === bookId))
      .filter((chapter) => chapter !== undefined);
    if (picked.length > 0 && sample) {
      enqueueChapters(
        {
          id: seriesId,
          title: sample.seriesTitle,
          coverUrl: sample.coverUrl,
        },
        picked,
      );
    }
    if (plan.remove.length + picked.length > 0) {
      writeInfoLog(
        `Smart downloads: ${plan.remove.length} chapters removed, ${picked.length} queued`,
      );
    }
  } catch (error) {
    writeToLog("WARN", "Smart downloads for a series failed", error);
  } finally {
    running.delete(`m:${seriesId}`);
  }
};

export const useSmartDownloads = () => {
  const smart = useAtomValue(smartDownloadsAtom);
  const {
    downloadedItems,
    processes,
    startBackgroundDownload,
    triggerRefresh,
  } = useDownload();
  const { settings } = useSettings();
  const checkedAt = useRef(new Map<string, number>());
  const latest = useRef({ processes, settings, startBackgroundDownload });
  latest.current = { processes, settings, startBackgroundDownload };
  const tv = Platform.isTV;

  const runShow = useRef(async (seriesId: string, force: boolean) => {
    const api = store.get(apiAtom);
    const user = store.get(userAtom);
    if (!hubSettings().smart || !api || !user?.Id) return;
    if (!user.Policy?.EnableContentDownloading) return;
    const last = checkedAt.current.get(seriesId) ?? 0;
    if (!force && Date.now() - last < SMART_DOWNLOAD_RECHECK_MS) return;
    if (running.has(`v:${seriesId}`) || !(await isOnline())) return;
    running.add(`v:${seriesId}`);
    checkedAt.current.set(seriesId, Date.now());
    try {
      const { data } = await getShowApi(api).getEpisodes({
        seriesId,
        userId: user.Id,
        fields: ["MediaSources", "MediaStreams", "ParentId"],
        enableUserData: true,
      });
      const episodes = data.Items ?? [];
      const downloaded = new Map(
        getAllDownloadedItems().map((entry) => [entry.item.Id, entry]),
      );
      const { processes, settings, startBackgroundDownload } = latest.current;
      const plan = planSmartDownloads(
        episodeUnits(
          episodes,
          (id) => {
            const entry = downloaded.get(id);
            return entry
              ? { played: entry.item.UserData?.Played === true }
              : undefined;
          },
          (id) =>
            processes.some((job) => job.id === id) ||
            parkedStore.has(id) ||
            Boolean(getPendingDownload(id)),
        ),
        SMART_DOWNLOAD_KEEP_EPISODES,
      );

      for (const id of plan.remove) {
        const removed = removeDownloadedItem(id);
        if (removed) deleteAllAssociatedFiles(removed);
      }
      if (plan.remove.length > 0) triggerRefresh();

      let started = 0;
      for (const id of plan.download) {
        const result = await startVideoDownload({
          api,
          userId: user.Id,
          settings,
          itemId: id,
          start: startBackgroundDownload,
        });
        if (result !== "started") {
          writeToLog(
            "WARN",
            `Smart downloads: an episode not started (${result})`,
          );
          break;
        }
        started += 1;
      }
      if (plan.remove.length + started > 0) {
        writeInfoLog(
          `Smart downloads: ${plan.remove.length} episodes removed, ${started} started`,
        );
      }
    } catch (error) {
      writeToLog("WARN", "Smart downloads for a show failed", error);
    } finally {
      running.delete(`v:${seriesId}`);
    }
  }).current;

  // `force` skips the recheck interval.
  const runAllShows = useRef((force: boolean) => {
    const shows = new Set(
      getAllDownloadedItems()
        .filter((entry) => entry.item.Type === "Episode")
        .map((entry) => entry.item.SeriesId)
        .filter((id): id is string => Boolean(id)),
    );
    for (const seriesId of shows) void runShow(seriesId, force);
  }).current;

  const runAllSeries = useRef(() => {
    const owner = currentOwner();
    if (!owner) return;
    const series = new Set(
      downloadIndex
        .forOwner(owner)
        .filter((record) => record.copy && isRecordRead(record))
        .map((record) => record.seriesId),
    );
    for (const seriesId of series) void runChapters(seriesId);
  }).current;

  useEffect(() => {
    if (tv || !smart) return;
    runAllShows(true);
    runAllSeries();
    const stopForeground = onAppForeground(() => {
      runAllShows(false);
      runAllSeries();
    });
    let connected: boolean | null = null;
    const stopNetInfo = NetInfo.addEventListener((state) => {
      const now = state.isConnected === true;
      if (connected === false && now) {
        runAllShows(false);
        runAllSeries();
      }
      connected = now;
    });
    return () => {
      stopForeground();
      stopNetInfo();
    };
  }, [tv, smart, runAllShows, runAllSeries]);

  useEffect(() => {
    if (tv || !smart) return;
    return onProgressSettled((entry, outcome) => {
      if (outcome !== "saved" && outcome !== "conflict") return;
      if (entry.position < entry.pagesCount) return;
      const owner = currentOwner();
      const record = owner ? downloadIndex.get(owner, entry.bookId) : undefined;
      if (record?.copy) void runChapters(record.seriesId);
    });
  }, [tv, smart]);

  // A downloaded episode was marked watched on this device.
  const watched = (downloadedItems ?? [])
    .filter(
      (entry) =>
        entry.item.Type === "Episode" && entry.item.UserData?.Played === true,
    )
    .map((entry) => entry.item.SeriesId ?? "")
    .filter(Boolean)
    .sort()
    .join(",");
  useEffect(() => {
    if (tv || !smart || !watched) return;
    for (const seriesId of new Set(watched.split(","))) {
      void runShow(seriesId, true);
    }
  }, [tv, smart, watched, runShow]);
};
