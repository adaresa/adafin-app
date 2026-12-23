import { useEffect, useSyncExternalStore } from "react";

// A count, not a flag: two players overlap for a moment during a handover.
let openSessions = 0;
let lastClosedAt = Number.NEGATIVE_INFINITY;

const listeners = new Set<() => void>();

const countSessions = (change: 1 | -1) => {
  const wasOpen = isVideoSessionOpen();
  openSessions += change;
  if (isVideoSessionOpen() === wasOpen) return;
  if (wasOpen) lastClosedAt = performance.now();
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The returned leave is safe to call twice. */
export const enterVideoSession = (): (() => void) => {
  countSessions(1);
  let left = false;
  return () => {
    if (left) return;
    left = true;
    countSessions(-1);
  };
};

/** The server has one session for the app, so the music player checks this for remote commands. */
export const isVideoSessionOpen = (): boolean => openSessions > 0;

/**
 * Milliseconds since a video was last open, Infinity when none was. The player
 * is still closing for a moment after its session ends, audio included.
 */
export const msSinceVideoSession = (): number =>
  isVideoSessionOpen() ? 0 : performance.now() - lastClosedAt;

/**
 * isVideoSessionOpen, for a component. The native player opens its session
 * before it is on screen, so a page that stays mounted underneath learns of the
 * video before the video makes a sound.
 */
export const useIsVideoSessionOpen = (): boolean =>
  useSyncExternalStore(subscribe, isVideoSessionOpen);

export const useVideoSession = (active = true) => {
  useEffect(() => (active ? enterVideoSession() : undefined), [active]);
};
