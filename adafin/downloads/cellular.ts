/**
 * The one "Download on cellular" rule for both engines (design brief §6.2,
 * decision 8). Chapters have kept it since M4 (`downloadBlocker`). Video gets
 * it two ways:
 *
 * - **Native** (iOS, from the M12 build): every URLSession task is begun with
 *   `allowsCellularAccess` (and expensive and constrained access) set from
 *   the rule. iOS holds a task that may not use the network it is on and
 *   lets it run once Wi-Fi is back, also while the app is suspended. A task
 *   keeps the rule it began with, so a change of the setting begins the
 *   running ones again.
 * - **JS guard** (Android, and iOS builds before M12): on a metered network
 *   with the setting off, the hub takes video downloads off the network
 *   (`parked.ts`) and puts them back when Wi-Fi returns. Android keeps JS and
 *   NetInfo running in the background while the download service runs, so
 *   the guard holds there too.
 *
 * Pure decisions here; `useDownloadsHubLifecycle` applies them.
 */
import type { NetInfoState } from "@react-native-community/netinfo";
import { isMeteredNetwork } from "@/adafin/manhwa/downloads/downloads";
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

/**
 * Why video downloads must come off the network now, if they must: Pause
 * all always; the Wi-Fi rule only where native cannot hold them itself.
 */
export const parkReason = (
  rule: VideoRule,
  nativeRule: boolean,
): ParkReason | undefined => {
  if (rule.pausedAll) return "all";
  if (rule.wifiHold && !nativeRule) return "wifi";
  return undefined;
};

export interface NetworkPlan {
  /** Running or queued video downloads to take off the network, and why. */
  park: { itemIds: string[]; reason: ParkReason } | undefined;
  /** Parked downloads to put back. */
  resume: string[];
  /** Running downloads to begin again so they take a changed rule (native). */
  restart: string[];
}

/**
 * What the video downloads need when the network, Pause all or the setting
 * changes. A download the user paused stays paused; one parked for Pause all
 * or the Wi-Fi rule comes back as soon as neither holds it.
 */
export const planNetwork = ({
  rule,
  nativeRule,
  active,
  parked,
  cellularChanged,
  metered,
  wifiSettled = true,
}: {
  rule: VideoRule;
  nativeRule: boolean;
  /** Item ids of upstream's running and queued downloads. */
  active: readonly string[];
  parked: readonly { itemId: string; reason: ParkReason }[];
  /** "Download on cellular" changed since the last plan. */
  cellularChanged: boolean;
  metered: boolean;
  /**
   * The network has been metered long enough to act on (`wifiSettled`).
   * Before that the plan waits: it neither parks nor puts back.
   */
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
    // On Wi-Fi the old rule makes no difference to a running task.
    restart: nativeRule && cellularChanged && metered ? [...active] : [],
  };
};

/**
 * Whether a metered network has lasted long enough to take video off it.
 * NetInfo can report Wi-Fi as metered for a moment (seen on the emulator
 * while a download ran): parking restarts a video from 0, so a flicker must
 * not do it. A real move to cellular is acted on after `settleMs`.
 */
export const wifiSettled = (
  meteredSince: number | null,
  now: number,
  settleMs: number,
): boolean => meteredSince !== null && now - meteredSince >= settleMs;
