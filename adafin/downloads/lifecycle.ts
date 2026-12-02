/**
 * Keeps the hub's rules applied while the app runs, mounted once inside
 * `DownloadProvider` (`DownloadsHubHost`):
 *
 * - hands "Download on cellular" to the native video downloader where the
 *   build has it (`cellular.ts`);
 * - takes video downloads off the network for Pause all, and for the Wi-Fi
 *   rule where native cannot hold them, and puts them back after;
 * - notes video failures for Retry before upstream forgets them;
 * - runs smart downloads (`useSmartDownloads`).
 *
 * Phone only: TV has no downloads.
 */
import { useNetInfo } from "@react-native-community/netinfo";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { toast } from "sonner-native";
import {
  VIDEO_FAILURE_NETWORK_WINDOW_MS,
  WIFI_GUARD_SETTLE_MS,
} from "@/adafin/constants";
import { isMeteredNetwork } from "@/adafin/manhwa/downloads/downloads";
import { BackgroundDownloader } from "@/modules";
import { processesAtom } from "@/providers/DownloadProvider";
import { getAllDownloadedItems } from "@/providers/Downloads/database";
import { getPendingDownload } from "@/providers/Downloads/pendingDownloads";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import { planNetwork, videoRule, wifiSettled } from "./cellular";
import { failedVideos } from "./failedVideos";
import type { ParkReason, VideoRule } from "./model";
import {
  forgetParkedIfRestarted,
  parkedStore,
  parkVideo,
  resumeVideo,
} from "./parked";
import { hubSettingsAtom } from "./settings";
import { useSmartDownloads } from "./useSmartDownloads";
import { useVideoRetry } from "./useVideoRetry";

/** Whether the running build's native downloader keeps the cellular rule. */
let nativeRule = false;

const isActive = (status: string) =>
  status === "queued" || status === "pending" || status === "downloading";

/** The rule as the network and settings last stood (set by the hook below). */
let latestRule: VideoRule = { pausedAll: false, wifiHold: false };
/** Since when the network has been metered with cellular off; null if not. */
let meteredSince: number | null = null;

/**
 * Why video must come off the network now, read where no hook can (native
 * events). The Wi-Fi rule counts only once it has lasted (`wifiSettled`);
 * no NetInfo request here: one ran on every progress tick before, and a
 * single "metered" answer among them restarted a running video from 0.
 */
const reasonNow = (): ParkReason | undefined => {
  if (latestRule.pausedAll) return "all";
  if (
    latestRule.wifiHold &&
    !nativeRule &&
    wifiSettled(meteredSince, Date.now(), WIFI_GUARD_SETTLE_MS)
  ) {
    return "wifi";
  }
  return undefined;
};

