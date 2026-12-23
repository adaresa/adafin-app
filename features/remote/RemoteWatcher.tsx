import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useAtomValue, useStore } from "jotai";
import { useEffect } from "react";
import { useWebSocketContext } from "@/providers/WebSocketProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  pendingPressesAtom,
  remoteOpenAtom,
  remoteSnapshotAtom,
  sentToSessionAtom,
  stoppedSessionAtom,
} from "./remoteAtoms";
import { PENDING_MS, pickRemoteSession, stillPending } from "./remoteState";

/** Between two reports of the sessions, while the bar or the open remote shows them. */
const BAR_INTERVAL_MS = 5000;
const OPEN_INTERVAL_MS = 1500;
/** Between two episodes a player reports nothing: the bar holds on this long. */
const BETWEEN_MS = 10_000;

/** Follows what this person's other devices play. The server reports a session only when it changes. */
export function RemoteWatcher() {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const open = useAtomValue(remoteOpenAtom);
  const store = useStore();
  const { isConnected, subscribe, sendMessage } = useWebSocketContext();

  useEffect(() => {
    if (!api || !userId) return;
    let leaving: ReturnType<typeof setTimeout> | undefined;
    const forget = () => {
      clearTimeout(leaving);
      leaving = undefined;
      store.set(remoteSnapshotAtom, null);
      store.set(pendingPressesAtom, {});
    };
    const leaveSoon = () => {
      leaving ??= setTimeout(forget, BETWEEN_MS);
    };

    const read = (data: unknown) => {
      // A reverse proxy can answer with something else than a list.
      if (!Array.isArray(data)) return;
      const now = Date.now();
      const stopped = store.get(stoppedSessionAtom);
      const sessions = (data as SessionInfoDto[]).filter(
        ({ Id }) =>
          !(stopped && stopped.id === Id && now - stopped.at < PENDING_MS),
      );
      const session = pickRemoteSession(sessions, {
        userId,
        deviceId: api.deviceInfo.id,
        sentTo: store.get(sentToSessionAtom),
      });
      const before = store.get(remoteSnapshotAtom);
      if (session) {
        clearTimeout(leaving);
        leaving = undefined;
        const same =
          before?.session.Id === session.Id &&
          before.session.NowPlayingItem.Id === session.NowPlayingItem.Id;
        store.set(
          pendingPressesAtom,
          same ? stillPending(store.get(pendingPressesAtom), session, now) : {},
        );
        store.set(remoteSnapshotAtom, { session, at: now });
        return;
      }
      if (!before) return;
      if (!sessions.some(({ Id }) => Id === before.session.Id)) {
        forget();
        return;
      }
      if (!before.between) {
        store.set(remoteSnapshotAtom, { ...before, between: true });
        store.set(pendingPressesAtom, {});
      }
      leaveSoon();
    };

    const unsubscribe = subscribe("Sessions", read);
    // The socket says nothing until something changes: what is paused already
    // has to be asked for.
    if (isConnected) {
      getSessionApi(api)
        .getSessions({ controllableByUserId: userId })
        .then(({ data }) => read(data))
        .catch(() => {});
    } else if (store.get(remoteSnapshotAtom)) {
      leaveSoon();
    }
    return () => {
      unsubscribe();
      clearTimeout(leaving);
    };
  }, [api, userId, isConnected, subscribe, store]);

  // Another account, or none.
  useEffect(
    () => () => {
      store.set(remoteSnapshotAtom, null);
      store.set(pendingPressesAtom, {});
      store.set(sentToSessionAtom, null);
    },
    [userId, store],
  );

  // Stopped before it is started again: the server adds a second report otherwise.
  useEffect(() => {
    if (!isConnected || !userId) return;
    const interval = open ? OPEN_INTERVAL_MS : BAR_INTERVAL_MS;
    sendMessage({ MessageType: "SessionsStart", Data: `0,${interval}` });
    return () => sendMessage({ MessageType: "SessionsStop", Data: "" });
  }, [isConnected, userId, open, sendMessage]);

  return null;
}
