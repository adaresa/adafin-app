import type { Api } from "@jellyfin/sdk";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  endSessionOnServerAfter,
  sessionEndsSettled,
} from "@/utils/jellyfin/endSession";
import type { ServerCredential } from "@/utils/secureCredentials";
import { store } from "@/utils/store";
import type { SessionEnv } from "./types";

export interface AccountChanges {
  /** Numbers a switch as it is asked for, before anything it waits on. */
  begin: () => number;
  /** A sign-out: it goes through at once, and any switch still waiting gives way. */
  signedOut: (token: string | undefined) => void;
  /** Whether this session was left on purpose: its late 401s expire nothing. */
  wasLeft: (token: string) => boolean;
  /**
   * Ends the session being left, then puts the next account live through `goLive`. False when a
   * sign-out or a later switch went through meanwhile, which this one would undo.
   */
  switchTo: (
    next: { serverUrl: string; token: string; change: number },
    goLive: () => void,
  ) => Promise<boolean>;
  /**
   * Ends the session of a saved account once it is forgotten: until then it still signs in with
   * the token. Not the session running now, which goes on unsaved.
   */
  endForgotten: (
    forgotten: Promise<unknown>,
    serverUrl: string,
    credential: ServerCredential | null,
    headers?: Record<string, string>,
  ) => void;
}

/** Keeps sign-outs and account switches in the order they were asked for, each ending the session it leaves. */
export function useAccountChanges(
  jellyfin: SessionEnv["jellyfin"],
  api: Api | null,
): AccountChanges {
  const leftTokens = useRef(new Set<string>()).current;
  const asked = useRef(0);
  const wentThrough = useRef(0);
  const liveToken = useRef<string | undefined>(undefined);

  // Before the session's own effects: an account switched back to runs on the token it was left
  // with. A move to another address keeps the token, which a switch can be leaving.
  const token = api?.accessToken || undefined;
  useEffect(() => {
    if (token && token !== liveToken.current) leftTokens.delete(token);
    liveToken.current = token;
  }, [token, leftTokens]);

  const switchTo = useCallback<AccountChanges["switchTo"]>(
    async ({ serverUrl, token: nextToken, change }, goLive) => {
      for (;;) {
        if (wentThrough.current > change) return false;
        const current = store.get(apiAtom);
        const leaving = current?.accessToken;
        if (jellyfin && current && leaving && leaving !== nextToken) {
          leftTokens.add(leaving);
          endSessionOnServerAfter(Promise.resolve(), {
            jellyfin,
            serverUrl: current.basePath,
            token: leaving,
            userId: store.get(userAtom)?.Id,
          });
        }
        // The server ends every session of the device with one, so the next account waits. Also
        // with none to leave: a removed account's end can be on its way.
        await sessionEndsSettled(serverUrl);
        if (wentThrough.current > change) return false;
        // An earlier switch went in during the wait: its session ends first too.
        const live = store.get(apiAtom)?.accessToken;
        if (live && live !== nextToken && !leftTokens.has(live)) continue;
        // In one step with the check, or two switches could both pass it.
        wentThrough.current = change;
        goLive();
        return true;
      }
    },
    [jellyfin, leftTokens],
  );

  const endForgotten = useCallback<AccountChanges["endForgotten"]>(
    (forgotten, serverUrl, credential, headers) => {
      if (!jellyfin || !credential?.token) return;
      if (credential.token === store.get(apiAtom)?.accessToken) return;
      endSessionOnServerAfter(forgotten, {
        jellyfin,
        serverUrl,
        token: credential.token,
        userId: credential.userId,
        headers,
      });
    },
    [jellyfin],
  );

  return useMemo(
    () => ({
      begin: () => ++asked.current,
      signedOut: (left) => {
        wentThrough.current = ++asked.current;
        if (left) leftTokens.add(left);
      },
      wasLeft: (left) => leftTokens.has(left),
      switchTo,
      endForgotten,
    }),
    [leftTokens, switchTo, endForgotten],
  );
}