export const useDownloadsHubLifecycle = () => {
  const { t } = useTranslation();
  const settings = useAtomValue(hubSettingsAtom);
  const processes = useAtomValue(processesAtom);
  const network = useNetInfo();
  const retryEntry = useVideoRetry();
  const retry = useRef(retryEntry);
  retry.current = retryEntry;
  const lastCellular = useRef<boolean | undefined>(undefined);
  /** What the network holds video downloads for now, if anything. */
  const hold = useRef<"wifi" | "network" | undefined>(undefined);
  const [settleCheck, setSettleCheck] = useState(0);
  const tv = Platform.isTV;

  // The rule to native first: a queued download native starts on its own
  // reads it from there.
  useEffect(() => {
    if (tv) return;
    nativeRule = BackgroundDownloader.setAllowsCellularAccess(
      settings.allowCellular,
    );
  }, [tv, settings.allowCellular]);

  // A download that starts while it may not run comes straight off the
  // network: a new one, or one native began from its queue.
  useEffect(() => {
    if (tv) return;
    const sub = BackgroundDownloader.addStartedListener((event) => {
      const itemId = event.itemId;
      if (!itemId) return;
      const reason = reasonNow();
      if (!reason) return;
      const wasParked = parkedStore.has(itemId);
      if (
        parkVideo(itemId, reason, event.taskId) &&
        !wasParked &&
        reason === "wifi"
      ) {
        toast.info(t("adafin.hub.video_waits_for_wifi"));
      }
    });
    // Progress events reach JS in the background, where Android holds
    // timers: a move to cellular is acted on at the next one.
    const progress = BackgroundDownloader.addProgressListener((event) => {
      if (!event.itemId) return;
      const reason = reasonNow();
      if (reason) parkVideo(event.itemId, reason, event.taskId);
    });
    return () => {
      sub.remove();
      progress.remove();
    };
  }, [tv, t]);

  // The network, Pause all or the setting changed.
  const metered = isMeteredNetwork(network);
  useEffect(() => {
    if (tv) return;
    const rule = videoRule({
      allowCellular: settings.allowCellular,
      pausedAll: settings.paused,
      network,
    });
    const cellularChanged =
      lastCellular.current !== undefined &&
      lastCellular.current !== settings.allowCellular;
    lastCellular.current = settings.allowCellular;
    // Not before NetInfo knows: an unknown network would release everything.
    if (network.type === "unknown" && !settings.paused) return;
    latestRule = rule;
    const now = Date.now();
    if (!rule.wifiHold) meteredSince = null;
    else meteredSince ??= now;
    const settled = wifiSettled(meteredSince, now, WIFI_GUARD_SETTLE_MS);
    // Metered but not for long: look again once it would count.
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    if (rule.wifiHold && !settled && meteredSince !== null) {
      settleTimer = setTimeout(
        () => setSettleCheck((value) => value + 1),
        meteredSince + WIFI_GUARD_SETTLE_MS - now + 50,
      );
    }
    const plan = planNetwork({
      rule,
      nativeRule,
      active: store
        .get(processesAtom)
        .filter((job) => isActive(job.status))
        .map((job) => job.id),
      parked: parkedStore.list(),
      cellularChanged,
      metered,
      wifiSettled: settled,
    });
    if (plan.park) {
      for (const itemId of plan.park.itemIds) {
        parkVideo(itemId, plan.park.reason);
      }
    }
    // A transfer that broke as the network went away waits for it, and
    // starts again once it is back and allowed.
    hold.current =
      network.isConnected === false
        ? "network"
        : rule.wifiHold
          ? "wifi"
          : undefined;
    if (hold.current) {
      failedVideos.markWaiting(
        hold.current,
        Date.now() - VIDEO_FAILURE_NETWORK_WINDOW_MS,
      );
    } else if (!settings.paused) {
      for (const entry of failedVideos.waiting()) {
        void retry.current(entry);
      }
    }
    void (async () => {
      for (const itemId of plan.resume) await resumeVideo(itemId);
      // Begun again so the task takes the changed rule.
      for (const itemId of plan.restart) {
        if (parkVideo(itemId, "wifi")) await resumeVideo(itemId);
      }
    })();
    return () => {
      if (settleTimer) clearTimeout(settleTimer);
    };
    // network.type and isConnected stand for the network; `metered` for its
    // cost; settleCheck for a metered spell that has lasted.
  }, [
    tv,
    settings.allowCellular,
    settings.paused,
    network.type,
    network.isConnected,
    metered,
    settleCheck,
  ]);

  // Upstream's jobs changed state (not each progress tick): note failures,
  // forget what came back, and catch a job that slipped past the started
  // event while it may not run.
  const statusKey = processes.map((job) => `${job.id}:${job.status}`).join();
  useEffect(() => {
    if (tv) return;
    const jobs = store.get(processesAtom);
    for (const job of jobs) {
      if (job.status === "error" && !failedVideos.get(job.id)) {
        failedVideos.add(job);
        // The network may have gone before this error came in.
        if (hold.current) {
          failedVideos.markWaiting(
            hold.current,
            Date.now() - VIDEO_FAILURE_NETWORK_WINDOW_MS,
          );
        }
      }
    }
    const downloaded = new Set(
      getAllDownloadedItems().map((entry) => entry.item.Id),
    );
    failedVideos.prune(
      (itemId) =>
        downloaded.has(itemId) ||
        Boolean(getPendingDownload(itemId)) ||
        jobs.some((job) => job.id === itemId && job.status !== "error"),
    );
    forgetParkedIfRestarted();
    const reason = reasonNow();
    if (!reason) return;
    for (const job of jobs) {
      if (isActive(job.status)) parkVideo(job.id, reason);
    }
    // statusKey stands for the jobs and their states.
  }, [tv, statusKey]);

  // A relaunch: what Pause all or the Wi-Fi rule parked comes back when
  // neither holds any more (the plan above runs too, once NetInfo knows).
  useEffect(() => {
    if (tv) return;
    return onAppForeground(() => {
      if (reasonNow() || latestRule.wifiHold) return;
      for (const entry of parkedStore.list()) {
        if (entry.reason !== "user") void resumeVideo(entry.itemId);
      }
    });
  }, [tv]);

  useSmartDownloads();
};
