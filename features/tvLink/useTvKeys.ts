import { atom, useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { myTvsAtom, networkTvsAtom } from "./closedTvs";
import { connectRemote } from "./connect";
import type { TvRemote } from "./protocol";

/** Device id to the TV's id on the network, for those Adafin was opened on from here: they know this phone. */
const pairedTvsAtom = atom((get) => {
  const there = new Set(get(networkTvsAtom).map(({ id }) => id));
  return new Map(
    get(myTvsAtom).flatMap(({ deviceId, networkId }) =>
      networkId && there.has(networkId) ? [[deviceId, networkId]] : [],
    ) as [string, string][],
  );
});

/** After a failure, or a TV that hangs up at once, the next try waits. */
const RETRY_MS = 30_000;
const SHORT_LIVED_MS = 5_000;
/** A press that waited longer is not what the finger wants any more. */
const PRESS_WAIT_MS = 1_000;

/** Keeps one connection to a TV open until closed, and tells whether the TV takes this phone. */
const holdRemote = (tvId: string, onWorks: (works: boolean) => void) => {
  let remote: TvRemote | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let settleWaiting: ((outcome: "open" | "failed" | "gone") => void) | null =
    null;
  // A connection that opens after it was given up is closed.
  let attempt = 0;

  const failed = () => {
    onWorks(false);
    settleWaiting?.("failed");
    retry = setTimeout(open, RETRY_MS);
  };
  const open = async () => {
    const mine = ++attempt;
    let openedAt = 0;
    try {
      const opened = await connectRemote(tvId, () => {
        if (mine !== attempt) return;
        remote = null;
        if (Date.now() - openedAt < SHORT_LIVED_MS) failed();
        else void open();
      });
      if (mine !== attempt) return opened.close();
      openedAt = Date.now();
      remote = opened;
      onWorks(true);
      settleWaiting?.("open");
    } catch (error) {
      if (mine !== attempt) return;
      writeErrorLog("The TV didn't take this phone as a remote", String(error));
      failed();
    }
  };
  void open();

  return {
    press: async (key: number): Promise<boolean> => {
      if (remote) {
        remote.press(key);
        return true;
      }
      // One press waits. Those of a held button would all land at once.
      if (settleWaiting) return true;
      const outcome = await new Promise((resolve) => {
        const timer = setTimeout(
          () => settleWaiting?.("failed"),
          PRESS_WAIT_MS,
        );
        settleWaiting = (result) => {
          clearTimeout(timer);
          settleWaiting = null;
          resolve(result);
          if (result === "open") remote?.press(key);
        };
      });
      return outcome !== "failed";
    },
    close: () => {
      attempt++;
      clearTimeout(retry);
      settleWaiting?.("gone");
      // Tells a TV that ignored the keys from one that took them.
      const volume = remote?.volume();
      if (volume)
        writeInfoLog(`TV volume at the end: ${volume.level}/${volume.max}`);
      remote?.close();
      remote = null;
    },
  };
};

/**
 * Presses keys on a TV as its own remote does. The connection is open while the
 * caller is on screen, so that a press is felt at once. Null for a TV that
 * doesn't take this phone; false from a press that didn't get there.
 */
export const useTvKeys = (
  deviceId: string | undefined,
): ((key: number) => Promise<boolean>) | null => {
  const tvId = useAtomValue(pairedTvsAtom).get(deviceId ?? "");
  const [works, setWorks] = useState(true);
  const held = useRef<ReturnType<typeof holdRemote> | null>(null);

  useEffect(() => {
    if (!tvId) return;
    const hold = () => {
      if (held.current) return;
      setWorks(true);
      held.current = holdRemote(tvId, setWorks);
    };
    const letGo = () => {
      held.current?.close();
      held.current = null;
    };
    if (AppState.currentState !== "background") hold();
    // The TV gives up on a phone that sleeps, and the phone may not hear of it.
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") hold();
      else if (state === "background") letGo();
    });
    return () => {
      appState.remove();
      letGo();
    };
  }, [tvId]);

  const press = useCallback(
    async (key: number) => (await held.current?.press(key)) ?? false,
    [],
  );
  return tvId && works ? press : null;
};
