/**
 * The "Download on cellular" rule for video (chapters keep it in
 * `downloadBlocker`). iOS sets it on each URLSession task, which keeps the rule
 * it began with, so a setting change restarts the tasks whose rule no longer
 * matches. Elsewhere a JS guard parks video on a metered network. Pure decisions;
 * `useDownloadsHubLifecycle` applies them.
 */
import type { NetInfoState } from "@react-native-community/netinfo";
import { isMeteredNetwork } from "@/features/manhwa/downloads/downloads";
import type { ActiveDownload } from "@/modules";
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
  /**
   * Begin again the native tasks whose rule no longer matches the setting
   * (`mismatchedRule`): a task keeps the rule it was created with.
   */
  restartMismatched: boolean;
}

/**
 * A download the user paused stays paused; one parked by a rule comes back once
 * no rule holds it.
 */
export const planNetwork = ({
  rule,
  nativeRule,
  active,
  parked,
  cellularChanged,
  becameMetered = false,
  wifiSettled = true,
}: {
  rule: VideoRule;
  nativeRule: boolean;
  active: readonly string[];
  parked: readonly { itemId: string; reason: ParkReason }[];
  cellularChanged: boolean;
  /** The network just turned metered: a task held for Wi-Fi may now need the new rule. */
  becameMetered?: boolean;
  /** Until the metered spell lasts, the plan neither parks nor puts back. */
  wifiSettled?: boolean;
}): NetworkPlan => {
  const reason = parkReason(rule, nativeRule);
  if (reason === "wifi" && !wifiSettled) {
    return { park: undefined, resume: [], restartMismatched: false };
  }
  if (reason) {
    return {
      park: active.length > 0 ? { itemIds: [...active], reason } : undefined,
      resume: [],
      restartMismatched: false,
    };
  }
  return {
    park: undefined,
    resume: parked
      .filter((entry) => entry.reason !== "user")
      .map((entry) => entry.itemId),
    // Every one, even with bytes: on Wi-Fi now, a task that keeps the old rule
    // would still move to cellular when Wi-Fi goes.
    restartMismatched: nativeRule && (cellularChanged || becameMetered),
  };
};

/**
 * The items whose native task was created with another cellular rule. Allowing
 * cellular while on Wi-Fi restarts nothing: a task held to Wi-Fi runs there,
 * and is restarted only once the network turns metered.
 */
export const mismatchedRule = (
  tasks: readonly ActiveDownload[],
  allowCellular: boolean,
  metered: boolean,
): string[] =>
  allowCellular && !metered
    ? []
    : tasks.flatMap((task) =>
        task.itemId &&
        task.taskId !== -1 &&
        task.allowsCellular !== undefined &&
        task.allowsCellular !== allowCellular
          ? [task.itemId]
          : [],
      );

/**
 * NetInfo can report Wi-Fi as metered for a moment, and parking restarts a
 * video from 0: act only after `settleMs`.
 */
export const wifiSettled = (
  meteredSince: number | null,
  now: number,
  settleMs: number,
): boolean => meteredSince !== null && now - meteredSince >= settleMs;

/** The current metered spell: when it began, and whether its restart ran. */
export interface MeteredSpell {
  since: number | null;
  restarted: boolean;
}

/**
 * Whether tasks held to Wi-Fi are due their restart: once per metered spell,
 * after it has lasted `settleMs`, as a moment's false metered report on Wi-Fi
 * would restart them from 0. A runtime that starts metered counts as one that
 * turned metered: tasks a previous run created on Wi-Fi may hold its rule.
 * `waitMs` is how long until it is due.
 */
export const meteredRestart = (
  spell: MeteredSpell,
  metered: boolean,
  now: number,
  settleMs: number,
): { spell: MeteredSpell; due: boolean; waitMs?: number } => {
  if (!metered) return { spell: { since: null, restarted: false }, due: false };
  const since = spell.since ?? now;
  if (spell.restarted) return { spell: { since, restarted: true }, due: false };
  const waited = now - since;
  if (waited < settleMs) {
    return {
      spell: { since, restarted: false },
      due: false,
      waitMs: settleMs - waited,
    };
  }
  return { spell: { since, restarted: true }, due: true };
};
