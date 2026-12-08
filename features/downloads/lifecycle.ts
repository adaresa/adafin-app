// The hub's rules while the app runs, mounted once by DownloadsHubHost. Phone
// only: TV has no downloads.
import { useNetInfo } from "@react-native-community/netinfo";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { toast } from "sonner-native";
import {
  VIDEO_FAILURE_NETWORK_WINDOW_MS,
  WIFI_GUARD_SETTLE_MS,
} from "@/constants/DownloadsHub";
import { isMeteredNetwork } from "@/features/manhwa/downloads/downloads";
import { type ActiveDownload, BackgroundDownloader } from "@/modules";
import { processesAtom } from "@/providers/DownloadProvider";
import { getAllDownloadedItems } from "@/providers/Downloads/database";
import { getPendingDownload } from "@/providers/Downloads/pendingDownloads";
import { writeErrorLog } from "@/utils/log";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import {
  type MeteredSpell,
  meteredRestart,
  mismatchedRule,
  planNetwork,
  videoRule,
  wifiSettled,
} from "./cellular";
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

/** Whether this build's native downloader keeps the cellular rule. */
let nativeRule = false;

const isActive = (status: string) =>
  status === "queued" || status === "pending" || status === "downloading";

let latestRule: VideoRule = { pausedAll: false, wifiHold: false };
/** Since when the network has been metered with cellular off. */
let meteredSince: number | null = null;
/** Per runtime, like the rule: a relaunch on cellular gets its own restart. */
let meteredSpell: MeteredSpell = { since: null, restarted: false };

/**
 * For native events, where no hook can read. No NetInfo request here: asked on
 * every progress tick, one stray "metered" answer would restart a running video
 * from 0.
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
  const hold = useRef<"wifi" | "network" | undefined>(undefined);
  const [settleCheck, setSettleCheck] = useState(0);
  const tv = Platform.isTV;

  // Native first: a download it starts from its own queue reads the rule there.
  useEffect(() => {
    if (tv) return;
    nativeRule = BackgroundDownloader.setAllowsCellularAccess(
      settings.allowCellular,
    );
  }, [tv, settings.allowCellular]);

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
    // Progress events reach JS in the background, where Android holds timers.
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
    // An unknown network would release everything.
    if (network.type === "unknown" && !settings.paused) return;
    latestRule = rule;
    const now = Date.now();
    if (!rule.wifiHold) meteredSince = null;
    else meteredSince ??= now;
    const settled = wifiSettled(meteredSince, now, WIFI_GUARD_SETTLE_MS);
    const spell = meteredRestart(
      meteredSpell,
      metered,
      now,
      WIFI_GUARD_SETTLE_MS,
    );
    meteredSpell = spell.spell;
    const becameMetered = spell.due;
    const waits = [
      rule.wifiHold && !settled && meteredSince !== null
        ? meteredSince + WIFI_GUARD_SETTLE_MS - now
        : undefined,
      spell.waitMs,
    ].filter((wait): wait is number => wait !== undefined);
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    if (waits.length > 0) {
      settleTimer = setTimeout(
        () => setSettleCheck((value) => value + 1),
        Math.min(...waits) + 50,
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
      becameMetered,
      wifiSettled: settled,
    });
    if (plan.park) {
      for (const itemId of plan.park.itemIds) {
        parkVideo(itemId, plan.park.reason);
      }
    }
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
      if (!plan.restartMismatched) return;
      // Restarted so the task takes the changed rule.
      let tasks: ActiveDownload[] = [];
      try {
        tasks = await BackgroundDownloader.getActiveDownloads();
      } catch (error) {
        writeErrorLog("Querying native downloads failed", error);
      }
      for (const itemId of mismatchedRule(
        tasks,
        settings.allowCellular,
        metered,
      )) {
        if (parkVideo(itemId, "wifi")) await resumeVideo(itemId);
      }
    })();
    return () => {
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [
    tv,
    settings.allowCellular,
    settings.paused,
    network.type,
    network.isConnected,
    metered,
    settleCheck,
  ]);

  // Keyed on job states, not progress ticks; also catches a job that slipped
  // past the started event.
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
  }, [tv, statusKey]);

  // A relaunch: what Pause all or the Wi-Fi rule parked comes back when neither
  // holds any more.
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
