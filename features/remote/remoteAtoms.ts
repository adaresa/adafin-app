import { atom } from "jotai";
import type { PendingPresses, RemoteSnapshot } from "./remoteState";

/** The device this phone is a remote for, while it plays something. */
export const remoteSnapshotAtom = atom<RemoteSnapshot | null>(null);

export const pendingPressesAtom = atom<PendingPresses>({});

/** The session this phone last sent something to. */
export const sentToSessionAtom = atom<string | null>(null);

/** A session stopped from here, which goes on saying it plays for a moment. */
export const stoppedSessionAtom = atom<{ id: string; at: number } | null>(null);

/** The remote is open: the device's state is asked for more often. */
export const remoteOpenAtom = atom(false);

/** The server can be heard, so a device that shows nothing plays nothing. */
export const sessionsLiveAtom = atom(false);
