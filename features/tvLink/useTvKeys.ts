import { atom, useAtomValue } from "jotai";
import { useCallback, useEffect, useRef } from "react";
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

/** After a failure the next try waits: each can take seconds, with a finger on the button. */
const RETRY_MS = 30_000;

/**
 * Presses keys on a TV as its own remote does. The connection is open while the
 * caller is on screen, so that a press is felt at once. Null for a TV this phone
 * isn't paired with; false from a press that didn't get there.
 */
export const useTvKeys = (
  deviceId: string | undefined,
): ((key: number) => Promise<boolean>) | null => {
  const tvId = useAtomValue(pairedTvsAtom).get(deviceId ?? "");
  const link = useRef<Promise<TvRemote> | null>(null);
  const failedAt = useRef(Number.NEGATIVE_INFINITY);
  /** The TV to hold a connection to; none once the caller is gone. */
  const wanted = useRef<string | null>(null);

  const connect = useCallback(async (): Promise<TvRemote | null> => {
    const before = link.current;
    const open = await before?.catch(() => null);
    if (open?.isOpen()) return open;
    // Presses that came while it was closed share one new connection.
    if (link.current !== before) return connect();
    const to = wanted.current;
    if (!to || Date.now() - failedAt.current < RETRY_MS) return null;
    const opening = connectRemote(to);
    link.current = opening;
    try {
      return await opening;
    } catch (error) {
      failedAt.current = Date.now();
      writeErrorLog("The TV didn't take this phone as a remote", String(error));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!tvId) return;
    wanted.current = tvId;
    failedAt.current = Number.NEGATIVE_INFINITY;
    void connect();
    return () => {
      wanted.current = null;
      const closing = link.current;
      link.current = null;
      closing?.then(
        (remote) => {
          // Tells a TV that ignored the keys from one that took them.
          const volume = remote.volume();
          if (volume)
            writeInfoLog(`TV volume at the end: ${volume.level}/${volume.max}`);
          remote.close();
        },
        () => {},
      );
    };
  }, [tvId, connect]);

  const press = useCallback(
    async (key: number) => {
      const remote = await connect();
      remote?.press(key);
      return remote !== null;
    },
    [connect],
  );
  return tvId ? press : null;
};
