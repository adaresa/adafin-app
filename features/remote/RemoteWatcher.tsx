import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useAtomValue, useStore } from "jotai";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import {
  knownTvsAtom,
  useWatchNetworkTvs,
  withSeenTvs,
} from "@/features/tvLink/closedTvs";
import { useWebSocketContext } from "@/providers/WebSocketProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  chosenDeviceIdAtom,
  leftVideoAtom,
  playDevicesAtom,
  playDevicesFrom,
  sameDevices,
  startingAtom,
} from "./playDevices";
import {
  pendingPressesAtom,
  remoteOpenAtom,
  remoteSnapshotAtom,
  sentToSessionAtom,
  sessionsLiveAtom,
  stoppedSessionAtom,
} from "./remoteAtoms";
import { PENDING_MS, pickRemoteSession, stillPending } from "./remoteState";

/** Between two reports of the sessions, while the bar or the open remote shows them. */
const BAR_INTERVAL_MS = 5000;
const OPEN_INTERVAL_MS = 1500;
/** Between two episodes a player reports nothing: the bar holds on this long. */
const BETWEEN_MS = 10_000;
/** With nothing played there this long, Play is for this phone again: nobody remembers the TV they chose. */
const CHOICE_MS = 60 * 60_000;

/** Follows what this person's other devices play. The server reports a session only when it changes. */
export function RemoteWatcher() {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const open = useAtomValue(remoteOpenAtom);
  const store = useStore();
  const { isConnected, subscribe, sendMessage } = useWebSocketContext();
  useWatchNetworkTvs();
  /** The choice let go on waking: a film still on there at the first report brings it back. */
  const dropped = useRef<string | null>(null);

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
      // Behind a locked screen the socket is closed: the read on return decides.
      if (AppState.currentState !== "active") return;
      leaving ??= setTimeout(forget, BETWEEN_MS);
    };
    const appState = AppState.addEventListener("change", (state) => {
      clearTimeout(leaving);
      leaving = undefined;
      const shown = store.get(remoteSnapshotAtom);
      if (state === "active" && shown && (shown.between || !isConnected))
        leaveSoon();
    });

    const read = (data: unknown) => {
      // A reverse proxy can answer with something else than a list.
      if (!Array.isArray(data)) return;
      // Before the open ones: a TV that comes up is looked for among the known.
      const known = store.get(knownTvsAtom);
      const seen = withSeenTvs(known, data as SessionInfoDto[], userId);
      if (seen !== known) store.set(knownTvsAtom, seen);
      const devices = playDevicesFrom(data as SessionInfoDto[], {
        userId,
        deviceId: api.deviceInfo.id,
      });
      if (!sameDevices(store.get(playDevicesAtom), devices))
        store.set(playDevicesAtom, devices);
      const old = dropped.current;
      dropped.current = null;
      if (
        old &&
        data.some(
          ({ DeviceId, UserId, NowPlayingItem }: SessionInfoDto) =>
            DeviceId === old && UserId === userId && NowPlayingItem,
        )
      )
        store.set(chosenDeviceIdAtom, old);
      const now = Date.now();
      const stopped = store.get(stoppedSessionAtom);
      const sessions = (data as SessionInfoDto[]).filter(
        ({ Id }) =>
          !(stopped && stopped.id === Id && now - stopped.at < PENDING_MS),
      );
      const before = store.get(remoteSnapshotAtom);
      const sentTo = store.get(sentToSessionAtom);
      const session = pickRemoteSession(sessions, {
        userId,
        deviceId: api.deviceInfo.id,
        sentTo,
        current: before?.session.Id,
      });
      // Its next episode is on its way: another device doesn't take its place.
      const waiting =
        !!before &&
        session?.Id !== before.session.Id &&
        session?.Id !== sentTo &&
        sessions.some(({ Id }) => Id === before.session.Id);
      if (session && !waiting) {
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
    let live = true;
    if (isConnected) {
      getSessionApi(api)
        .getSessions({ controllableByUserId: userId })
        .then(({ data }) => {
          if (live) read(data);
        })
        .catch(() => {
          if (live && store.get(remoteSnapshotAtom)) leaveSoon();
        });
    } else if (store.get(remoteSnapshotAtom)) {
      leaveSoon();
    }
    return () => {
      // An answer still on its way is the old account's, or an old connection's.
      live = false;
      unsubscribe();
      appState.remove();
      clearTimeout(leaving);
    };
  }, [api, userId, isConnected, subscribe, store]);

  // Counted from when something was last seen playing there. A phone asleep
  // sees nothing, so what `dropped` says decides when it wakes.
  const chosenId = useAtomValue(chosenDeviceIdAtom);
  const snapshot = useAtomValue(remoteSnapshotAtom);
  const seenAt =
    snapshot?.session.DeviceId === chosenId ? snapshot?.at : undefined;
  const choice = useRef<{ id: string; usedAt: number } | null>(null);
  useEffect(() => {
    if (!chosenId) {
      choice.current = null;
      return;
    }
    if (choice.current?.id !== chosenId)
      choice.current = { id: chosenId, usedAt: Date.now() };
    if (seenAt && seenAt > choice.current.usedAt)
      choice.current.usedAt = seenAt;
    const { usedAt } = choice.current;
    const forgetOld = (waking: boolean) => {
      if (Date.now() - usedAt < CHOICE_MS) return;
      dropped.current = waking ? chosenId : null;
      store.set(chosenDeviceIdAtom, null);
    };
    // Overdue on waking, it can run before the phone is told that it woke.
    const timer = setTimeout(
      () => {
        if (AppState.currentState === "active") forgetOld(false);
      },
      usedAt + CHOICE_MS - Date.now(),
    );
    // A phone in a pocket runs no timers, or runs them late.
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") forgetOld(true);
    });
    return () => {
      clearTimeout(timer);
      appState.remove();
    };
  }, [chosenId, seenAt, store]);

  // Another account, or none.
  useEffect(
    () => () => {
      store.set(remoteSnapshotAtom, null);
      store.set(pendingPressesAtom, {});
      store.set(sentToSessionAtom, null);
      store.set(playDevicesAtom, []);
      store.set(chosenDeviceIdAtom, null);
      store.set(leftVideoAtom, null);
      store.set(startingAtom, null);
    },
    [userId, store],
  );

  useEffect(
    () => store.set(sessionsLiveAtom, isConnected),
    [isConnected, store],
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
