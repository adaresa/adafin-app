import type { Api } from "@jellyfin/sdk";
import type { User as SeerrUser } from "@/features/seerr/types";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import {
  approveQuickConnectCode,
  isQuickConnectEnabled,
} from "@/utils/jellyfin/quickConnect";
import { writeToLog } from "@/utils/log";

/**
 * Seerr 3.4.0+ starts a Jellyfin Quick Connect request of its own, which this
 * signed-in client approves: a per-user Seerr session with no password or admin key.
 */

export type QuickConnectDecline =
  | "quick-connect-disabled"
  /** Seerr before 3.4.0. */
  | "seerr-has-no-route"
  | "different-jellyfin-server"
  | "not-approved"
  /** The account changed during the round trips. */
  | "session-moved-on";

export type QuickConnectOutcome =
  | { user: SeerrUser }
  | { declined: QuickConnectDecline };

export interface QuickConnectSteps {
  isEnabled: () => Promise<boolean>;
  /** A GET first: with CSRF on, Seerr refuses a POST from a client it gave no cookies yet. */
  prime: () => Promise<void>;
  initiate: () => Promise<{ code: string; secret: string } | undefined>;
  /** "unknown-code" means Seerr is pointed at another Jellyfin; "refused" does not. */
  approve: (code: string) => Promise<"approved" | "unknown-code" | "refused">;
  authenticate: (secret: string) => Promise<SeerrUser>;
  /** The Seerr session belongs to whoever approved; applied after a switch it leaks to the next user. */
  stillCurrent: () => boolean;
  /** authenticate's cookies reach shared storage via the interceptor before the caller can look. */
  forget: () => void;
}

/** Apart from the clients so the order and refusals can be tested without servers. */
export const attemptQuickConnectSignIn = async (
  steps: QuickConnectSteps,
): Promise<QuickConnectOutcome> => {
  // Asked first: a disabled server fails Seerr's initiate, which looks like a broken Seerr.
  if (!(await steps.isEnabled())) return { declined: "quick-connect-disabled" };

  await steps.prime();

  const request = await steps.initiate();
  if (!request) return { declined: "seerr-has-no-route" };

  const approval = await steps.approve(request.code);
  if (approval === "unknown-code")
    return { declined: "different-jellyfin-server" };
  if (approval === "refused") return { declined: "not-approved" };

  if (!steps.stillCurrent()) return { declined: "session-moved-on" };

  const user = await steps.authenticate(request.secret);

  if (!steps.stillCurrent()) {
    steps.forget();
    return { declined: "session-moved-on" };
  }

  return { user };
};

export { isQuickConnectEnabled };

/** Quick Connect goes first; ask for the password (or key) unless it is known on, or after a failure. */
export const seerrPasswordNeeded = (
  quickConnectEnabled: boolean | undefined,
  signInFailed: boolean,
): boolean => quickConnectEnabled !== true || signInFailed;

const quickConnectSteps = (
  seerr: SeerrApi,
  api: Api,
  stillCurrent: () => boolean,
): QuickConnectSteps => ({
  stillCurrent,

  isEnabled: () => isQuickConnectEnabled(api),

  prime: () => seerr.prime(),

  forget: () => seerr.forget(),

  initiate: () => seerr.initiateQuickConnect(),

  approve: (code) => approveQuickConnectCode(api, code),

  authenticate: (secret) => seerr.authenticateQuickConnect(secret),
});

/** Every caller has a fallback, so refusals and failures go to the log, not a toast. */
export const signInWithQuickConnect = async (
  seerr: SeerrApi,
  api: Api,
  stillCurrent: () => boolean,
): Promise<SeerrUser | undefined> => {
  try {
    const outcome = await attemptQuickConnectSignIn(
      quickConnectSteps(seerr, api, stillCurrent),
    );
    if ("user" in outcome) {
      // Stored here, after stillCurrent, not in authenticateQuickConnect.
      seerr.remember(outcome.user);
      return outcome.user;
    }

    writeToLog(
      "INFO",
      `Seerr Quick Connect sign-in declined: ${outcome.declined}`,
    );
    return undefined;
  } catch (e) {
    writeToLog(
      "WARN",
      `Seerr Quick Connect sign-in failed: ${
        e instanceof Error ? e.message : e
      }`,
    );
    return undefined;
  }
};
