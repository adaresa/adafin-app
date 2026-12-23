import { userAtom } from "@/utils/atoms/api";
import { store } from "@/utils/store";
import { type LeftVideo, leftVideoAtom } from "./playDevices";

/** Later than this, what is left is the credits. */
const NEARLY_OVER = 0.95;

interface LocalPlayback {
  /** Null for what no other device can go on with: a group's video, or nothing yet. */
  read: () => LeftVideo | null;
  close: () => void;
}

let current: LocalPlayback | null = null;
let movedItemId: string | undefined;
/** Whose video it is. A sign-out closes the player, and the report of that comes late. */
let ownerId: string | undefined;

/** The player on this phone, while one is open. Returns its way out. */
export const enterLocalPlayback = (playback: LocalPlayback) => {
  current = playback;
  movedItemId = undefined;
  ownerId = store.get(userAtom)?.Id;
  store.set(leftVideoAtom, null);
  return () => {
    if (current === playback) current = null;
  };
};

export const readLocalPlayback = (): LeftVideo | null =>
  current?.read() ?? null;

/** Closes this phone's player: its video goes on elsewhere. */
export const closeMovedPlayback = (itemId: string | undefined) => {
  if (!current) return;
  movedItemId = itemId;
  current.close();
};

/** A video was closed on this phone: another device may go on with it. */
export const leaveVideo = (video: LeftVideo | null) => {
  const moved = movedItemId !== undefined && movedItemId === video?.item.Id;
  movedItemId = undefined;
  const duration = video?.item.RunTimeTicks;
  store.set(
    leftVideoAtom,
    video &&
      !moved &&
      store.get(userAtom)?.Id === ownerId &&
      video.positionTicks > 0 &&
      duration &&
      video.positionTicks < duration * NEARLY_OVER
      ? { ...video, at: Date.now() }
      : null,
  );
};
