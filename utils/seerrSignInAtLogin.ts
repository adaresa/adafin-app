import { atom } from "jotai";
import type { User as SeerrUser } from "@/features/seerr/types";
import type { TestResult } from "@/features/seerr/useSeerr";
import { writeErrorLog } from "@/utils/log";
import { store } from "@/utils/store";

// Password sign-ins in flight per user. SeerrAutoLogin waits while the user is
// listed, or both would run Quick Connect and race to open the session.
export const seerrSignInsAtLoginAtom = atom<ReadonlyMap<string, number>>(
  new Map(),
);

// Counted: sign-ins for one user can overlap and end in any order.
export const holdSeerrSignIn = (
  userId: string | null | undefined,
): (() => void) => {
  if (!userId) return () => {};
  const count = (by: number) => {
    const held = new Map(store.get(seerrSignInsAtLoginAtom));
    const left = (held.get(userId) ?? 0) + by;
    if (left > 0) held.set(userId, left);
    else held.delete(userId);
    store.set(seerrSignInsAtLoginAtom, held);
  };
  count(1);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    count(-1);
  };
};

/** Not awaited by the login: an unreachable Seerr holds each request to the platform timeout. */
export interface SeerrSignInAtLogin {
  quickConnect: () => Promise<SeerrUser | undefined>;
  test: () => Promise<TestResult>;
  login: () => Promise<SeerrUser>;
  forget: () => void;
  stillCurrent: () => boolean;
  signedIn: (user: SeerrUser) => void;
  rememberPassword: () => void;
}

/** A session is stored as it opens, so drop it if the account changed meanwhile. */
export const handOverSeerrSession = (
  user: SeerrUser,
  {
    stillCurrent,
    forget,
    signedIn,
  }: Pick<SeerrSignInAtLogin, "stillCurrent" | "forget" | "signedIn">,
): boolean => {
  if (!stillCurrent()) {
    forget();
    return false;
  }
  signedIn(user);
  return true;
};

export const signInToSeerrAtLogin = async (
  steps: SeerrSignInAtLogin,
): Promise<void> => {
  try {
    // Quick Connect first, so the password need not be kept on the device.
    const quickConnected = await steps.quickConnect();
    if (quickConnected) {
      handOverSeerrSession(quickConnected, steps);
      return;
    }

    if (!steps.stillCurrent()) return;
    const result = await steps.test();
    if (!result.isValid || !result.requiresPass) return;

    if (!steps.stillCurrent()) return;
    if (handOverSeerrSession(await steps.login(), steps)) {
      steps.rememberPassword();
    }
  } catch (e) {
    writeErrorLog(
      `Seerr sign-in at login failed: ${e instanceof Error ? e.message : e}`,
    );
  }
};

/** For a plugin that gives Seerr's admin API key: Quick Connect first, the key otherwise. */
export interface SeerrApiKeySignIn {
  quickConnect: () => Promise<SeerrUser | undefined>;
  loginWithApiKey: () => Promise<SeerrUser>;
  forget: () => void;
  stillCurrent: () => boolean;
  signedIn: (user: SeerrUser) => void;
}

export const signInToSeerrWithApiKey = async (
  steps: SeerrApiKeySignIn,
): Promise<void> => {
  try {
    const quickConnected = await steps.quickConnect();
    if (quickConnected) {
      handOverSeerrSession(quickConnected, steps);
      return;
    }

    if (!steps.stillCurrent()) return;
    handOverSeerrSession(await steps.loginWithApiKey(), steps);
  } catch (e) {
    writeErrorLog(
      `Seerr API-key sign-in failed: ${e instanceof Error ? e.message : e}`,
    );
  }
};
