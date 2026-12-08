/**
 * The "Download on cellular" rule for video (chapters keep it in
 * `downloadBlocker`). iOS sets it on each URLSession task, which keeps the rule
 * it began with, so a setting change restarts tasks. Elsewhere a JS
 * guard parks video on a metered network. Pure decisions;
 * `useDownloadsHubLifecycle` applies them.
 */
import type { NetInfoState } from "@react-native-community/netinfo";
import { isMeteredNetwork } from "@/features/manhwa/downloads/downloads";
import type { ParkReason, VideoRule } from "./model";

export interface RuleInputs {
  allowCellular: boolean;
  pausedAll: boolean;
  network: NetInfoState | null;
}

export const videoRule = ({
  allowCellular,
  pausedAll,
  network,
}: RuleInputs): VideoRule => ({
  pausedAll,
  wifiHold: !allowCellular && isMeteredNetwork(network),
});

/** Pause all always; the Wi-Fi rule only where native cannot hold it. */
export const parkReason = (
  rule: VideoRule,
  nativeRule: boolean,
): ParkReason | undefined => {
  if (rule.pausedAll) return "all";
  if (rule.wifiHold && !nativeRule) return "wifi";
  return undefined;
};

export interface NetworkPlan {
  park: { itemIds: string[]; reason: ParkReason } | undefined;
  resume: string[];
  /** Running downloads to begin again so they take a changed rule (native). */
  restart: string[];
}

/**
 * A download the user paused stays paused; one parked by a rule comes back once
 * no rule holds it.
 */
export const planNetwork = ({
  rule,
  nativeRule,
  active,
  waiting = [],
  parked,
  cellularChanged,
  metered,
  wifiSettled = true,
}: {
  rule: VideoRule;
  nativeRule: boolean;
  active: readonly string[];
  /** The active ones that have not sent a byte, so restart for free. */
  waiting?: readonly string[];
  parked: readonly { itemId: string; reason: ParkReason }[];
  cellularChanged: boolean;
  metered: boolean;
  /** Until the metered spell lasts, the plan neither parks nor puts back. */
  wifiSettled?: boolean;
}): NetworkPlan => {
  const reason = parkReason(rule, nativeRule);
  if (reason === "wifi" && !wifiSettled) {
    return { park: undefined, resume: [], restart: [] };
  }
  if (reason) {
    return {
      park: active.length > 0 ? { itemIds: [...active], reason } : undefined,
      resume: [],
      restart: [],
    };
  }
  return {
    park: undefined,
    resume: parked
      .filter((entry) => entry.reason !== "user")
      .map((entry) => entry.itemId),
    // On Wi-Fi the old rule makes no difference to a running task, but iOS
    // holds every queued download as a task too, and those would leave Wi-Fi
    // with it: they cost nothing to begin again.
    restart:
      nativeRule && cellularChanged ? [...(metered ? active : waiting)] : [],
  };
};

/**
 * NetInfo can report Wi-Fi as metered for a moment, and parking restarts a
 * video from 0: act only after `settleMs`.
 */
export const wifiSettled = (
  meteredSince: number | null,
  now: number,
  settleMs: number,
): boolean => meteredSince !== null && now - meteredSince >= settleMs;
